/**
 * Serverless rooms. PeerJS's free broker only introduces the two browsers; match data then
 * flows directly between them over WebRTC. The player who makes the room runs it.
 */
import { Peer, type DataConnection, type PeerOptions } from 'peerjs';
import { RoomCore } from '@fg/shared';

const PREFIX = 'stormflame-v2-';
const QUICK_SLOTS = 5;
const SILENCE_MS = 6000;
const TOKEN_KEY = 'fg.seat';

export interface Link {
  send(type: string, data?: unknown): void;
  onMessage(cb: (type: string, data: unknown) => void): void;
  onDrop: () => void;
  onReconnect: () => void;
  onClose: (reason: string) => void;
  leave(): void;
  /** Guest only, for tests: break the connection as a network drop would. */
  cut?(): void;
  readonly hosting: boolean;
}

interface Packet { t: string; d?: unknown }

const local = ['localhost', '127.0.0.1'].includes(location.hostname);

/** On localhost a test broker and short matches can be configured; ignored on the live site. */
function testValue<T>(key: string): T | undefined {
  if (!local) return undefined;
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') ?? undefined; } catch { return undefined; }
}
const peerOptions = (): PeerOptions => testValue<PeerOptions>('fg.signal') ?? {};

const fail = (type: string) =>
  new Error(
    type === 'peer-unavailable' ? 'Room not found. Check the code and that your friend is still waiting.'
    : type === 'full' ? 'Room is already full'
    : type === 'browser-incompatible' ? 'This browser does not support online play'
    : 'Cannot reach the matchmaking service. Check your internet and try again.',
  );

/** Opens a peer with the given id, or a random one. Rejects with the PeerJS error type. */
function openPeer(id?: string): Promise<Peer> {
  return new Promise((resolve, reject) => {
    const peer = id ? new Peer(id, peerOptions()) : new Peer(peerOptions());
    const timer = setTimeout(() => done('network'), 12000);
    const done = (error?: string) => {
      clearTimeout(timer);
      peer.off('open');
      peer.off('error');
      if (error) { peer.destroy(); reject(error); }
      else resolve(peer);
    };
    peer.on('open', () => done());
    peer.on('error', (e) => done(e.type));
  });
}

/** Timer in a worker: a hidden host tab would otherwise slow the match to a crawl. */
function ticker(fn: () => void): () => void {
  const url = URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),16)'], { type: 'text/javascript' }));
  const worker = new Worker(url);
  URL.revokeObjectURL(url);
  worker.onmessage = fn;
  return () => worker.terminate();
}

interface Hello { name: string; char: string; token: string }

async function hostLink(code: string, peerId: string, isPrivate: boolean, me: Hello): Promise<Link> {
  const peer = await openPeer(peerId);
  let inbox: ((type: string, data: unknown) => void) | null = null;
  const backlog: Packet[] = [];
  let guest: DataConnection | null = null;
  let guestToken = '';
  let heard = 0;
  let closed = false;

  const toSelf = (p: Packet) => queueMicrotask(() => { if (!closed) inbox ? inbox(p.t, p.d) : backlog.push(p); });
  const room = new RoomCore({
    code,
    isPrivate,
    matchSeconds: testValue<number>('fg.seconds'),
    startEnergy: testValue<number>('fg.energy'),
    send(slot, t, d) {
      // Copy for the local player, since the room keeps changing its own objects.
      if (slot === 0) toSelf({ t, d: d === undefined ? d : structuredClone(d) });
      else if (guest?.open) void guest.send({ t, d });
    },
  });
  room.join(me);

  const lose = (conn: DataConnection) => {
    if (conn !== guest) return;
    guest = null;
    conn.close();
    room.drop(1);
  };

  peer.on('connection', (conn) => {
    conn.on('data', (raw) => {
      const p = raw as Packet;
      if (!p || typeof p.t !== 'string') return;
      if (p.t === 'hello') {
        const hello = (p.d ?? {}) as Partial<Hello>;
        const returning = !!guestToken && hello.token === guestToken;
        if (returning) {
          if (guest && guest !== conn) guest.close();
          guest = conn;
          heard = performance.now();
          room.drop(1);
          room.reconnect(1);
          return;
        }
        guest = guest ?? conn;
        const seat = guest === conn && !guestToken ? room.join(hello) : -1;
        if (seat !== 1) {
          if (guest === conn && !guestToken) guest = null;
          void conn.send({ t: 'full' });
          setTimeout(() => conn.close(), 500);
          return;
        }
        guestToken = String(hello.token ?? '');
        heard = performance.now();
        return;
      }
      if (conn !== guest) return;
      heard = performance.now();
      if (p.t === 'bye') {
        guest = null;
        guestToken = '';
        room.leave(1);
        conn.close();
      } else room.message(1, p.t, p.d);
    });
    conn.on('close', () => lose(conn));
    conn.on('error', () => lose(conn));
  });
  // Phones drop the broker connection when you switch apps to share the code.
  const relink = () => { if (!closed && peer.disconnected && !peer.destroyed) peer.reconnect(); };
  peer.on('disconnected', () => setTimeout(relink, 1000));
  document.addEventListener('visibilitychange', relink);
  peer.on('error', () => {});

  let last = performance.now();
  let owed = 0;
  let wasConnected = false;
  const stop = ticker(() => {
    const now = performance.now();
    owed = Math.min(owed + (now - last) * 0.06, 10);
    last = now;
    while (owed >= 1) {
      owed--;
      room.tick();
    }
    if (guest && now - heard > SILENCE_MS) lose(guest);
    // A guest who never came back has left the seat; let someone else take it.
    const seated = room.seated(1);
    if (wasConnected && !seated) guestToken = '';
    wasConnected = seated;
  });

  return {
    hosting: true,
    onDrop: () => {},
    onReconnect: () => {},
    onClose: () => {},
    onMessage(cb) {
      inbox = cb;
      for (const p of backlog.splice(0)) cb(p.t, p.d);
    },
    send(t, d) { if (!closed) room.message(0, t, d); },
    leave() {
      if (closed) return;
      closed = true;
      stop();
      document.removeEventListener('visibilitychange', relink);
      if (guest?.open) void guest.send({ t: 'closed' });
      // Give the goodbye a moment to be delivered.
      setTimeout(() => peer.destroy(), 300);
    },
  };
}

/** Connects to a host and waits to be seated. */
function dial(peer: Peer, peerId: string, hello: Hello): Promise<{ conn: DataConnection; first: Packet }> {
  return new Promise((resolve, reject) => {
    const conn = peer.connect(peerId, { reliable: true, serialization: 'json' });
    const timer = setTimeout(() => done('network'), 9000);
    const onError = (e: { type: string }) => done(e.type);
    const done = (error?: string, first?: Packet) => {
      clearTimeout(timer);
      peer.off('error', onError);
      conn.off('data');
      if (error) { conn.close(); reject(error); }
      else resolve({ conn, first: first! });
    };
    peer.on('error', onError);
    conn.on('open', () => void conn.send({ t: 'hello', d: hello }));
    conn.on('data', (raw) => {
      const p = raw as Packet;
      done(p.t === 'full' ? 'full' : undefined, p);
    });
  });
}

async function guestLink(peerId: string, hello: Hello): Promise<Link> {
  let peer = await openPeer();
  let conn: DataConnection;
  let first: Packet;
  try {
    ({ conn, first } = await dial(peer, peerId, hello));
  } catch (e) {
    peer.destroy();
    throw e;
  }
  let inbox: ((type: string, data: unknown) => void) | null = null;
  const backlog: Packet[] = [];
  let heard = performance.now();
  let closed = false;
  let retrying = false;

  const link: Link = {
    hosting: false,
    onDrop: () => {},
    onReconnect: () => {},
    onClose: () => {},
    onMessage(cb) {
      inbox = cb;
      for (const p of backlog.splice(0)) cb(p.t, p.d);
    },
    send(t, d) { if (!closed && !retrying && conn.open) void conn.send({ t, d }); },
    leave() {
      if (closed) return;
      if (conn.open) void conn.send({ t: 'bye' });
      stop();
    },
    cut() { conn.close(); void retry(); },
  };
  const stop = () => {
    closed = true;
    clearInterval(watch);
    setTimeout(() => peer.destroy(), 300);
  };
  const end = (reason: string) => {
    if (closed) return;
    stop();
    link.onClose(reason);
  };
  const receive = (p: Packet) => {
    heard = performance.now();
    if (p.t === 'closed') return end('The host closed the room');
    inbox ? inbox(p.t, p.d) : backlog.push(p);
  };
  const wire = () => {
    const c = conn;
    c.on('data', (raw) => { if (c === conn && !closed) receive(raw as Packet); });
    c.on('close', () => { if (c === conn) void retry(); });
  };
  const retry = async () => {
    if (closed || retrying) return;
    retrying = true;
    conn.close();
    link.onDrop();
    const until = performance.now() + 25000;
    while (!closed && performance.now() < until) {
      await new Promise((r) => setTimeout(r, 1200));
      try {
        if (peer.destroyed || peer.disconnected) {
          peer.destroy();
          peer = await openPeer();
        }
        const next = await dial(peer, peerId, hello);
        if (closed) return;
        conn = next.conn;
        retrying = false;
        wire();
        link.onReconnect();
        receive(next.first);
        return;
      } catch { /* try again */ }
    }
    end('Lost the connection to the host');
  };
  wire();
  receive(first);
  const watch = window.setInterval(() => {
    if (!retrying && performance.now() - heard > SILENCE_MS) void retry();
  }, 1000);
  return link;
}

function newToken() {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (n) => n.toString(16).padStart(2, '0')).join('');
}

function saveSeat(peerId: string, hello: Hello) {
  try { sessionStorage.setItem(TOKEN_KEY, JSON.stringify({ peerId, hello })); } catch { /* ignore */ }
}
export function forgetSeat() {
  try { sessionStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ }
}

export async function createRoom(name: string, char: string): Promise<Link> {
  for (let i = 0; i < 6; i++) {
    const code = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0]! % 900000));
    try {
      return await hostLink(code, PREFIX + code, true, { name, char, token: '' });
    } catch (e) {
      if (e !== 'unavailable-id') throw fail(String(e));
    }
  }
  throw fail('network');
}

async function enter(peerId: string, name: string, char: string): Promise<Link> {
  const hello = { name, char, token: newToken() };
  const link = await guestLink(peerId, hello);
  saveSeat(peerId, hello);
  return link;
}

export async function joinRoom(code: string, name: string, char: string): Promise<Link> {
  try {
    return await enter(PREFIX + code, name, char);
  } catch (e) {
    throw fail(String(e));
  }
}

/** Which of these rooms exist? Looks at all of them at once; empty ones never answer. */
async function occupied(ids: string[]): Promise<string[]> {
  const peer = await openPeer();
  peer.on('error', () => {});
  const found: string[] = [];
  await new Promise<void>((resolve) => {
    let timer = setTimeout(resolve, 3500);
    for (const id of ids) {
      const conn = peer.connect(id);
      conn.on('open', () => {
        found.push(id);
        clearTimeout(timer);
        timer = setTimeout(resolve, 500);
      });
    }
  });
  peer.destroy();
  return found.sort();
}

/** Quick match: a few well-known room ids. Join one that is waiting, or wait in one. */
export async function quickMatch(name: string, char: string): Promise<Link> {
  const ids = Array.from({ length: QUICK_SLOTS }, (_, i) => `${PREFIX}quick-${i}`);
  try {
    for (const id of await occupied(ids)) {
      try { return await enter(id, name, char); } catch { /* full or just closed */ }
    }
    for (const id of ids) {
      try {
        return await hostLink('quick', id, false, { name, char, token: '' });
      } catch (e) {
        if (e !== 'unavailable-id') throw e;
        // Someone claimed it just now: join them.
        try { return await enter(id, name, char); } catch { /* try the next one */ }
      }
    }
  } catch (e) {
    throw fail(String(e));
  }
  throw new Error('Quick match is busy. Create a private room instead.');
}

/** After a guest reloads the page, take the same seat again. */
export async function resumeRoom(): Promise<Link | null> {
  let saved: { peerId: string; hello: Hello };
  try { saved = JSON.parse(sessionStorage.getItem(TOKEN_KEY) ?? 'null'); } catch { return null; }
  if (!saved) return null;
  try {
    return await guestLink(saved.peerId, saved.hello);
  } catch {
    forgetSeat();
    return null;
  }
}
