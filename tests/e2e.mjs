/**
 * End-to-end multiplayer test: separate Chrome processes connected to each other over WebRTC.
 * A local PeerJS broker stands in for the public one.
 *   npm run build && npm run test:e2e
 */
import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';
import { PeerServer } from 'peer';

const SIGNAL = 2599, WEB = 4179;
const procs = [];
const run = (cmd, args) => procs.push(spawn(cmd, args, { stdio: 'ignore', detached: true }));
run('npx', ['vite', 'preview', 'client', '--port', String(WEB), '--strictPort']);
const broker = PeerServer({ port: SIGNAL, host: '127.0.0.1', path: '/' });

const results = [];
const check = (name, ok, detail = '') => {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];

async function player(mobile) {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-features=WebRtcHideLocalIpsWithMdns'] });
  const ctx = await browser.newContext(mobile ? { viewport: { width: 852, height: 393 }, isMobile: true, hasTouch: true } : { viewport: { width: 960, height: 540 } });
  await ctx.addInitScript((signal) => {
    localStorage.setItem('fg.signal', JSON.stringify(signal));
    localStorage.setItem('fg.energy', '100');
    localStorage.setItem('fg.quality', 'low');
  }, { host: '127.0.0.1', port: SIGNAL, path: '/', secure: false, config: { iceServers: [] } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  return { browser, page };
}

const state = (p) => p.page.evaluate(() => {
  const o = window.__fg.online;
  return { me: o.me, phase: o.snap?.phase, lobby: o.lobby, fighters: o.snap?.fighters, ping: o.ping };
});
async function until(p, fn, ms = 20000) {
  const end = Date.now() + ms;
  for (;;) {
    const s = await state(p).catch(() => null);
    if (s && fn(s)) return s;
    if (Date.now() > end) throw new Error(`timeout: ${fn}`);
    await sleep(100);
  }
}
/** Walk toward the opponent with whichever keys match the current camera direction. */
async function approach(p, ms) {
  const keys = await p.page.evaluate(() => {
    const { online, scene } = window.__fg;
    const me = online.snap.fighters[online.me];
    const foe = online.snap.fighters[1 - online.me];
    const rel = Math.atan2(foe.x - me.x, foe.z - me.z) - scene.heading;
    const fwd = Math.cos(rel), right = -Math.sin(rel);
    return [fwd > 0.38 && 'KeyW', fwd < -0.38 && 'KeyS', right > 0.38 && 'KeyD', right < -0.38 && 'KeyA'].filter(Boolean);
  });
  for (const k of keys) await p.page.keyboard.down(k);
  await sleep(ms);
  for (const k of keys) await p.page.keyboard.up(k);
}
const hold = async (p, key, ms) => { await p.page.keyboard.down(key); await sleep(ms); await p.page.keyboard.up(key); };
const gap = (s) => Math.hypot(s.fighters[0].x - s.fighters[1].x, s.fighters[0].z - s.fighters[1].z);

try {
  await sleep(3000);
  const A = await player(false);
  const B = await player(true);
  const url = `http://127.0.0.1:${WEB}/?debug`;

  await A.page.goto(url);
  await A.page.click('[data-a=online]');
  await A.page.fill('#name', 'Alpha');
  await A.page.click('[data-a=create]');
  const code = (await until(A, (s) => s.lobby?.code)).lobby.code;
  check('private room with 6-digit code', /^\d{6}$/.test(code), code);

  await B.page.goto(`${url}&room=${code}`);
  await B.page.fill('#name', 'Bravo');
  await B.page.click('[data-a=join]');
  await until(A, (s) => s.lobby?.players[1].present);
  check('second browser joins through the invite link', (await until(B, (s) => s.lobby?.players[1].present)).lobby.code === code);

  await A.page.click('[data-a=arena][data-v=desert]');
  await until(B, (s) => s.lobby.arena === 'desert');
  check('arena selection syncs', true);
  await B.page.click('[data-a=char][data-v=raizen]');
  await until(A, (s) => s.lobby.players[1].char === 'raizen');
  await B.page.click('[data-a=char][data-v=torvak]');
  await until(A, (s) => s.lobby.players[1].char === 'torvak');
  check('character selection syncs, including a new fighter', true);
  const C = await player(false);
  await C.page.goto(url);
  await C.page.click('[data-a=online]');
  await C.page.fill('#code', code);
  await C.page.click('[data-a=join]');
  await C.page.waitForFunction(() => /full/i.test(document.querySelector('#toast').textContent), null, { timeout: 20000 });
  check('a third player is told the room is full', true);
  await C.page.fill('#code', code === '111111' ? '222222' : '111111');
  await C.page.click('[data-a=join]');
  await C.page.waitForFunction(() => /not found/i.test(document.querySelector('#toast').textContent), null, { timeout: 20000 });
  check('a wrong code is reported', true);
  await C.browser.close();
  await B.page.screenshot({ path: 'test-output/lobby-phone.png' });
  await A.page.screenshot({ path: 'test-output/lobby.png' });

  await A.page.click('[data-a=ready]');
  await until(B, (s) => s.lobby.players[0].ready);
  await B.page.click('[data-a=ready]');
  await until(A, (s) => s.phase === 'fight');
  await until(B, (s) => s.phase === 'fight');
  check('ready-up starts the match for both', true);

  const before = (await state(B)).fighters[0];
  await hold(A, 'KeyD', 600);
  await sleep(600);
  let a = await state(A), b = await state(B);
  const moved = Math.hypot(b.fighters[0].x - before.x, b.fighters[0].z - before.z);
  check('B sees A move', moved > 1, `${moved.toFixed(2)} m`);
  check('positions agree on both clients', Math.hypot(a.fighters[0].x - b.fighters[0].x, a.fighters[0].z - b.fighters[0].z) < 0.3);

  // Ranged special, then the ultimate.
  const hp = async () => (await state(B)).fighters[1].hp;
  let h0 = await hp();
  await hold(A, 'Digit1', 80);
  await sleep(2000);
  let h1 = await hp();
  check('special ability damages opponent', h1 < h0, `${h0} -> ${h1}`);
  check('health matches on both clients', (await state(A)).fighters[1].hp === h1);
  check('cooldown and energy sync', (await state(B)).fighters[0].energy < 100);

  // Walk in and punch.
  for (let i = 0; i < 30 && gap(await state(A)) > 1.6; i++) await approach(A, 150);
  h0 = await hp();
  await A.page.screenshot({ path: 'test-output/fight.png' });
  for (let i = 0; i < 4; i++) { await hold(A, 'KeyJ', 60); await sleep(200); }
  await sleep(600);
  h1 = await hp();
  check('melee attack damage syncs', h1 < h0 && (await state(A)).fighters[1].hp === h1, `${h0} -> ${h1}`);
  await B.page.screenshot({ path: 'test-output/fight-mobile.png' });

  // Multitouch: joystick and a button at once, on the phone-sized client.
  const cdp = await B.page.context().newCDPSession(B.page);
  const s0 = (await state(A)).fighters[1];
  const stick = await B.page.locator('.stick').boundingBox();
  const jump = await B.page.locator('[data-bit="8"]').boundingBox();
  const mid = (r) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
  const sp = mid(stick), jp = mid(jump);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...sp, id: 1 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: sp.x, y: sp.y + 50, id: 1 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: sp.x, y: sp.y + 50, id: 1 }, { ...jp, id: 2 }] });
  let peak = 0;
  for (let i = 0; i < 8; i++) { await sleep(100); peak = Math.max(peak, (await state(A)).fighters[1].y); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(400);
  const s1 = (await state(A)).fighters[1];
  check('touch joystick + jump together, seen by the other client', peak > 0.3 && Math.hypot(s1.x - s0.x, s1.z - s0.z) > 0.8, `jump ${peak.toFixed(2)} m`);

  // Network drop and automatic reconnect.
  await sleep(2000);
  await B.page.evaluate(() => window.__fg.online.room.cut());
  await until(A, (s) => s.phase === 'paused');
  check('match pauses when a player drops', true);
  await until(A, (s) => s.phase === 'fight');
  await until(B, (s) => s.phase === 'fight');
  check('automatic reconnect resumes the match', true);

  // Full page reload mid-match.
  await B.page.reload();
  await until(B, (s) => s.phase === 'fight' && s.me === 1, 30000);
  await until(A, (s) => s.phase === 'fight');
  check('page reload rejoins the same match', (await state(B)).lobby.code === code);
  const x0 = (await state(A)).fighters[1];
  await hold(B, 'KeyS', 600);
  await sleep(600);
  const x1 = (await state(A)).fighters[1];
  check('input works after rejoining', Math.hypot(x1.x - x0.x, x1.z - x0.z) > 0.8);

  // Finish: ultimate plus repeated attacks until K.O.
  const deadline = Date.now() + 400000;
  const rounds = new Set();
  while (Date.now() < deadline) {
    const s = await state(A);
    if (s.lobby.phase === 'over') break;
    if (s.phase === 'fight') rounds.add(s.lobby.score.join('-'));
    if (s.phase !== 'fight') await sleep(300);
    else if (gap(s) > 1.8) await approach(A, 150);
    else { for (const k of ['KeyK', 'Digit3', 'KeyR', 'KeyL']) { await hold(A, k, 50); await sleep(250); } }
  }
  const ra = await until(A, (s) => s.lobby.phase === 'over');
  const rb = await until(B, (s) => s.lobby.phase === 'over');
  check('best of three: two rounds won', rounds.has('1-0') && ra.lobby.score[0] === 2 && rb.lobby.score[0] === 2, `${ra.lobby.score.join('-')}`);
  check('both clients agree on the winner', ra.lobby.winner === rb.lobby.winner && ra.lobby.winner === 0, ra.lobby.reason);
  await A.page.waitForSelector('.big-result', { timeout: 10000 });
  await B.page.waitForSelector('.big-result', { timeout: 10000 });
  check('victory and defeat screens', (await A.page.textContent('.big-result')) === 'Victory' && (await B.page.textContent('.big-result')) === 'Defeat');
  await A.page.screenshot({ path: 'test-output/victory.png' });

  await A.page.click('[data-a=rematch]');
  await B.page.click('[data-a=rematch]');
  const re = await until(A, (s) => s.phase === 'fight');
  check('rematch restarts with full health', re.fighters[1].hp === 1120);
  const r0 = (await state(B)).fighters[0];
  await hold(A, 'KeyA', 600);
  await sleep(700);
  const r1 = (await state(B)).fighters[0];
  check('controls work after a rematch', Math.hypot(r1.x - r0.x, r1.z - r0.z) > 0.8);

  await B.page.click('.pause-btn');
  await B.page.click('[data-a=quit]');
  const left = await until(A, (s) => s.lobby.winner === 0 && !s.lobby.players[1].present);
  check('leaving forfeits the match', !!left);
  await A.page.waitForSelector('.big-result', { timeout: 10000 });
  await A.page.click('[data-a=quit]');

  // Public matchmaking pairs two strangers.
  for (const p of [A, B]) {
    await p.page.goto(url);
    await p.page.click('[data-a=online]');
    await p.page.click('[data-a=quick]');
    await until(p, (s) => !!s.lobby);
  }
  const qa = await until(A, (s) => s.lobby.players[1].present);
  const qb = await state(B);
  check('quick match pairs both players', qa.lobby.code === qb.lobby.code && !qa.lobby.isPrivate);
  await A.page.click('[data-a=leave]');
  await B.page.waitForFunction(() => !window.__fg.online.room && /closed|lost/i.test(document.querySelector('#toast').textContent), null, { timeout: 15000 });
  check('guest is told when the host leaves', true);

  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await A.browser.close();
  await B.browser.close();
} catch (e) {
  check('test run completed', false, e.message.split('\n')[0]);
  if (errors.length) console.log(errors.slice(0, 5));
} finally {
  void broker;
  for (const p of procs) { try { process.kill(-p.pid); } catch {} }
  console.log(`${results.filter(Boolean).length}/${results.length} checks passed`);
  process.exit(results.every(Boolean) ? 0 : 1);
}
