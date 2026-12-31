import './ui/style.css';
import { ARENAS, CHARS, MOVES, TICK_RATE, type ArenaId, type CharId, type GameEvent, type LobbyState } from '@fg/shared';
import { GameScene, type FrameView } from './render/scene';
import { Online, serverUrl } from './net/online';
import { Training, type DummyMode } from './game/training';
import { Controls, isTouch } from './input/controls';
import { Audio } from './audio/audio';
import { Hud } from './ui/hud';
import type { Preset } from './render/quality';

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector(sel) as T;
const canvas = $<HTMLCanvasElement>('#game');
const ui = $('#ui');
const hudEl = $('#hud');
const touchEl = $('#touch');

const store = {
  get(k: string, d: string) { try { return localStorage.getItem(`fg.${k}`) ?? d; } catch { return d; } },
  set(k: string, v: string) { try { localStorage.setItem(`fg.${k}`, v); } catch { /* private mode */ } },
};

const profile = { name: store.get('name', ''), char: (store.get('char', 'raizen') === 'kairu' ? 'kairu' : 'raizen') as CharId };
const scene = new GameScene(canvas);
const audio = new Audio();
audio.sfxVolume = Number(store.get('sfx', '0.7'));
audio.musicVolume = Number(store.get('music', '0.35'));
const controls = new Controls(scene.look, canvas);
const hud = new Hud(hudEl, touchEl, controls, () => pauseMenu());

type Mode = 'menu' | 'online' | 'training';
let mode: Mode = 'menu';
let training: Training | null = null;
let paused = false;
let lastPhase = '';
let goUntil = 0;
let fightersKey = '';

const online = new Online({
  slot: () => {},
  lobby: (s) => onLobby(s),
  result: (winner, reason) => showResult(winner, reason),
  connection: (ok) => toast(ok ? 'Reconnected' : 'Connection lost — reconnecting…', ok ? 2000 : 8000),
  closed: () => { toast('Disconnected from the server'); showMenu(); },
});

let toastTimer = 0;
function toast(msg: string, ms = 4000) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (t.hidden = true), ms);
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function screen(html: string, actions: Record<string, (el: HTMLElement) => void> = {}) {
  ui.innerHTML = `<section class="screen">${html}</section>`;
  ui.querySelectorAll<HTMLElement>('[data-a]').forEach((b) =>
    b.addEventListener('click', () => {
      audio.unlock();
      audio.play('ui');
      actions[b.dataset.a!]?.(b);
    }),
  );
}

function playing(on: boolean) {
  controls.enabled = on;
  if (!on) controls.release();
  hudEl.hidden = !on;
  touchEl.hidden = !on || !isTouch();
  hud.showAbilityBar(!isTouch());
  document.body.classList.toggle('playing', on);
  if (on) ui.innerHTML = '';
  else if (document.pointerLockElement) document.exitPointerLock();
}

function goLandscape() {
  if (!isTouch()) return;
  // Supported on Android; iOS shows the rotate hint instead.
  void document.documentElement.requestFullscreen?.()
    .then(() => (screen_ as { lock?: (o: string) => Promise<void> }).lock?.('landscape'))
    .catch(() => {});
}
const screen_ = window.screen.orientation as unknown;

function menuFighters() {
  fightersKey = 'raizen,kairu';
  void scene.setFighters('raizen', 'kairu').catch(() => toast('Could not load fighter models'));
}

function showMenu() {
  mode = 'menu';
  training = null;
  paused = false;
  lastPhase = '';
  playing(false);
  scene.reset();
  menuFighters();
  screen(
    `<h1>Storm &amp; Flame</h1><p class="sub">Online 3D anime duels</p>
     <div class="menu"><button class="primary" data-a="online">Online battle</button><button data-a="training">Training</button><button data-a="settings">Settings</button></div>`,
    { online: showOnline, training: () => showTraining(), settings: () => showSettings(showMenu) },
  );
}

function readName() {
  const input = ui.querySelector<HTMLInputElement>('#name');
  if (input) {
    profile.name = input.value.trim().slice(0, 14);
    store.set('name', profile.name);
  }
}

async function connect(label: string, fn: () => Promise<void>) {
  readName();
  goLandscape();
  screen(`<h2>${label}</h2><p class="sub">Connecting… a free server can take up to a minute to wake.</p><button data-a="cancel">Cancel</button>`, { cancel: () => { cancelled = true; online.leave(); showOnline(); } });
  let cancelled = false;
  try {
    mode = 'online';
    await fn();
    if (cancelled) online.leave();
    else if (online.lobby) onLobby(online.lobby);
  } catch (err) {
    if (cancelled) return;
    mode = 'menu';
    const msg = (err as Error)?.message || 'Could not reach the server';
    toast(/not found|invalid|locked/i.test(msg) ? 'Room not found or already full' : msg, 6000);
    showOnline();
  }
}

function showOnline() {
  mode = 'menu';
  playing(false);
  const missing = !serverUrl();
  screen(
    `<h2>Online multiplayer</h2>
     ${missing ? '<p class="sub">No game server is configured yet. Add its address in Settings.</p>' : ''}
     <input class="input" id="name" maxlength="14" placeholder="Your name" value="${esc(profile.name)}">
     <div class="menu"><button class="primary" data-a="quick">Quick match</button><button data-a="create">Create private room</button></div>
     <div class="row"><input class="input" id="code" inputmode="numeric" maxlength="6" placeholder="Room code" style="width:150px"><button data-a="join">Join room</button></div>
     <div class="row"><button data-a="back">Back</button><button data-a="settings">Settings</button></div>`,
    {
      quick: () => void connect('Quick match', () => online.quick(profile.name, profile.char)),
      create: () => void connect('Private room', () => online.create(profile.name, profile.char)),
      join: () => {
        const code = ui.querySelector<HTMLInputElement>('#code')!.value.trim();
        if (!/^\d{6}$/.test(code)) return toast('Enter the 6-digit room code');
        void connect('Joining room', () => online.join(code, profile.name, profile.char));
      },
      back: showMenu,
      settings: () => showSettings(showOnline),
    },
  );
}

const charCards = (selected: CharId) =>
  `<div class="cards">${Object.values(CHARS).map((c) => `<button class="card ${c.id === selected ? 'sel' : ''}" style="--c:${c.color}" data-a="char" data-v="${c.id}">
     <b>${c.name}</b><small>${c.title}</small>
     ${Object.entries(c.stats).map(([k, v]) => `<span class="stat">${k}<i style="width:${v * 10}%"></i></span>`).join('')}
     <small>${['s1', 's2', 's3', 'ult'].map((s) => MOVES[c.id][s]!.name).join(' · ')}</small></button>`).join('')}</div>`;

const arenaButtons = (selected: ArenaId, enabled: boolean) =>
  `<div class="row">${Object.values(ARENAS).map((a) => `<button class="${a.id === selected ? 'card sel' : ''}" data-a="arena" data-v="${a.id}" ${enabled ? '' : 'disabled'}>${a.name}</button>`).join('')}</div>`;

function ensureFighters(a: CharId, b: CharId) {
  const key = `${a},${b}`;
  if (key === fightersKey) return;
  fightersKey = key;
  void scene.setFighters(a, b).catch(() => { fightersKey = ''; toast('Could not load fighter models'); });
}

function onLobby(s: LobbyState) {
  if (mode !== 'online') return;
  const [a, b] = s.players;
  if (s.phase === 'lobby') {
    lastPhase = 'lobby';
    playing(false);
    ensureFighters(a.char, b.char);
    scene.setArena(s.arena);
    scene.reset();
    showLobby(s);
  } else if (s.phase === 'over') {
    showResult(s.winner ?? -1, s.reason);
  } else {
    ensureFighters(a.char, b.char);
    scene.setArena(s.arena);
    if (lastPhase !== 'countdown' && lastPhase !== 'fight' && lastPhase !== 'paused') {
      scene.reset();
      paused = false;
      playing(true);
    } else if (!paused && ui.innerHTML && !controls.enabled) playing(true);
    hud.setup([a.name, b.name], [a.wins, b.wins]);
    lastPhase = s.phase;
  }
}

function showLobby(s: LobbyState) {
  const me = s.players[online.me]!;
  const link = `${location.origin}${location.pathname}?room=${s.code}`;
  const box = (i: number) => {
    const p = s.players[i]!;
    if (!p.present) return `<div class="fighter-box" style="--c:#555"><b>Waiting…</b><br><small>for an opponent</small></div>`;
    return `<div class="fighter-box" style="--c:${CHARS[p.char].color}"><b>${esc(p.name)}${i === online.me ? ' (you)' : ''}</b><br>${CHARS[p.char].name}<br>
      <span class="${p.ready ? 'ready' : ''}">${!p.connected ? 'Reconnecting…' : p.ready ? 'Ready ✓' : 'Not ready'}</span></div>`;
  };
  screen(
    `${s.isPrivate ? `<div class="row"><span class="code">${s.code}</span><button data-a="invite">Invite</button></div>` : `<h2>Quick match</h2>`}
     <div class="versus">${box(0)}<h2>VS</h2>${box(1)}</div>
     ${charCards(me.char)}
     ${arenaButtons(s.arena, online.me === 0)}
     <div class="row"><button data-a="leave">Leave</button><button class="primary" data-a="ready">${me.ready ? 'Cancel ready' : 'Ready'}</button></div>`,
    {
      char: (el) => {
        profile.char = el.dataset.v as CharId;
        store.set('char', profile.char);
        online.send('select', { char: profile.char });
      },
      arena: (el) => online.send('arena', { arena: el.dataset.v }),
      ready: () => online.send('ready', { ready: !me.ready }),
      leave: () => { online.leave(); showOnline(); },
      invite: () => void share(link),
    },
  );
}

async function share(url: string) {
  try {
    if (navigator.share) await navigator.share({ title: 'Storm & Flame', text: 'Fight me!', url });
    else {
      await navigator.clipboard.writeText(url);
      toast('Invite link copied');
    }
  } catch (e) {
    if ((e as Error).name !== 'AbortError') toast(url, 12000);
  }
}

function showResult(winner: number, reason: string) {
  if (mode !== 'online') return;
  lastPhase = 'over';
  const s = online.lobby;
  const meSlot = online.me;
  // Let the knockout play out before covering the screen.
  const delay = reason === 'K.O.' ? 1600 : 200;
  const key = `${winner}|${reason}`;
  pendingResult = key;
  window.setTimeout(() => {
    if (mode !== 'online' || lastPhase !== 'over' || pendingResult !== key) return;
    playing(false);
    const me = online.lobby?.players[meSlot];
    const opponentHere = !!online.lobby?.players[1 - meSlot]?.present;
    const title = winner < 0 ? 'Draw' : winner === meSlot ? 'Victory' : 'Defeat';
    screen(
      `<div class="big-result ${winner === meSlot ? '' : 'lose'}">${title}</div><p class="sub">${esc(reason)}</p>
       <div class="row">${opponentHere && s?.phase === 'over' ? `<button class="primary" data-a="rematch" ${me?.rematch ? 'disabled' : ''}>${me?.rematch ? 'Waiting for opponent…' : online.lobby?.players[1 - meSlot]?.rematch ? 'Accept rematch' : 'Rematch'}</button>` : ''}
       <button data-a="lobby">Return to lobby</button><button data-a="quit">Main menu</button></div>`,
      {
        rematch: () => online.send('rematch'),
        lobby: () => {
          pendingResult = '';
          if (online.lobby?.phase === 'over') online.send('tolobby');
          else if (online.lobby) onLobby(online.lobby);
        },
        quit: () => { online.leave(); showMenu(); },
      },
    );
  }, delay);
}
let pendingResult = '';

function showTraining(arena: ArenaId = 'forest') {
  playing(false);
  screen(
    `<h2>Training</h2>${charCards(profile.char)}${arenaButtons(arena, true)}
     <div class="row"><button data-a="back">Back</button><button class="primary" data-a="start">Start</button></div>
     <p class="keys">Move WASD · Click to capture mouse (camera) · J / left click punch · K heavy · L kick · Space jump · Shift dodge · F / right click block · 1 2 3 abilities · R ultimate<br>
     Dodge or block at the last moment, then attack to counter. Attack during a dodge for a dash strike.</p>`,
    {
      char: (el) => { profile.char = el.dataset.v as CharId; store.set('char', profile.char); showTraining(arena); },
      arena: (el) => showTraining(el.dataset.v as ArenaId),
      back: showMenu,
      start: () => startTraining(arena),
    },
  );
}

function startTraining(arena: ArenaId, dummy: DummyMode = 'idle') {
  goLandscape();
  const foe: CharId = profile.char === 'raizen' ? 'kairu' : 'raizen';
  training = new Training(profile.char, foe);
  training.mode = dummy;
  mode = 'training';
  paused = false;
  ensureFighters(profile.char, foe);
  scene.setArena(arena);
  scene.reset();
  playing(true);
  hud.setup([CHARS[profile.char].name, `${CHARS[foe].name} (dummy)`], [0, 0]);
}

function resume() {
  paused = false;
  playing(true);
}

function pauseMenu() {
  if (mode === 'menu') return;
  paused = true;
  controls.enabled = false;
  controls.release();
  touchEl.hidden = true;
  const dummy = training?.mode;
  screen(
    `<h2>${mode === 'training' ? 'Paused' : 'Menu'}</h2>
     ${mode === 'online' ? '<p class="sub">Online matches keep running.</p>' : `<div class="row">Dummy:${(['idle', 'block', 'fight'] as const).map((m) => `<button class="${dummy === m ? 'card sel' : ''}" data-a="dummy" data-v="${m}">${m}</button>`).join('')}</div>`}
     <div class="menu"><button class="primary" data-a="resume">Resume</button><button data-a="settings">Settings</button><button data-a="quit">${mode === 'online' ? 'Forfeit and leave' : 'Main menu'}</button></div>`,
    {
      resume,
      dummy: (el) => { if (training) training.mode = el.dataset.v as DummyMode; resume(); },
      settings: () => showSettings(pauseMenu),
      quit: () => { online.leave(); showMenu(); },
    },
  );
}

function showSettings(back: () => void) {
  const preset = store.get('quality', 'auto');
  screen(
    `<h2>Settings</h2><div class="grid2 panel">
      <label>Graphics</label><select id="quality">${['auto', 'low', 'medium', 'high'].map((q) => `<option ${q === preset ? 'selected' : ''}>${q}</option>`).join('')}</select>
      <label>Effects volume</label><input id="sfx" type="range" min="0" max="1" step="0.05" value="${audio.sfxVolume}">
      <label>Music volume</label><input id="music" type="range" min="0" max="1" step="0.05" value="${audio.musicVolume}">
      <label>Game server</label><input class="input" id="server" placeholder="${esc((import.meta.env.VITE_SERVER_URL as string) || 'wss://your-server')}" value="${esc(store.get('server', ''))}">
     </div><button class="primary" data-a="save">Done</button>`,
    {
      save: () => {
        const q = ui.querySelector<HTMLSelectElement>('#quality')!.value;
        if (q !== preset) { store.set('quality', q); scene.setPreset(q as Preset | 'auto'); }
        audio.sfxVolume = Number(ui.querySelector<HTMLInputElement>('#sfx')!.value);
        audio.musicVolume = Number(ui.querySelector<HTMLInputElement>('#music')!.value);
        store.set('sfx', String(audio.sfxVolume));
        store.set('music', String(audio.musicVolume));
        audio.apply();
        let url = ui.querySelector<HTMLInputElement>('#server')!.value.trim();
        url = url.replace(/^http/, 'ws').replace(/\/$/, '');
        if (url && !/^wss?:\/\//.test(url)) url = `wss://${url}`;
        store.set('server', url);
        back();
      },
    },
  );
}

addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && mode !== 'menu' && controls.enabled) pauseMenu();
});
addEventListener('pointerdown', () => audio.unlock());

// Read-only hook for automated tests: open the game with ?debug.
if (new URLSearchParams(location.search).has('debug')) Object.assign(window, { __fg: { online, scene } });

function playEvents(events: GameEvent[], view: FrameView) {
  for (const e of events) {
    scene.handleEvent(e, view.fighters);
    audio.play(e.e, e.e === 'hit' ? Math.min(1, (e.dmg ?? 40) / 100 + 0.3) : 1);
  }
}

const CALLOUTS: Partial<Record<GameEvent['e'], string>> = { perfect: 'PERFECT DODGE', parry: 'PARRY', break: 'GUARD BREAK', counter: 'COUNTER' };
let callout = '';
let calloutUntil = 0;

let last = performance.now();
let acc = 0;
let wasCounting = false;

function frame(now: number) {
  requestAnimationFrame(frame);
  if (document.hidden) { last = now; return; }
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  acc += dt;
  while (acc >= 1 / TICK_RATE) {
    acc -= 1 / TICK_RATE;
    if (mode === 'online') online.tick(controls.read(scene.heading));
    else if (mode === 'training' && !paused) training!.tick(controls.read(scene.heading));
  }
  const alpha = acc * TICK_RATE;

  let view: FrameView | null = null;
  let events: GameEvent[] = [];
  let seconds = -1;
  let info = `${Math.round(scene.adaptive.fps)} FPS`;
  let announce = '';
  if (mode === 'training' && training) {
    view = training.view(paused ? 0 : alpha);
    events = training.takeEvents();
    info = `Training · dummy: ${training.mode} · ${info}`;
  } else if (mode === 'online' && online.snap && lastPhase !== 'lobby') {
    view = online.view(dt, alpha);
    events = online.takeEvents();
    const s = online.snap;
    seconds = Math.ceil(s.timer / TICK_RATE);
    info = `Ping ${online.ping} ms · ${info}`;
    if (s.phase === 'countdown') {
      announce = String(Math.max(1, seconds));
      seconds = 180;
      wasCounting = true;
    } else if (wasCounting && s.phase === 'fight') {
      wasCounting = false;
      goUntil = now + 900;
      audio.play('go');
    } else if (s.phase === 'paused') {
      announce = `Opponent disconnected\n${seconds}s`;
      seconds = -1;
    } else if (s.phase === 'over') announce = 'K.O.';
    if (now < goUntil) announce = 'FIGHT!';
  }

  if (view) {
    for (const e of events) if (CALLOUTS[e.e]) { callout = CALLOUTS[e.e]!; calloutUntil = now + 800; }
    playEvents(events, view);
    if (!announce && now < calloutUntil) announce = callout;
    hud.update(view.fighters, view.me, seconds, info, announce);
  }
  scene.render(view, dt);
}

scene.setPreset(store.get('quality', 'auto') as Preset | 'auto');
showMenu();
requestAnimationFrame(frame);

// Invite links open straight into the room; a reload mid-match reconnects.
const invite = new URLSearchParams(location.search).get('room');
void (async () => {
  if (serverUrl()) {
    mode = 'online';
    const ok = await online.resume();
    if (ok) return;
    mode = 'menu';
  }
  if (invite && /^\d{6}$/.test(invite)) {
    showOnline();
    ui.querySelector<HTMLInputElement>('#code')!.value = invite;
    toast('Enter your name, then tap Join room');
  }
})();

if (import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register('./sw.js').catch(() => {});
