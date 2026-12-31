import './ui/style.css';
import { ARENAS, CHARS, MOVES, TICK_RATE, type ArenaId, type CharId, type GameEvent, type Level, type LobbyState } from '@fg/shared';
import { GameScene, type FrameView } from './render/scene';
import { Online } from './net/online';
import { LocalMatch, type DummyMode } from './game/local';
import { Pad, PadMenu, readPad } from './input/gamepad';
import { canFullscreen, enterFullscreen, isFullscreen, isInstalled, toggleFullscreen } from './input/fullscreen';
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

const profile = { name: store.get('name', ''), char: (Object.hasOwn(CHARS, store.get('char', '')) ? store.get('char', '') : 'raizen') as CharId };
const scene = new GameScene(canvas);
const audio = new Audio();
audio.sfxVolume = Number(store.get('sfx', '0.7'));
audio.musicVolume = Number(store.get('music', '0.35'));
const controls = new Controls(scene.look, canvas);
const hud = new Hud(hudEl, touchEl, controls, () => pauseMenu());

type Mode = 'menu' | 'online' | 'training' | 'cpu';
let mode: Mode = 'menu';
let local: LocalMatch | null = null;
let cpuSetup = { foe: 'kairu' as CharId, arena: 'forest' as ArenaId, level: (['easy', 'medium', 'hard'].includes(store.get('level', '')) ? store.get('level', '') : 'medium') as Level };
let resultShown = false;
let padSeen = false;
let usingPad = false;
addEventListener('pointerdown', () => (usingPad = false));
const padMenu = new PadMenu();
let paused = false;
let lastPhase = '';
let goUntil = 0;
let fightersKey = '';

const online = new Online({
  slot: () => {},
  lobby: (s) => onLobby(s),
  result: (winner, reason) => showResult(winner, reason),
  connection: (ok) => toast(ok ? 'Reconnected' : 'Connection lost — reconnecting…', ok ? 2000 : 8000),
  closed: (reason) => { toast(reason); showMenu(); },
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

function screen(html: string, actions: Record<string, (el: HTMLElement) => void> = {}, kind = '') {
  ui.innerHTML = `<section class="screen ${kind}">${html}</section>`;
  // With a controller, each screen opens with its main button ready.
  if (usingPad) ui.querySelector<HTMLElement>('button.primary')?.focus();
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

/** Phones play without browser bars. Only works from a tap. */
function goFullscreen() {
  if (isTouch() && !isInstalled() && store.get('fullscreen', 'on') === 'on') void enterFullscreen();
}

// Android drops full screen on back or app switch; the next tap restores it.
addEventListener('pointerup', (e) => {
  if (e.pointerType === 'touch' && controls.enabled && !isFullscreen()) goFullscreen();
});

type InstallPrompt = Event & { prompt(): Promise<void> };
let installPrompt: InstallPrompt | null = null;
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e as InstallPrompt;
  if (mode === 'menu' && ui.querySelector('[data-a=cpu]')) showMenu();
});

const fullscreenButton = () => (canFullscreen() && !isInstalled() ? `<button data-a="full">${isFullscreen() ? 'Exit full screen' : 'Full screen'}</button>` : '');

const rivalOf = (c: CharId): CharId => {
  const all = Object.keys(CHARS) as CharId[];
  return all[(all.indexOf(c) + 1) % all.length]!;
};

function menuFighters() {
  ensureFighters(profile.char, rivalOf(profile.char));
}

const portrait = (id: CharId) => `${import.meta.env.BASE_URL}portraits/${id}.png`;

function showMenu() {
  mode = 'menu';
  local = null;
  paused = false;
  lastPhase = '';
  playing(false);
  scene.reset();
  scene.showcase = 'pair';
  menuFighters();
  const install = installPrompt ? '<button data-a="install">Install app</button>' : '';
  const iosTip = !canFullscreen() && isTouch() && !isInstalled() ? '<p class="sub">For full screen on iPhone: Share → Add to Home Screen.</p>' : '';
  screen(
    `<div class="title"><h1>Storm &amp; Flame</h1><p class="tag">Anime duels</p></div>
     <div class="menu main"><button class="primary" data-a="cpu">Play · VS CPU</button><button data-a="online">Versus online</button><button data-a="training">Training</button>
     <button data-a="select">Character select</button><div class="row"><button data-a="settings">Settings</button><button data-a="controls">Controls</button></div></div>
     <div class="row">${fullscreenButton()}${install}</div>${iosTip}`,
    {
      cpu: () => showCpu(),
      online: showOnline,
      training: () => showTraining(),
      select: () => showSelect(),
      settings: () => showSettings(showMenu),
      controls: () => showControls(showMenu),
      full: () => { toggleFullscreen(); },
      install: () => { void installPrompt?.prompt(); installPrompt = null; },
    },
    'home',
  );
}

function choose(id: string | undefined) {
  profile.char = id as CharId;
  store.set('char', profile.char);
}

function showSelect() {
  playing(false);
  scene.showcase = 'solo';
  menuFighters();
  const c = CHARS[profile.char];
  screen(
    `<div class="roster-title" style="--c:${c.color}"><small>${c.element}</small><h2>${c.name}</h2><b>${c.title}</b></div>
     ${charCards(profile.char)}
     <div class="row"><button data-a="back">Back</button><button class="primary" data-a="go">Fight with ${c.name}</button></div>`,
    {
      char: (el) => { choose(el.dataset.v); refocus(el, showSelect); },
      back: showMenu,
      go: showCpu,
    },
    'select',
  );
}

function showControls(back: () => void) {
  const rows = [
    ['Move', 'Left stick', 'W A S D', 'Left stick'], ['Punch chain', 'ATK', 'J / left click', 'X'], ['Heavy', 'HEAVY', 'K', 'Y'], ['Kick', 'KICK', 'L', 'B'],
    ['Jump', 'JUMP', 'Space', 'A'], ['Dodge / break a combo', 'DODGE', 'Shift', 'RB'], ['Block / parry', 'BLOCK', 'F / right click', 'LB'],
    ['Abilities', 'S1 S2 S3', '1 2 3', 'LT + X Y B'], ['Ultimate', 'ULT', 'R', 'RT'],
  ];
  screen(
    `<h2>Controls</h2><table class="panel"><tr><th></th><th>Touch</th><th>Keyboard</th><th>Xbox pad</th></tr>${rows.map((r) => `<tr>${r.map((c, i) => (i ? `<td>${c}</td>` : `<th>${c}</th>`)).join('')}</tr>`).join('')}</table>
     <p class="keys"><b>Air combo:</b> punch, punch, punch (the launcher), Jump as it connects, then punch, punch, Heavy.<br>
     Dodge or block at the last moment, then attack to counter. After two hits, Dodge breaks you free.</p>
     <button class="primary" data-a="back">Back</button>`,
    { back },
  );
}

function showCpu() {
  playing(false);
  scene.showcase = 'pair';
  const pick = (name: string, value: string, label: string, on: boolean) => `<button class="${on ? 'card sel' : ''}" data-a="${name}" data-v="${value}">${label}</button>`;
  screen(
    `<h2>VS CPU</h2>${charCards(profile.char)}
     <div class="row foes">Opponent ${Object.values(CHARS).map((c) => `<button class="card mini ${c.id === cpuSetup.foe ? 'sel' : ''}" style="--c:${c.color}" data-a="foe" data-v="${c.id}" aria-label="${c.name}"><img src="${portrait(c.id)}" alt=""></button>`).join('')}</div>
     <div class="row">Difficulty: ${(['easy', 'medium', 'hard'] as const).map((l) => pick('level', l, l, l === cpuSetup.level)).join('')}</div>
     ${arenaButtons(cpuSetup.arena, true)}
     <div class="row"><button data-a="back">Back</button><button class="primary" data-a="start">Fight</button></div>`,
    {
      char: (el) => { choose(el.dataset.v); refocus(el, showCpu); },
      foe: (el) => { cpuSetup.foe = el.dataset.v as CharId; refocus(el, showCpu); },
      level: (el) => { cpuSetup.level = el.dataset.v as Level; store.set('level', cpuSetup.level); refocus(el, showCpu); },
      arena: (el) => { cpuSetup.arena = el.dataset.v as ArenaId; refocus(el, showCpu); },
      back: showMenu,
      start: () => startCpu(),
    },
  );
}

/** Redraw a screen and keep the controller's highlight on the same choice. */
function refocus(el: HTMLElement, redraw: () => void) {
  const had = document.activeElement === el;
  redraw();
  if (had) ui.querySelector<HTMLElement>(`[data-a="${el.dataset.a}"][data-v="${el.dataset.v}"]`)?.focus();
}

function beginLocal(match: LocalMatch, arena: ArenaId, names: [string, string]) {
  goFullscreen();
  local = match;
  mode = match.kind;
  paused = false;
  resultShown = false;
  wasCounting = false;
  const [a, b] = match.world.fighters;
  ensureFighters(a.char, b.char);
  scene.setArena(arena);
  scene.reset();
  playing(true);
  hud.setup(names, [a.char, b.char]);
  if (match.kind === 'cpu') hud.intro(names, [a.char, b.char]);
}

function startCpu() {
  const { foe, arena, level } = cpuSetup;
  beginLocal(new LocalMatch(profile.char, foe, 'cpu', level), arena, [CHARS[profile.char].name, `${CHARS[foe].name} · CPU ${level}`]);
}

function showCpuResult(match: LocalMatch) {
  window.setTimeout(() => {
    if (local !== match) return;
    playing(false);
    const w = match.winner;
    screen(
      `<div class="big-result ${w === 0 ? '' : 'lose'}">${w === 0 ? 'Victory' : w === 1 ? 'Defeat' : 'Draw'}</div>
       <p class="sub">Rounds ${match.score[0]} – ${match.score[1]} · CPU ${match.level}</p>
       <div class="row"><button class="primary" data-a="rematch">Rematch</button><button data-a="change">Change fighters</button><button data-a="quit">Main menu</button></div>`,
      { rematch: startCpu, change: () => { local = null; mode = 'menu'; showCpu(); }, quit: showMenu },
      'result',
    );
  }, 1600);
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
  goFullscreen();
  screen(`<h2>${label}</h2><p class="sub">Connecting… this can take a few seconds.</p><button data-a="cancel">Cancel</button>`, { cancel: () => { cancelled = true; online.leave(); showOnline(); } });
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
  const offline = !navigator.onLine;
  screen(
    `<h2>Online multiplayer</h2>
     <p class="sub">The player who creates the room hosts it: keep the game open while your friend joins.</p>
     ${offline ? '<p class="sub">You are offline. VS CPU and Training still work.</p>' : ''}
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

const charCards = (selected: CharId) => {
  const s = CHARS[selected];
  return `<div class="cards">${Object.values(CHARS).map((c) => `<button class="card ${c.id === selected ? 'sel' : ''}" style="--c:${c.color}" data-a="char" data-v="${c.id}" aria-label="${c.name}, ${c.element}">
     <img src="${portrait(c.id)}" alt="" width="220" height="220"><b>${c.name}</b></button>`).join('')}</div>
   <div class="detail" style="--c:${s.color}"><div><b>${s.title} · ${s.element}</b><small>${s.bio}</small><small class="moves">${['s1', 's2', 's3', 'ult'].map((k) => MOVES[s.id][k]!.name).join(' · ')}</small></div>
     <div>${Object.entries(s.stats).map(([k, v]) => `<span class="stat">${k}<i style="width:${v * 10}%"></i></span>`).join('')}</div></div>`;
};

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
    if (!['countdown', 'fight', 'roundover', 'paused'].includes(lastPhase)) {
      scene.reset();
      paused = false;
      playing(true);
    } else if (!paused && ui.innerHTML && !controls.enabled) playing(true);
    hud.setup([a.name, b.name], [a.char, b.char]);
    if (lastPhase === 'lobby' && s.phase === 'countdown') hud.intro([a.name, b.name], [a.char, b.char]);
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
      `<div class="big-result ${winner === meSlot ? '' : 'lose'}">${title}</div><p class="sub">Rounds ${s?.score[meSlot] ?? 0} – ${s?.score[1 - meSlot] ?? 0} · ${esc(reason)}</p>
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
      'result',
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
  const foe = rivalOf(profile.char);
  const match = new LocalMatch(profile.char, foe, 'training');
  match.dummy = dummy;
  beginLocal(match, arena, [CHARS[profile.char].name, `${CHARS[foe].name} (dummy)`]);
}

function resume() {
  paused = false;
  playing(true);
}

function pauseMenu() {
  if (mode === 'menu' || (mode === 'cpu' && local?.phase === 'over')) return;
  paused = true;
  controls.enabled = false;
  controls.release();
  touchEl.hidden = true;
  const dummy = local?.dummy;
  const middle = mode === 'online' ? '<p class="sub">Online matches keep running.</p>'
    : mode === 'cpu' ? '<button data-a="restart">Restart match</button>'
    : `<p class="keys">${Object.values(MOVES[local!.world.fighters[0].char]).map((m) => `${m.name} ${m.dmg}`).join(' · ')}</p><div class="row">Dummy:${(['idle', 'block', 'fight'] as const).map((m) => `<button class="${dummy === m ? 'card sel' : ''}" data-a="dummy" data-v="${m}">${m}</button>`).join('')}</div>`;
  screen(
    `<h2>${mode === 'online' ? 'Menu' : 'Paused'}</h2>${middle}
     <div class="menu"><button class="primary" data-a="resume">Resume</button>${fullscreenButton()}<button data-a="settings">Settings</button><button data-a="quit">${mode === 'online' ? 'Forfeit and leave' : 'Main menu'}</button></div>`,
    {
      resume: () => { goFullscreen(); resume(); },
      restart: startCpu,
      full: () => { toggleFullscreen(); resume(); },
      dummy: (el) => { if (local) local.dummy = el.dataset.v as DummyMode; resume(); },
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
      <label>Full screen on phone</label><select id="fs">${['on', 'off'].map((v) => `<option ${v === store.get('fullscreen', 'on') ? 'selected' : ''}>${v}</option>`).join('')}</select>
      <label>Performance readout</label><select id="perf">${['off', 'on'].map((v) => `<option ${v === store.get('perf', 'off') ? 'selected' : ''}>${v}</option>`).join('')}</select>
      <label>Screen shake</label><select id="shake">${['off', 'on'].map((v) => `<option ${v === store.get('shake', 'off') ? 'selected' : ''}>${v}</option>`).join('')}</select>
     </div>
     <button class="primary" data-a="save">Done</button>`,
    {
      save: () => {
        const q = ui.querySelector<HTMLSelectElement>('#quality')!.value;
        if (q !== preset) { store.set('quality', q); scene.setPreset(q as Preset | 'auto'); }
        audio.sfxVolume = Number(ui.querySelector<HTMLInputElement>('#sfx')!.value);
        audio.musicVolume = Number(ui.querySelector<HTMLInputElement>('#music')!.value);
        store.set('sfx', String(audio.sfxVolume));
        store.set('music', String(audio.musicVolume));
        audio.apply();
        const shake = ui.querySelector<HTMLSelectElement>('#shake')!.value;
        store.set('shake', shake);
        const perf = ui.querySelector<HTMLSelectElement>('#perf')!.value;
        store.set('perf', perf);
        showPerf = perf === 'on';
        scene.shakeEnabled = shake === 'on';
        store.set('fullscreen', ui.querySelector<HTMLSelectElement>('#fs')!.value);
        back();
      },
    },
  );
}

addEventListener('gamepaddisconnected', () => {
  padSeen = false;
  if (controls.enabled && mode !== 'menu' && !isTouch()) pauseMenu();
});
addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && mode !== 'menu' && controls.enabled) pauseMenu();
});
addEventListener('pointerdown', () => audio.unlock());

// Read-only hook for automated tests: open the game with ?debug.
if (new URLSearchParams(location.search).has('debug')) Object.assign(window, { __fg: { online, scene, local: () => local } });

/** Damage of the most recent combo, for practice. */
const drill = { hits: 0, dmg: 0 };

function playEvents(events: GameEvent[], view: FrameView) {
  for (const e of events) {
    if (e.e === 'hit' && e.p === view.me) {
      if (view.fighters[view.me]!.combo <= 1) drill.hits = drill.dmg = 0;
      drill.hits++;
      drill.dmg += e.dmg ?? 0;
    }
    if (e.e === 'cast' && e.move === 'ult') {
      const f = view.fighters[e.p]!;
      hud.cutIn(f.char, MOVES[f.char].ult!.name, e.p);
    }
    if (e.e === 'cast' || (e.e === 'hit' && (e.dmg ?? 0) >= 90)) hud.speedLines();
    scene.handleEvent(e, view.fighters);
    audio.play(e.e === 'swing' && CHARS[view.fighters[e.p]!.char].element === 'blade' ? 'slash' : e.e, e.e === 'hit' ? Math.min(1, (e.dmg ?? 40) / 100 + 0.3) : 1);
  }
}

const CALLOUTS: Partial<Record<GameEvent['e'], string>> = { perfect: 'PERFECT DODGE', parry: 'PARRY', break: 'GUARD BREAK', counter: 'COUNTER' };
let callout = '';
let calloutUntil = 0;

let last = performance.now();
let acc = 0;
let wasCounting = false;

function roundCall(winner: number, me: number, timeUp: boolean) {
  const result = winner < 0 ? 'Round drawn' : winner === me ? 'You win the round' : 'Round lost';
  return `${timeUp ? 'TIME' : 'K.O.'}\n${result}`;
}

function handlePad(dt: number) {
  const pad = readPad();
  const keys = padMenu.pressed(pad);
  if (!pad) return;
  if (!padSeen) {
    padSeen = true;
    toast('Controller connected — see Settings for buttons', 4000);
  }
  if (keys.size) {
    audio.unlock();
    usingPad = true;
  }
  controls.padLook(dt);
  if (keys.has(Pad.Start) && mode !== 'menu') {
    if (controls.enabled) pauseMenu();
    else if (ui.querySelector('[data-a=resume]')) resume();
  } else if (!controls.enabled) padMenu.navigate(ui, keys);
}

let showPerf = false;
let due = 0;
let cpuMs = 0;

function frame(now: number) {
  requestAnimationFrame(frame);
  if (document.hidden) { last = now; return; }
  // Never draw faster than 60 a second, and menus at 30: less heat and battery on 120 Hz screens.
  const interval = 1000 / (controls.enabled || local || mode === 'online' ? 60 : 30);
  if (now < due - 2) return;
  due = Math.max(due + interval, now);
  const started = performance.now();
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  acc += dt;
  while (acc >= 1 / TICK_RATE) {
    acc -= 1 / TICK_RATE;
    if (mode === 'online') online.tick(controls.read(scene.heading));
    else if (local && !paused) local.tick(controls.read(scene.heading));
  }
  const alpha = acc * TICK_RATE;
  handlePad(dt);

  let view: FrameView | null = null;
  let events: GameEvent[] = [];
  let seconds = -1;
  let info = `${Math.round(scene.adaptive.fps)} FPS`;
  let announce = '';
  if (local) {
    view = local.view(paused ? 0 : alpha);
    events = local.takeEvents();
    if (local.kind === 'training') {
      hud.setRounds(null);
      info = `Training · dummy: ${local.dummy} · last combo ${drill.hits} hits, ${drill.dmg} damage · ${info}`;
    }
    else {
      seconds = Math.ceil(local.timer / TICK_RATE);
      info = `CPU ${local.level} · ${info}`;
      hud.setRounds(local.score);
      if (local.phase === 'countdown') {
        announce = `ROUND ${local.round}\n${Math.max(1, seconds)}`;
        seconds = 180;
        wasCounting = true;
      } else if (wasCounting && local.phase === 'fight') {
        wasCounting = false;
        goUntil = now + 900;
        audio.play('go');
      }
      if (local.phase === 'roundover') {
        announce = roundCall(local.roundWinner, 0, local.timeUp);
        seconds = 0;
      } else if (local.phase === 'over') {
        announce = local.timer <= 0 ? 'TIME' : 'K.O.';
        if (!resultShown) {
          resultShown = true;
          showCpuResult(local);
        }
      } else if (now < goUntil) announce = 'FIGHT!';
    }
  } else if (mode === 'online' && online.snap && lastPhase !== 'lobby') {
    view = online.view(dt, alpha);
    events = online.takeEvents();
    const s = online.snap;
    seconds = Math.ceil(s.timer / TICK_RATE);
    info = `Ping ${online.ping} ms · ${info}`;
    hud.setRounds(s.score);
    if (s.phase === 'countdown') {
      announce = `ROUND ${s.round}\n${Math.max(1, seconds)}`;
      seconds = 180;
      wasCounting = true;
    } else if (wasCounting && s.phase === 'fight') {
      wasCounting = false;
      goUntil = now + 900;
      audio.play('go');
    } else if (s.phase === 'paused') {
      announce = `Opponent disconnected\n${seconds}s`;
      seconds = -1;
    } else if (s.phase === 'roundover') {
      const [a, b] = s.fighters;
      const winner = a.hp === b.hp ? -1 : a.hp / CHARS[a.char].maxHp > b.hp / CHARS[b.char].maxHp ? 0 : 1;
      announce = roundCall(winner, online.me, a.hp > 0 && b.hp > 0);
      seconds = 0;
    } else if (s.phase === 'over') announce = 'K.O.';
    if (now < goUntil) announce = 'FIGHT!';
  }

  if (view) {
    for (const e of events) if (CALLOUTS[e.e]) { callout = CALLOUTS[e.e]!; calloutUntil = now + 800; }
    playEvents(events, view);
    if (!announce && now < calloutUntil) announce = callout;
    hud.setHints(padSeen);
    if (showPerf) {
      const r = scene.stats();
      info += ` · ${(1000 / Math.max(1, scene.adaptive.fps)).toFixed(1)} ms frame · ${cpuMs.toFixed(1)} ms work · ${r.calls} draws · ${r.triangles} tris · ${r.particles} particles · ${r.preset}`;
    }
    hud.update(view.fighters, view.me, seconds, info, announce);
  }
  scene.render(view, dt);
  cpuMs += (performance.now() - started - cpuMs) * 0.05;
}

scene.setPreset(store.get('quality', 'auto') as Preset | 'auto');
scene.shakeEnabled = store.get('shake', 'off') === 'on';
showPerf = store.get('perf', 'off') === 'on';
showMenu();
requestAnimationFrame(frame);

// Invite links open straight into the room; a reload mid-match reconnects.
const invite = new URLSearchParams(location.search).get('room');
void (async () => {
  if (navigator.onLine) {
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
