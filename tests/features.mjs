/** VS CPU, controller, full screen and offline play. Run after `npm run build`. */
import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';

const WEB = 4183;
const web = spawn('npx', ['vite', 'preview', 'client', '--port', String(WEB), '--strictPort'], { stdio: 'ignore', detached: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`); };
const url = `http://127.0.0.1:${WEB}/?debug`;
const errors = [];
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

async function open(options, pad) {
  const ctx = await browser.newContext(options);
  await ctx.addInitScript((withPad) => {
    localStorage.setItem('fg.quality', 'low');
    if (!withPad) return;
    // A stand-in Xbox controller driven by the test.
    const state = { buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), axes: [0, 0, 0, 0], connected: true, mapping: 'standard' };
    window.__pad = state;
    navigator.getGamepads = () => [state];
  }, !!pad);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  return { ctx, page };
}
const local = (page) => page.evaluate(() => {
  const m = window.__fg.local();
  return m && { kind: m.kind, level: m.level, phase: m.phase, winner: m.winner, timer: m.timer, me: m.world.fighters[0], cpu: m.world.fighters[1] };
});

try {
  await sleep(2500);

  // VS CPU on desktop, keyboard only.
  {
    const { ctx, page } = await open({ viewport: { width: 960, height: 540 } });
    await page.click('[data-a=cpu]');
    await page.click('[data-a=level][data-v=hard]');
    await page.click('[data-a=foe][data-v=raizen]');
    await page.click('[data-a=start]');
    check('CPU match opens with a countdown', (await local(page)).phase === 'countdown');
    await page.waitForFunction(() => window.__fg.local()?.phase === 'fight', null, { timeout: 30000 });
    const s0 = await local(page);
    await page.screenshot({ path: 'test-output/cpu.png' });
    await page.keyboard.press('Escape');
    const p0 = await local(page);
    await sleep(800);
    check('pause freezes the CPU match', (await local(page)).timer === p0.timer);
    await page.click('[data-a=resume]');
    await page.waitForSelector('.big-result', { timeout: 200000 });
    const end = await local(page);
    check('hard CPU moves, attacks and beats an idle player', end.winner === 1 && end.me.hp === 0 && s0.kind === 'cpu', end.level);
    await page.click('[data-a=rematch]');
    const re = await local(page);
    check('CPU rematch restarts', re.phase === 'countdown' && re.me.hp > 0);
    await ctx.close();
  }

  // Controller: menus and gameplay without touching mouse or keyboard.
  {
    const { ctx, page } = await open({ viewport: { width: 960, height: 540 } }, true);
    const press = async (i, ms = 250) => {
      await page.evaluate((b) => (window.__pad.buttons[b] = { pressed: true, value: 1 }), i);
      await sleep(ms);
      await page.evaluate((b) => (window.__pad.buttons[b] = { pressed: false, value: 0 }), i);
      await sleep(250);
    };
    const axis = (a, v) => page.evaluate(([i, x]) => (window.__pad.axes[i] = x), [a, v]);
    await sleep(1000);
    await press(0); // focus the highlighted button
    await press(0); // select VS CPU
    await page.waitForSelector('[data-a=start]');
    for (let i = 0; i < 20 && (await page.evaluate(() => document.activeElement?.dataset?.a)) !== 'start'; i++) await press(13, 120);
    await press(0);
    await page.waitForFunction(() => window.__fg.local()?.phase === 'fight', null, { timeout: 30000 });
    check('controller navigates menus and starts a fight', true);
    // Hold the CPU still so it cannot interrupt the input checks.
    await page.evaluate(() => Object.assign(window.__fg.local().world.fighters[1], { act: 'hit', stun: 100000 }));
    await sleep(1200);
    const x0 = (await local(page)).me;
    await axis(1, -1);
    await sleep(700);
    await axis(1, 0);
    const x1 = (await local(page)).me;
    check('left stick moves the fighter', Math.hypot(x1.x - x0.x, x1.z - x0.z) > 0.8);
    let jumped = 0;
    await page.evaluate(() => (window.__pad.buttons[0] = { pressed: true, value: 1 }));
    for (let i = 0; i < 8; i++) { await sleep(100); jumped = Math.max(jumped, (await local(page)).me.y); }
    await page.evaluate(() => (window.__pad.buttons[0] = { pressed: false, value: 0 }));
    check('A button jumps', jumped > 0.3, `${jumped.toFixed(2)} m`);
    await sleep(1500);
    await page.evaluate(() => (window.__pad.buttons[6] = { pressed: true, value: 1 }));
    await sleep(100);
    let cooled = 0;
    await page.evaluate(() => (window.__fg.local().world.fighters[0].energy = 100));
    await page.evaluate(() => (window.__pad.buttons[2] = { pressed: true, value: 1 }));
    for (let i = 0; i < 10 && !cooled; i++) { await sleep(100); cooled = (await local(page)).me.cd[0]; }
    await page.evaluate(() => { for (const b of [2, 6]) window.__pad.buttons[b] = { pressed: false, value: 0 }; });
    check('LT + X fires the first ability', cooled > 0);
    await press(9);
    check('Menu button pauses', (await page.locator('[data-a=resume]').count()) === 1);
    await press(9);
    check('Menu button resumes', (await page.locator('[data-a=resume]').count()) === 0);
    await ctx.close();
  }

  // Android-sized touch screen: full screen, then play with no network.
  {
    const { ctx, page } = await open({ viewport: { width: 800, height: 360 }, isMobile: true, hasTouch: true });
    check('full screen button shown on the menu', (await page.locator('[data-a=full]').count()) === 1);
    await page.tap('[data-a=training]');
    await page.tap('[data-a=start]');
    await sleep(800);
    check('starting a match enters full screen', await page.evaluate(() => !!document.fullscreenElement));
    await page.evaluate(() => navigator.serviceWorker.ready);
    await sleep(1500);
    await ctx.setOffline(true);
    await page.reload();
    await page.tap('[data-a=cpu]');
    await page.tap('[data-a=start]');
    await page.waitForFunction(() => window.__fg.local()?.phase === 'fight', null, { timeout: 30000 });
    await sleep(1000);
    await page.screenshot({ path: 'test-output/offline-phone.png' });
    check('game reloads and plays VS CPU offline', await page.evaluate(() => !navigator.onLine));
    await ctx.close();
  }

  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) {
  check('test run completed', false, e.message.split('\n')[0]);
  if (errors.length) console.log(errors.slice(0, 5));
} finally {
  await browser.close();
  try { process.kill(-web.pid); } catch {}
  console.log(`${results.filter(Boolean).length}/${results.length} checks passed`);
  process.exit(results.every(Boolean) ? 0 : 1);
}
