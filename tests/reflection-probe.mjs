import { chromium } from 'playwright';

// Diagnóstico: o render target do reflexo planar tem conteúdo? As poças estão visíveis?
const browser = await chromium.launch({
  headless: true,
  args: ['--use-angle=vulkan', '--ignore-gpu-blocklist', '--enable-features=Vulkan'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(e.message));
await page.goto('http://localhost:5179/', { waitUntil: 'load' });
await page.waitForFunction(() => window.__UMBRAL_READY__ === true, { timeout: 30000 });
await page.waitForTimeout(900);
await page.evaluate(() => window.__UMBRAL__.start());
await page.evaluate(() => { window.__UMBRAL__.settings.camera.pitch = 0.28; window.__UMBRAL__.warp(-2.4, 15.64, Math.PI); });
await page.waitForTimeout(1200);

const info = await page.evaluate(() => {
  const TG = window.__UMBRAL__;
  const w = TG.weather;
  const rt = w.reflection.target;
  const out = { stats: w.stats(), rtType: rt.texture.type, rtSize: [rt.width, rt.height], sample: null, glErr: null };
  try {
    const buf = new Uint16Array(4);
    const gl = TG.renderer.getContext();
    // lê alguns pontos do RT
    const pts = [[rt.width >> 1, rt.height >> 1], [rt.width >> 2, rt.height >> 2], [(rt.width * 3) >> 2, rt.height >> 1]];
    out.sample = pts.map(([x, y]) => {
      TG.renderer.readRenderTargetPixels(rt, x, y, 1, 1, buf);
      return Array.from(buf);
    });
    out.glErr = gl.getError();
  } catch (e) {
    out.sample = String(e);
  }
  const mats = [];
  let puddles = 0;
  TG.world.group.parent?.traverse((o) => {
    if (o.name === 'puddle') puddles++;
    if (o.name === 'puddle') mats.push({ layers: o.layers.mask, visible: o.visible, y: o.position.y });
  });
  out.puddleMeshes = puddles;
  const near = [];
  TG.world.group.parent?.traverse((o) => { if (o.name === 'puddle' && Math.abs(o.position.x + 2.4) < 2 && Math.abs(o.position.z - 12.6) < 2) near.push({x:+o.position.x.toFixed(2), z:+o.position.z.toFixed(2), y:o.position.y, sx:+o.scale.x.toFixed(2), sz:+o.scale.z.toFixed(2), visible:o.visible, layers:o.layers.mask, parentVisible: o.parent?.visible, renderOrder:o.renderOrder}); });
  out.near = near;
  // modo debug: mostra o reflexo cru dentro das poças
  w.puddleMat.uniforms.uDebug.value = 1;
  TG.settings.fx.puddles = 1;
  out.puddleMatUniforms = Object.keys(w.puddleMat.uniforms).map((k) => [k, typeof w.puddleMat.uniforms[k].value === 'number' ? w.puddleMat.uniforms[k].value : 'obj']);
  return out;
});
await page.waitForTimeout(800);
await page.screenshot({ path: 'tests/shots/dbg-puddle-reflection.png' });
await page.evaluate(() => window.__UMBRAL__.weather.puddleMat.uniforms.uDebug.value = 0);
console.log(JSON.stringify({ info, errors }, null, 2));
await browser.close();
