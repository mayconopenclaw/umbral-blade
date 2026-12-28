import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.resolve('tests/shots');
fs.mkdirSync(OUT, { recursive: true });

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

await page.addInitScript(() => {
  window.__errs = [];
  window.addEventListener('error', (e) => window.__errs.push('error: ' + e.message + ' @ ' + e.filename + ':' + e.lineno));
  window.addEventListener('unhandledrejection', (e) => window.__errs.push('rejection: ' + String(e.reason)));
});

const dbg = () => page.evaluate(() => window.__UMBRAL__.dbg());
const shot = (name) => page.screenshot({ path: path.join(OUT, `${name}.png`) });
const warp = (x, z, yaw) => page.evaluate(([x, z, yaw]) => window.__UMBRAL__.warp(x, z, yaw), [x, z, yaw]);
const log = {};
const clickLeft = async () => {
  await page.mouse.down({ button: 'left' });
  await page.mouse.up({ button: 'left' });
};

const slim = (d) => ({
  zone: d.zone,
  time: +d.time.toFixed(2),
  fps: +d.fps.toFixed(1),
  locked: d.locked,
  guiOpen: d.guiOpen,
  player: {
    x: +d.player.x.toFixed(2),
    y: +d.player.y.toFixed(2),
    z: +d.player.z.toFixed(2),
    state: d.player.state,
    hp: +d.player.hp.toFixed(1),
    spirit: +d.player.spirit.toFixed(1),
    stamina: +d.player.stamina.toFixed(1),
    speed: +d.player.speed.toFixed(2),
    attackId: d.player.attackId,
    comboIndex: d.player.comboIndex,
    invuln: d.player.invulnerable,
    dead: d.player.dead,
  },
  camera: { yaw: +d.camera.yaw.toFixed(2), fov: +d.camera.fov.toFixed(1), dist: +d.camera.dist.toFixed(2) },
  alive: d.aliveEnemies,
  inCombat: d.inCombat,
  portalPrompt: d.portalPrompt,
  enemies: d.enemies.map((e) => ({ id: e.id, st: e.state, hp: +e.hp.toFixed(1), alive: e.alive, x: +e.x.toFixed(2), z: +e.z.toFixed(2) })),
  render: d.render,
});
const S = (d) => slim(d);

try {
  await page.goto('http://localhost:5179/', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__UMBRAL_READY__ === true, { timeout: 30000 });
  await page.waitForTimeout(1000);
  log.before = await dbg();
  log.pbr = {
    sets: log.before.materials.sets,
    textures: log.before.materials.textures,
    generationMs: log.before.materials.generationMs,
    materials: log.before.materials.materials,
    physical: log.before.materials.physical,
    withNormalMap: log.before.materials.withNormalMap,
    renderTextures: log.before.render.textures,
  };
  log.phase4 = await dbg().then((d) => d.fx);
  log.phase5 = (await dbg()).post;
  log.phase3 = await page.evaluate(() => {
    const TG = window.__UMBRAL__;
    const scene = TG.lighting.hemi.parent;
    return {
      toneMapping: TG.renderer.toneMapping,
      exposure: TG.renderer.toneMappingExposure,
      outputColorSpace: TG.renderer.outputColorSpace,
      shadowMapType: TG.renderer.shadowMap.type,
      fog: scene.fog ? { isFogExp2: scene.fog.isFogExp2, density: +scene.fog.density.toFixed(4), color: scene.fog.color.getHexString() } : null,
      environment: !!scene.environment,
      envIntensity: scene.environmentIntensity,
      envMs: TG.dbg().atmosphere.envMs,
      sunShadow: {
        map: TG.lighting.sun.shadow.mapSize.x,
        bias: TG.lighting.sun.shadow.bias,
        normalBias: TG.lighting.sun.shadow.normalBias,
        radius: TG.lighting.sun.shadow.radius,
      },
      skyMesh: !!TG.lighting.sky.mesh.parent,
    };
  });
  await shot('01-title');

  // ── Início ────────────────────────────────────────────
  await page.click('#btn-start');
  await page.waitForTimeout(900);
  log.started = await dbg();
  log.overlayHidden = await page.evaluate(() => document.querySelector('#overlay').classList.contains('hidden'));
  await shot('02-idle');

  // ── Caminhada (W) ─────────────────────────────────────
  const beforeWalk = await dbg();
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(1400);
  log.walking = await dbg();
  await shot('03-walk');
  await page.keyboard.up('KeyW');
  await page.waitForTimeout(450);
  const afterWalk = await dbg();
  log.walkResult = {
    dz: +(log.walking.player.z - beforeWalk.player.z).toFixed(2),
    speed: +log.walking.player.speed.toFixed(2),
    stateWhile: log.walking.player.state,
    stateAfter: afterWalk.player.state,
    fps: +log.walking.fps.toFixed(1),
  };

  // ── Colisão com prédio (anda para +X) ─────────────────
  await warp(7.2, 20.5, Math.PI / 2);
  await page.waitForTimeout(250);
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(1300);
  log.collision = await dbg();
  await page.keyboard.up('KeyW');
  await page.waitForTimeout(150);

  // ── Combate: soft-lock + corte no inimigo 4 ───────────
  const pre = await dbg();
  const target = pre.enemies.find((e) => e.id === 4);
  await warp(target.x, target.z + 2.7, Math.PI);
  await page.waitForTimeout(60);
  const preAtk = await dbg();
  await clickLeft();
  await page.waitForTimeout(185);
  await shot('04-attack');
  await page.waitForTimeout(230);
  log.attack1 = await dbg();
  // continua o combo
  await clickLeft();
  await page.waitForTimeout(250);
  await clickLeft();
  await page.waitForTimeout(185);
  await shot('04b-combo');
  await page.waitForTimeout(520);
  log.attack2 = await dbg();
  log.combatResult = {
    targetId: 4,
    hpBefore: preAtk.enemies.find((e) => e.id === 4).hp,
    hpAfter: log.attack2.enemies.find((e) => e.id === 4).hp,
    yawBefore: +preAtk.player.yaw.toFixed(2),
    targetRelZ: +(preAtk.enemies.find((e) => e.id === 4).z - preAtk.player.z).toFixed(2),
  };

  // esquiva para longe e descansa
  await page.keyboard.down('KeyS');
  await page.waitForTimeout(350);
  await page.keyboard.press('Space');
  await page.waitForTimeout(90);
  log.dodgeMid = await dbg();
  await shot('05-dodge');
  await page.keyboard.up('KeyS');
  await page.waitForTimeout(700);

  // ── Talho pesado (RMB) no inimigo 5 ───────────────────
  const preHeavy = await dbg();
  const t5 = preHeavy.enemies.find((e) => e.id === 5);
  await warp(t5.x, t5.z + 2.6, Math.PI);
  await page.waitForTimeout(70);
  await page.mouse.down({ button: 'right' });
  await page.mouse.up({ button: 'right' });
  await page.waitForTimeout(430);
  await shot('05b-heavy');
  await page.waitForTimeout(600);
  log.heavy = await dbg();
  log.heavyResult = {
    targetId: 5,
    hpBefore: preHeavy.enemies.find((e) => e.id === 5).hp,
    hpAfter: log.heavy.enemies.find((e) => e.id === 5).hp,
  };

  // ── Habilidade espiritual (Q) na Sentinela (id 3) ─────
  const s0 = await dbg();
  const t3 = s0.enemies.find((e) => e.id === 3);
  await warp(t3.x, t3.z + 2.3, Math.PI);
  await page.waitForTimeout(200);
  const preSkill = await dbg();
  await page.keyboard.press('KeyQ');
  await page.waitForTimeout(340);
  await shot('06-skill');
  await page.waitForTimeout(600);
  log.skill = await dbg();
  log.skillResult = {
    targetId: 3,
    hpBefore: preSkill.enemies.find((e) => e.id === 3).hp,
    hpAfter: log.skill.enemies.find((e) => e.id === 3).hp,
    spiritBefore: +preSkill.player.spirit.toFixed(1),
    spiritAfter: +log.skill.player.spirit.toFixed(1),
  };

  // ── Portal ────────────────────────────────────────────
  await warp(0, -43.4, Math.PI);
  await page.waitForTimeout(500);
  log.portalPrompt = (await dbg()).portalPrompt;
  await shot('07-portal');
  await page.keyboard.press('KeyE');
  await page.waitForTimeout(1150);
  log.afterPortal = await dbg();
  await shot('08-arena');

  // ── GUI ───────────────────────────────────────────────
  await page.keyboard.press('KeyH');
  await page.waitForTimeout(350);
  log.gui = await dbg();
  await shot('09-gui');
  // Ajuste ao vivo dos materiais PBR (normal, rugosidade, clearcoat, repeat).
  await page.evaluate(() => {
    const TG = window.__UMBRAL__;
    TG.settings.materials.normalStrength = 2;
    TG.settings.materials.textureScale = 0.5;
    TG.settings.materials.wetClearcoat = 0.2;
    TG.settings.materials.roughnessScale = 1.2;
  });
  await page.waitForTimeout(300);
  log.pbrTuned = await page.evaluate(() => window.__UMBRAL__.materials.probe());
  await shot('09b-tuning');
  await page.evaluate(() => {
    const TG = window.__UMBRAL__;
    TG.settings.materials.normalStrength = 1;
    TG.settings.materials.textureScale = 1;
    TG.settings.materials.wetClearcoat = 1;
    TG.settings.materials.roughnessScale = 1;
  });
  await page.waitForTimeout(250);
  log.pbrReset = await page.evaluate(() => window.__UMBRAL__.materials.probe());

  // Ajuste ao vivo da Fase 5 (pós-processamento)
  await page.evaluate(() => {
    const p = window.__UMBRAL__.settings.post;
    p.bloom = 0.8;
    p.bloomThreshold = 0.7;
    p.ao = 1.5;
    p.saturation = 0.8;
    p.sharpen = 0.9;
    p.aa = 'fxaa';
    p.enabled = false;
  });
  await page.waitForTimeout(350);
  log.phase5Tuned = await page.evaluate(() => {
    const TG = window.__UMBRAL__;
    const s = TG.post.stats();
    return {
      enabled: s.enabled,
      aa: s.aa,
      bloom: s.bloom.strength,
      threshold: s.bloom.threshold,
      ao: s.ao.intensity,
      saturation: s.grade.saturation,
      sharpen: s.sharpen,
      smaa: s.passes.find((x) => x.name === 'SMAA').enabled,
      fxaa: s.passes.find((x) => x.name === 'FXAA').enabled,
    };
  });
  await page.evaluate(() => {
    const p = window.__UMBRAL__.settings.post;
    p.enabled = true;
    p.bloom = 0.24;
    p.bloomThreshold = 1.25;
    p.ao = 5.0;
    p.saturation = 1.05;
    p.sharpen = 0.35;
    p.aa = 'smaa';
  });
  await page.waitForTimeout(300);

  // Ajuste ao vivo da Fase 4 (chuva, respingos, poças, reflexo, SSS)
  await page.evaluate(() => {
    const TG = window.__UMBRAL__;
    TG.settings.fx.rain = 0.4;
    TG.settings.fx.puddles = 0.5;
    TG.settings.fx.sss = 0.3;
    TG.settings.fx.reflections = false;
  });
  await page.waitForTimeout(300);
  log.phase4Tuned = await page.evaluate(() => {
    const TG = window.__UMBRAL__;
    return {
      rainOpacity: TG.weather.rain.uniforms.uOpacity.value,
      puddleReflection: TG.weather.puddleMat.uniforms.uReflection.value,
      reflectionEnabled: TG.dbg().fx.reflection.enabled,
      sss: TG.materials['sssHandles'] ? TG.materials['sssHandles'].length : null,
    };
  });
  await page.evaluate(() => {
    const TG = window.__UMBRAL__;
    TG.settings.fx.rain = 1;
    TG.settings.fx.puddles = 1;
    TG.settings.fx.sss = 1;
    TG.settings.fx.reflections = true;
  });
  await page.waitForTimeout(250);

  // Ajuste ao vivo da Fase 3 (exposição, neblina, IBL)
  await page.evaluate(() => {
    const TG = window.__UMBRAL__;
    TG.settings.render.exposure = 1.55;
    TG.settings.atmosphere.fogDensity = 0.021;
    TG.settings.atmosphere.envIntensity = 0.5;
  });
  await page.waitForTimeout(300);
  log.phase3Tuned = await page.evaluate(() => {
    const TG = window.__UMBRAL__;
    const scene = TG.lighting.hemi.parent;
    return {
      exposure: TG.renderer.toneMappingExposure,
      fogDensity: +scene.fog.density.toFixed(4),
      envIntensity: scene.environmentIntensity,
    };
  });
  await page.evaluate(() => {
    const TG = window.__UMBRAL__;
    TG.settings.render.exposure = 1.22;
    TG.settings.atmosphere.fogDensity = 0.011;
    TG.settings.atmosphere.envIntensity = 1.1;
  });
  await page.waitForTimeout(250);
  await page.keyboard.press('KeyH');
  await page.waitForTimeout(250);
  log.guiClosed = await dbg();

  // ── Arena: aproxima e luta ────────────────────────────
  await warp(120, -92.5, Math.PI);
  await page.waitForTimeout(900);
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(750);
  await page.keyboard.up('KeyW');
  await page.waitForTimeout(300);
  log.arenaApproach = await dbg();
  await shot('10-arena-combat');
  await page.keyboard.press('KeyQ');
  await page.waitForTimeout(380);
  await shot('11-arena-skill');
  await page.waitForTimeout(500);
  log.arenaSkill = await dbg();

  // ── Volta pela porta? (teleporte de retorno) ──────────
  await warp(120, -82.6, 0);
  await page.waitForTimeout(450);
  log.returnPrompt = (await dbg()).portalPrompt;
  await page.keyboard.press('KeyE');
  await page.waitForTimeout(1150);
  log.afterReturn = await dbg();

  log.fpsSample = { fps: +(await dbg()).fps.toFixed(1) };
  log.initErrors = await page.evaluate(() => window.__errs);
  log.errors = errors;
} catch (err) {
  log.failure = String(err);
  log.errors = errors;
  try {
    await shot('99-failure');
    log.failureState = await dbg();
  } catch {}
}

const out = {};
for (const [k, v] of Object.entries(log)) {
  if (v && typeof v === 'object' && 'player' in v && 'camera' in v) out[k] = S(v);
  else out[k] = v;
}
// remove listas longas de inimigos dos estados intermediários
for (const [k, v] of Object.entries(out)) {
  if (v && typeof v === 'object' && Array.isArray(v.enemies)) {
    v.enemies = v.enemies.filter((e) => e.zone === undefined || e.zone === 'city' || e.zone === 'spirit');
  }
}
console.log(JSON.stringify(out, null, 2));
await browser.close();
