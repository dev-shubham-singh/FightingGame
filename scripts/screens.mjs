/** Screenshots of every screen at a phone-landscape size, for review. Run after a build. */
import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';

const web = spawn('npx', ['vite', 'preview', 'client', '--port', '4187', '--strictPort'], { stdio: 'ignore', detached: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
try {
  await sleep(2500);
  const ctx = await browser.newContext({ viewport: { width: 852, height: 393 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1.5 });
  await ctx.addInitScript(() => { localStorage.setItem('fg.quality', 'medium'); localStorage.setItem('fg.fullscreen', 'off'); localStorage.setItem('fg.char', 'akane'); });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('http://localhost:4187/?debug');
  const shot = async (n) => { await page.screenshot({ path: `test-output/s-${n}.png` }); };
  await sleep(6000); await shot('menu');
  await page.tap('[data-a=select]'); await sleep(4000); await shot('select');
  await page.tap('[data-a=back]');
  await page.tap('[data-a=controls]'); await sleep(1200); await shot('controls');
  await page.tap('[data-a=back]');
  await page.tap('[data-a=cpu]'); await sleep(2500); await shot('setup');
  await page.tap('[data-a=start]'); await sleep(700); await shot('intro');
  await page.waitForFunction(() => window.__fg.local()?.phase === 'fight', null, { timeout: 90000 });
  await sleep(1500);
  const near = () => page.evaluate(() => { const [a, b] = window.__fg.local().world.fighters; a.x = -1; b.x = 1.1; a.z = b.z = 0; a.energy = 100; a.cd = [0, 0, 0, 0]; b.hp = 500; });
  await near(); await sleep(600); await shot('fight');
  await near(); await page.tap('[data-bit="1"]'); await sleep(250); await shot('hit');
  await sleep(2500); await near(); await page.evaluate(() => Object.assign(window.__fg.local().world.fighters[0], { act: 'idle', stun: 0, stop: 0 })); await page.tap('[data-bit="512"]'); await sleep(250); await shot('ult');
  await page.evaluate(() => { const m = window.__fg.local(); m.score = [1, 0]; m.world.fighters[1].hp = 1; });
  await sleep(2500); await near(); await page.evaluate(() => (window.__fg.local().world.fighters[1].hp = 1));
  await page.tap('[data-bit="1"]');
  await page.waitForSelector('.big-result', { timeout: 120000 }); await sleep(3000); await shot('victory');
  console.log('stats', JSON.stringify(await page.evaluate(() => window.__fg.scene.stats())));
} finally {
  console.log('errors:', errors.slice(0, 5));
  await browser.close();
  process.kill(-web.pid);
}
