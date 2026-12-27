import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.resolve('tests/shots');
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });

const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push('console: ' + m.text());
});
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));

await page.addInitScript(() => {
  window.__errs = [];
  window.addEventListener('error', (e) => window.__errs.push('error: ' + e.message + ' @ ' + e.filename + ':' + e.lineno));
  window.addEventListener('unhandledrejection', (e) => window.__errs.push('rejection: ' + String(e.reason)));
});

await page.goto('http://localhost:5179/', { waitUntil: 'load' });
await page.waitForFunction(() => window.__UMBRAL_READY__ === true, { timeout: 30000 });
await page.waitForTimeout(1500);

const gpu = await page.evaluate(() => {
  const c = document.createElement('canvas');
  const gl = c.getContext('webgl2') || c.getContext('webgl');
  if (!gl) return 'no-webgl';
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return ext ? `${gl.getParameter(ext.UNMASKED_VENDOR_WEBGL)} | ${gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)}` : 'webgl-no-info';
});

const dbg = await page.evaluate(() => window.__UMBRAL__.dbg());
await page.screenshot({ path: path.join(OUT, '01-title.png') });

console.log(JSON.stringify({ gpu, errors, initErrors: await page.evaluate(() => window.__errs), dbg }, null, 2));
await browser.close();
