/**
 * Sustained-play test: a long training fight with random inputs, abilities and ultimates, with a background and
 * foreground switch each minute. Headless software rendering, so frame rate is NOT representative of a phone;
 * what it does show is memory growth, GPU object counts, draw calls, particle load and errors.
 * Usage: npm run build && node scripts/perf.mjs [minutes]
 */
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const minutes = Number(process.argv[2] ?? 2);
const web = spawn('npx', ['vite', 'preview', 'client', '--port', '4189', '--strictPort'], { stdio: 'ignore', detached: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-precise-memory-info'] });
const errors = [];
const rows = [];
mkdirSync('test-output', { recursive: true });
try {
  await sleep(2500);
  const page = await browser.newPage({ viewport: { width: 640, height: 300 } });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => localStorage.setItem('fg.quality', 'medium'));
  await page.goto('http://localhost:4189/?debug');
  const cdp = await page.context().newCDPSession(page);
  await page.click('[data-a=training]');
  await page.click('[data-a=start]');
  await page.evaluate(() => {
    window.__fg.local().dummy = 'fight';
    const keys = ['KeyJ', 'KeyJ', 'KeyJ', 'KeyK', 'KeyL', 'Space', 'ShiftLeft', 'KeyF', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Digit1', 'Digit2', 'Digit3', 'KeyR'];
    setInterval(() => {
      const code = keys[Math.floor(Math.random() * keys.length)];
      dispatchEvent(new KeyboardEvent('keydown', { code }));
      setTimeout(() => dispatchEvent(new KeyboardEvent('keyup', { code })), 180);
      const m = window.__fg.local();
      if (m && code === 'KeyR') Object.assign(m.world.fighters[0], { energy: 100, cd: [0, 0, 0, 0] });
    }, 220);
    window.__frames = 0;
    const count = () => { window.__frames++; requestAnimationFrame(count); };
    count();
  });
  const end = Date.now() + minutes * 60000;
  let prev = 0, at = Date.now();
  while (Date.now() < end) {
    await sleep(Math.min(60000, end - Date.now()));
    const s = await page.evaluate(() => ({ ...window.__fg.scene.stats(), frames: window.__frames }));
    await cdp.send('HeapProfiler.collectGarbage');
    const heap = (await cdp.send('Runtime.getHeapUsage')).usedSize / 1048576;
    const row = { minute: rows.length + 1, heapMB: +heap.toFixed(1), geometries: s.geometries, textures: s.textures, draws: s.calls, triangles: s.triangles, particles: s.particles, preset: s.preset, softwareFps: Math.round(((s.frames - prev) * 1000) / (Date.now() - at)) };
    prev = s.frames;
    at = Date.now();
    rows.push(row);
    console.log(JSON.stringify(row));
    // Away and back again.
    await cdp.send('Page.setWebLifecycleState', { state: 'frozen' });
    await sleep(1500);
    await cdp.send('Page.setWebLifecycleState', { state: 'active' });
  }
} finally {
  writeFileSync('test-output/perf.json', JSON.stringify({ rows, errors }, null, 1));
  console.log('page errors:', errors.length, errors.slice(0, 3));
  await browser.close();
  process.kill(-web.pid);
}
