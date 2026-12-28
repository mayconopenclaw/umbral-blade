import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

// Sonda visual da FASE 2 (usa GPU real via Vulkan/ANGLE).
const OUT = path.resolve('tests/shots');
fs.mkdirSync(OUT, { recursive: true });
const URL = process.env.UMBRAL_URL ?? 'http://localhost:5179/';

const browser = await chromium.launch({
  headless: true,
  args: ['--use-angle=vulkan', '--ignore-gpu-blocklist', '--enable-features=Vulkan'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });

const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push('console: ' + m.text());
});
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));

const t0 = Date.now();
await page.goto(URL, { waitUntil: 'load' });
await page.waitForFunction(() => window.__UMBRAL_READY__ === true, { timeout: 30000 });
const readyMs = Date.now() - t0;
await page.waitForTimeout(900);

const gpu = await page.evaluate(() => {
  const c = document.createElement('canvas');
  const gl = c.getContext('webgl2');
  const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
  return ext ? `${gl.getParameter(ext.UNMASKED_VENDOR_WEBGL)} | ${gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)}` : 'no-info';
});

const dbg0 = await page.evaluate(() => window.__UMBRAL__.dbg());
const shot = (name) => page.screenshot({ path: path.join(OUT, `${name}.png`) });

await page.evaluate(() => window.__UMBRAL__.start());
await page.waitForTimeout(700);
await shot('p2-01-spawn');

const warp = async (x, z, yaw) => {
  await page.evaluate(([x, z, yaw]) => window.__UMBRAL__.warp(x, z, yaw), [x, z, yaw]);
  await page.waitForTimeout(800);
};

await warp(0, 9, Math.PI);
await shot('p2-02-street');
await warp(6.4, 18, Math.PI / 2);
await shot('p2-03-facade');
await warp(-1.5, -24, Math.PI);
await shot('p2-04-alley');
await warp(120, -92, Math.PI);
await shot('p2-05-arena');
await warp(120, -104.5, 0.2);
await shot('p2-06-obelisk');
await warp(120, -82.4, 0);
await shot('p2-07-portal-arena');

// Ajuste ao vivo: dobra o relevo e mexe na escala das texturas.
await warp(0, 12, Math.PI);
await page.evaluate(() => {
  const TG = window.__UMBRAL__;
  TG.settings.materials.normalStrength = 2.2;
  TG.settings.materials.textureScale = 0.6;
  TG.settings.materials.wetClearcoat = 0.2;
  TG.settings.materials.roughnessScale = 1.25;
});
await page.waitForTimeout(500);
await shot('p2-08-tuning');

const tuned = await page.evaluate(() => {
  const TG = window.__UMBRAL__;
  let asphalt = null;
  TG.materials.sets.forEach((s) => {
    if (s.name === 'asphalt') asphalt = s;
  });
  const dbg = TG.dbg();
  return {
    repeat: asphalt?.map.repeat.x,
    normalMap: asphalt?.normalMap.isDataTexture,
    colorSpace: asphalt?.map.colorSpace,
    render: dbg.render,
    fps: dbg.fps,
  };
});

// GUI aberto
await page.evaluate(() => {
  const TG = window.__UMBRAL__;
  TG.settings.materials.normalStrength = 1;
  TG.settings.materials.textureScale = 1;
  TG.settings.materials.wetClearcoat = 1;
  TG.settings.materials.roughnessScale = 1;
  TG.toggleGui();
});
await page.waitForTimeout(400);
await shot('p2-09-gui');

const dbg1 = await page.evaluate(() => window.__UMBRAL__.dbg());

console.log(
  JSON.stringify(
    { gpu, readyMs, errors, materials: dbg0.materials, render0: dbg0.render, tuned, fps: dbg1.fps, render1: dbg1.render },
    null,
    2,
  ),
);
await browser.close();
