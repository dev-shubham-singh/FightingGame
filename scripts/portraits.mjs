/** Renders fighter portraits (committed, so phones never render them) and a review lineup. */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const server = spawn('npx', ['vite', '--port', '5199', '--strictPort'], { cwd: 'client', stdio: 'ignore', detached: true });
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 1800, height: 500 } });
  page.on('pageerror', (e) => console.error(e.message));
  for (let i = 0; i < 60; i++) {
    try { await page.goto('http://localhost:5199/dev/lineup.html'); break; } catch { await new Promise((r) => setTimeout(r, 500)); }
  }
  await page.waitForFunction(() => window.ready, null, { timeout: 90000 });
  mkdirSync('test-output', { recursive: true });
  mkdirSync('client/public/portraits', { recursive: true });
  for (const [name, yaw] of [['front', 0], ['side', 1.1], ['back', 3.14]]) {
    await page.evaluate((y) => window.lineup(y), yaw);
    await page.screenshot({ path: `test-output/lineup-${name}.png` });
  }
  for (const id of ['raizen', 'kairu', 'marin', 'torvak', 'zephra', 'isfrin', 'akane', 'vesper']) {
    const url = await page.evaluate((i) => window.portrait(i), id);
    writeFileSync(`client/public/portraits/${id}.png`, Buffer.from(url.split(',')[1], 'base64'));
  }
} finally {
  await browser.close();
  process.kill(-server.pid);
}
