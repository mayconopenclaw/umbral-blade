import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

// Sonda visual/telemetria da FASE 5: EffectComposer (N8AO, bloom HDR, motion blur,
// OutputPass ACES/sRGB, grading/vinheta/grão, SMAA/FXAA).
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
await shot('p5-01-spawn');

await warp(0, 9, Math.PI);
const fpsStreet = await fpsRaf();
await shot('p5-02-street');

// Sem pós-processamento (comparação A/B)
await page.evaluate(() => (window.__UMBRAL__.settings.post.enabled = false));
await page.waitForTimeout(400);
const postOff = await dbg();
await shot('p5-03-street-post-off');
await page.evaluate(() => (window.__UMBRAL__.settings.post.enabled = true));
await page.waitForTimeout(300);

// SSAO desligado (avalia o ganho do AO)
await page.evaluate(() => (window.__UMBRAL__.settings.post.ao = 0));
await page.waitForTimeout(350);
await shot('p5-04-street-noao');
await page.evaluate(() => (window.__UMBRAL__.settings.post.ao = 5.0));
await page.waitForTimeout(250);

// Sprint para ver o motion blur em ação
await page.keyboard.down('ShiftLeft');
await page.keyboard.down('KeyW');
await page.waitForTimeout(1300);
const motionDuring = (await dbg()).post.motion;
await shot('p5-05-sprint-motion');
await page.keyboard.up('KeyW');
await page.keyboard.up('ShiftLeft');
await page.waitForTimeout(500);

// Arena
await warp(120, -92, Math.PI);
const fpsArena = await fpsRaf();
await shot('p5-06-arena');

// Painel
await page.evaluate(() => window.__UMBRAL__.toggleGui());
await page.waitForTimeout(350);
await shot('p5-07-gui');

// Ajuste ao vivo dos passes
await page.evaluate(() => {
  const p = window.__UMBRAL__.settings.post;
  p.bloom = 0.9;
  p.bloomThreshold = 0.7;
  p.ao = 1;
  p.saturation = 0.8;
  p.temperature = 0.6;
  p.sharpen = 0.9;
  p.aa = 'fxaa';
});
await page.waitForTimeout(400);
const tuned = (await dbg()).post;
await page.evaluate(() => {
  const p = window.__UMBRAL__.settings.post;
  p.bloom = 0.24;
  p.bloomThreshold = 1.25;
  p.ao = 5.0;
  p.saturation = 1.05;
  p.temperature = 0;
  p.sharpen = 0.35;
  p.aa = 'smaa';
});
await page.waitForTimeout(300);

const out = {
  readyMs,
  errors,
  warnings,
  post: boot.post,
  render: (await dbg()).render,
  postOff: { enabled: postOff.post.enabled, calls: postOff.render.calls },
  motionDuring,
  tuned,
  fpsStreet,
  fpsArena,
  fps: +(await dbg()).fps.toFixed(1),
};
console.log(JSON.stringify(out, null, 2));
await browser.close();
