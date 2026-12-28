import { chromium } from 'playwright';

const browser = await chromium.launch({
  headless: true,
  args: ['--use-angle=vulkan', '--ignore-gpu-blocklist', '--enable-features=Vulkan'],
});
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  userAgent:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
});
const page = await context.newPage();
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(e.message));
await page.goto('http://localhost:5179/', { waitUntil: 'load' });
await page.waitForFunction(() => window.__UMBRAL_READY__ === true, { timeout: 30000 });
await page.waitForTimeout(700);
const dbg = () => page.evaluate(() => {
  const d = window.__UMBRAL__.dbg();
  return { fps: +d.fps.toFixed(1), frameMs: +d.frameMs?.toFixed?.(1) ?? null, calls: d.render.calls, zone: d.zone, pr: window.__UMBRAL__.settings.render.pixelRatio, shadow: window.__UMBRAL__.settings.render.shadowMapSize, size: [innerWidth, innerHeight, devicePixelRatio] };
});
const out = {};
await page.tap('#btn-start');
await page.waitForTimeout(1600);
out.spawn1500 = await dbg();
await page.waitForTimeout(1500);
out.spawn3000 = await dbg();
await page.evaluate(() => window.__UMBRAL__.warp(120, -92.5, Math.PI));
await page.waitForTimeout(300);
out.arenaArrive = await dbg();
await page.waitForTimeout(1500);
out.arenaSettled = await dbg();
await page.waitForTimeout(1500);
out.arenaSettled2 = await dbg();
await page.evaluate(() => window.__UMBRAL__.warp(0, 9, Math.PI));
await page.waitForTimeout(300);
out.cityArrive = await dbg();
await page.waitForTimeout(1500);
out.citySettled = await dbg();
// mede frame time médio por 2s com requestAnimationFrame
const raf = await page.evaluate(() => new Promise((res) => {
  let n = 0; const t0 = performance.now();
  const tick = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(tick); else res({ frames: n, ms: performance.now() - t0, fps: n / ((performance.now() - t0) / 1000) }); };
  requestAnimationFrame(tick);
}));
out.rafCity = raf;
out.errors = errors;
console.log(JSON.stringify(out, null, 2));
await browser.close();
