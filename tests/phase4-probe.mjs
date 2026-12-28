import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

// Sonda visual/telemetria da FASE 4: chuva, respingos, poças com reflexo planar,
// partículas espirituais, luz volumétrica, rasgos no céu e SSS.
const OUT = path.resolve('tests/shots');
fs.mkdirSync(OUT, { recursive: true });
const URL = process.env.UMBRAL_URL ?? 'http://localhost:5179/';

const browser = await chromium.launch({
  headless: true,
  args: ['--use-angle=vulkan', '--ignore-gpu-blocklist', '--enable-features=Vulkan'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const errors = [];
const warnings = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push('console: ' + m.text());
  if (m.type() === 'warning') warnings.push(m.text());
});
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));

const t0 = Date.now();
await page.goto(URL, { waitUntil: 'load' });
await page.waitForFunction(() => window.__UMBRAL_READY__ === true, { timeout: 30000 });
const readyMs = Date.now() - t0;
await page.waitForTimeout(800);

const dbg = () => page.evaluate(() => window.__UMBRAL__.dbg());
const shot = (name) => page.screenshot({ path: path.join(OUT, `${name}.png`) });
const pitch = (v) => page.evaluate((v) => (window.__UMBRAL__.settings.camera.pitch = v), v);
const warp = async (x, z, yaw, wait = 800) => {
  await page.evaluate(([x, z, yaw]) => window.__UMBRAL__.warp(x, z, yaw), [x, z, yaw]);
  await page.waitForTimeout(wait);
};
const fpsRaf = (ms = 1500) =>
  page.evaluate(
    (ms) =>
      new Promise((res) => {
        let n = 0;
        const s = performance.now();
        const tick = () => {
          n++;
          const el = performance.now() - s;
          if (el < ms) requestAnimationFrame(tick);
          else res(+(n / (el / 1000)).toFixed(1));
        };
        requestAnimationFrame(tick);
      }),
    ms,
  );

const boot = await dbg();
await page.evaluate(() => window.__UMBRAL__.start());
await page.waitForTimeout(700);
await shot('p4-01-spawn');

await warp(0, 9, Math.PI);
const fpsStreet = await fpsRaf();
await shot('p4-02-street');

// Acha a poça mais próxima e olha para ela com a câmera inclinada
const puddle = await page.evaluate(() => {
  const TG = window.__UMBRAL__;
  let best = null;
  const scene = TG.lighting.hemi.parent;
  scene.traverse((o) => {
    if (o.name !== 'puddle') return;
    if (Math.abs(o.position.x - 0) > 12) return;
    if (Math.abs(o.position.z - 12) > 30) return;
    const d = Math.hypot(o.position.x, o.position.z - 12);
    if (!best || d < best.d) best = { x: o.position.x, z: o.position.z, d, sx: o.scale.x, sz: o.scale.z };
  });
  return best;
});
await pitch(0.28);
await warp(puddle.x, puddle.z + 3.0, Math.PI);
await shot('p4-03-puddle');
// mesma vista sem reflexão planar (comparação)
await page.evaluate(() => (window.__UMBRAL__.settings.fx.reflections = false));
await page.waitForTimeout(350);
await shot('p4-04-puddle-no-reflection');
await page.evaluate(() => (window.__UMBRAL__.settings.fx.reflections = true));
await page.waitForTimeout(250);

// Arena
await pitch(0.2);
await warp(120, -92, Math.PI);
const fpsArena = await fpsRaf();
await shot('p4-05-arena');
await pitch(-0.3);
await warp(120, -95, Math.PI);
await shot('p4-06-arena-sky');
await pitch(0.2);

// Tudo desligado exceto poças (isola o reflexo)
await warp(0, 9, Math.PI);
await page.evaluate(() => {
  const f = window.__UMBRAL__.settings.fx;
  f.rain = 0;
  f.splashes = 0;
  f.motes = 0;
  f.shafts = 0;
  f.tears = 0;
});
await page.waitForTimeout(400);
await shot('p4-07-puddles-only');
await page.evaluate(() => {
  const f = window.__UMBRAL__.settings.fx;
  f.rain = 1;
  f.splashes = 1;
  f.motes = 1;
  f.shafts = 1;
  f.tears = 1;
  f.puddles = 1.25;
});
await page.waitForTimeout(300);
const tuned = await dbg();

await page.evaluate(() => window.__UMBRAL__.toggleGui());
await page.waitForTimeout(350);
await shot('p4-08-gui');

const out = {
  readyMs,
  errors,
  warnings,
  puddle,
  fx: boot.fx,
  tuned: { fx: tuned.fx, puddles: tuned.settings ? undefined : undefined },
  render: (await dbg()).render,
  fpsStreet,
  fpsArena,
  fps: +((await dbg()).fps).toFixed(1),
};
console.log(JSON.stringify(out, null, 2));
await browser.close();
