import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

// Sonda visual/telemetria da FASE 3: ACES, céu procedural, IBL, neblina, sombras.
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
// pega também warnings (ex.: constantes removidas do Three)
const warnings = [];
page.on('console', (m) => {
  if (m.type() === 'warning') warnings.push(m.text());
});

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
const pitch = (v) => page.evaluate((v) => (window.__UMBRAL__.settings.camera.pitch = v), v);

const boot = await dbg();
await page.evaluate(() => window.__UMBRAL__.start());
await page.waitForTimeout(700);
await shot('p3-01-spawn');

await warp(0, 9, Math.PI);
await shot('p3-02-street');

// Olhando para cima: céu da cidade
await pitch(-0.3);
await warp(0, 6, Math.PI);
await shot('p3-03-sky-city');

// Céu da arena
await warp(120, -95, Math.PI);
await shot('p3-04-sky-arena');
await pitch(0.2);

await warp(120, -92, Math.PI);
await shot('p3-05-arena');
await warp(120, -104.5, 0.2);
await shot('p3-06-obelisk');

// Neblina densa (comparação) e exposição
await warp(0, 9, Math.PI);
await page.evaluate(() => {
  const TG = window.__UMBRAL__;
  TG.settings.atmosphere.fogDensity = 0.024;
  TG.settings.render.exposure = 1.5;
});
await page.waitForTimeout(350);
const tuned = await dbg();
await shot('p3-07-fog-exposure');
await page.evaluate(() => {
  const TG = window.__UMBRAL__;
  TG.settings.atmosphere.fogDensity = 0.011;
  TG.settings.render.exposure = 1.22;
});
await page.waitForTimeout(250);

// Painel aberto
await page.evaluate(() => window.__UMBRAL__.toggleGui());
await page.waitForTimeout(350);
await shot('p3-08-gui');
const after = await dbg();

console.log(
  JSON.stringify(
    {
      readyMs,
      errors,
      warnings,
      boot: { render: boot.render, atmosphere: boot.atmosphere },
      tuned: { render: tuned.render, atmosphere: tuned.atmosphere },
      final: { render: after.render, atmosphere: after.atmosphere, guiOpen: after.guiOpen },
      fps: +(await dbg()).fps.toFixed(1),
    },
    null,
    2,
  ),
);
await browser.close();
