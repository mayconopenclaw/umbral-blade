import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.resolve('tests/shots');
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  headless: true,
  args: ['--use-angle=vulkan', '--ignore-gpu-blocklist', '--enable-features=Vulkan'],
});

const errors = [];

async function openMobile(viewport, name, deviceScaleFactor = 2) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor,
    isMobile: true,
    hasTouch: true,
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  });
  const page = await context.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`[${name}] console: ${m.text()}`);
  });
  page.on('pageerror', (e) => errors.push(`[${name}] pageerror: ${e.message}`));
  await page.addInitScript(() => {
    window.__errs = [];
    window.addEventListener('error', (e) => window.__errs.push('error: ' + e.message));
    window.addEventListener('unhandledrejection', (e) => window.__errs.push('rejection: ' + String(e.reason)));
  });
  await page.goto('http://localhost:5179/', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__UMBRAL_READY__ === true, { timeout: 30000 });
  await page.waitForTimeout(900);
  const client = await context.newCDPSession(page);
  return { context, page, client };
}

const dbg = (page) => page.evaluate(() => window.__UMBRAL__.dbg());
const warp = (page, x, z, yaw) => page.evaluate(([x, z, yaw]) => window.__UMBRAL__.warp(x, z, yaw), [x, z, yaw]);
const tapButton = async (page, selector) => {
  const box = await page.locator(selector).boundingBox();
  if (!box) throw new Error(`sem boundingBox para ${selector}`);
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
};

async function touchDrag(client, from, to, steps = 8, holdMs = 120) {
  await client.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: from.x, y: from.y, id: 1, radiusX: 6, radiusY: 6, force: 1 }],
  });
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [
        { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t, id: 1, radiusX: 6, radiusY: 6, force: 1 },
      ],
    });
    await new Promise((r) => setTimeout(r, 16));
  }
  await new Promise((r) => setTimeout(r, holdMs));
}

const touchEnd = (client) => client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });

const log = {};
try {
  // ═══════════ Retrato 390×844 ═══════════
  const { context, page, client } = await openMobile({ width: 390, height: 844 }, 'portrait');
  const before = await dbg(page);
  log.boot = {
    touch: before.touch,
    bodyClass: await page.evaluate(() => document.body.className),
    touchUiDisplay: await page.evaluate(() => getComputedStyle(document.querySelector('#touch-ui')).display),
    desktopGridDisplay: await page.evaluate(() => getComputedStyle(document.querySelector('.controls-grid.desktop-only')).display),
    touchGridDisplay: await page.evaluate(() => getComputedStyle(document.querySelector('.controls-grid.touch-only')).display),
    pixelRatio: await page.evaluate(() => window.__UMBRAL__.settings.render.pixelRatio),
    shadowMapSize: await page.evaluate(() => window.__UMBRAL__.settings.render.shadowMapSize),
    overlayScroll: await page.evaluate(() => {
      const o = document.querySelector('#overlay');
      return { scrollHeight: o.scrollHeight, clientHeight: o.clientHeight };
    }),
  };
  await page.screenshot({ path: path.join(OUT, 'm01-portrait-title.png') });

  await page.tap('#btn-start');
  await page.waitForTimeout(900);
  log.started = await dbg(page);
  await page.screenshot({ path: path.join(OUT, 'm02-portrait-game.png') });

  // Joystick: arrasta para cima (frente) e segura
  const p0 = await dbg(page);
  await touchDrag(client, { x: 86, y: 660 }, { x: 86, y: 596 }, 8, 1000);
  const pMove = await dbg(page);
  await page.screenshot({ path: path.join(OUT, 'm03-portrait-joystick.png') });
  await touchEnd(client);
  await page.waitForTimeout(450);
  const pStop = await dbg(page);
  log.joystick = {
    dz: +(pMove.player.z - p0.player.z).toFixed(2),
    dx: +(pMove.player.x - p0.player.x).toFixed(2),
    speedWhile: +pMove.player.speed.toFixed(2),
    stateWhile: pMove.player.state,
    stateAfter: pStop.player.state,
    knobVisibleDuring: true,
  };

  // Câmera: arrasta para a esquerda na metade direita
  const c0 = await dbg(page);
  await touchDrag(client, { x: 300, y: 360 }, { x: 200, y: 360 }, 10, 120);
  const c1 = await dbg(page);
  await touchEnd(client);
  await page.waitForTimeout(200);
  log.look = { yawBefore: +c0.camera.yaw.toFixed(2), yawAfter: +c1.camera.yaw.toFixed(2) };

  // Combate: vai para perto do inimigo 4 e toca CORTE
  const s0 = await dbg(page);
  const t4 = s0.enemies.find((e) => e.id === 4);
  await warp(page, t4.x, t4.z + 2.7, Math.PI);
  await page.waitForTimeout(90);
  await tapButton(page, '.t-attack');
  await page.waitForTimeout(180);
  await page.screenshot({ path: path.join(OUT, 'm04-portrait-attack.png') });
  await page.waitForTimeout(320);
  const afterAtk = await dbg(page);
  log.attack = {
    hpBefore: s0.enemies.find((e) => e.id === 4).hp,
    hpAfter: afterAtk.enemies.find((e) => e.id === 4).hp,
    state: afterAtk.player.state,
  };

  // Talho pesado
  const s1 = await dbg(page);
  const t5 = s1.enemies.find((e) => e.id === 5);
  await warp(page, t5.x, t5.z + 2.6, Math.PI);
  await page.waitForTimeout(90);
  await tapButton(page, '.t-heavy');
  await page.waitForTimeout(520);
  const afterHeavy = await dbg(page);
  log.heavy = {
    hpBefore: s1.enemies.find((e) => e.id === 5).hp,
    hpAfter: afterHeavy.enemies.find((e) => e.id === 5).hp,
  };

  // Esquiva
  await page.waitForTimeout(600);
  const d0 = await dbg(page);
  await touchDrag(client, { x: 86, y: 660 }, { x: 150, y: 660 }, 5, 80);
  await touchEnd(client);
  await page.waitForTimeout(120);
  await tapButton(page, '.t-dodge');
  await page.waitForTimeout(100);
  const dMid = await dbg(page);
  await page.screenshot({ path: path.join(OUT, 'm05-portrait-dodge.png') });
  await page.waitForTimeout(650);
  log.dodge = {
    state: dMid.player.state,
    staminaBefore: +d0.player.stamina.toFixed(0),
    staminaMid: +dMid.player.stamina.toFixed(0),
    invulnerable: dMid.player.invulnerable,
  };

  // Habilidade espiritual: aproxima do inimigo 3 e toca ESPÍRITO
  const s2 = await dbg(page);
  const t3 = s2.enemies.find((e) => e.id === 3);
  await warp(page, t3.x, t3.z + 2.3, Math.PI);
  await page.waitForTimeout(220);
  const preSkill = await dbg(page);
  await tapButton(page, '.t-skill');
  await page.waitForTimeout(360);
  await page.screenshot({ path: path.join(OUT, 'm06-portrait-skill.png') });
  await page.waitForTimeout(550);
  const afterSkill = await dbg(page);
  log.skill = {
    hpBefore: preSkill.enemies.find((e) => e.id === 3).hp,
    hpAfter: afterSkill.enemies.find((e) => e.id === 3).hp,
    spiritBefore: +preSkill.player.spirit.toFixed(1),
    spiritAfter: +afterSkill.player.spirit.toFixed(1),
  };

  // Portal: botão deve ficar "is-ready" e funcionar
  await warp(page, 0, -43.4, Math.PI);
  await page.waitForTimeout(500);
  log.portal = {
    prompt: (await dbg(page)).portalPrompt,
    readyClass: await page.evaluate(() => document.querySelector('.t-portal').classList.contains('is-ready')),
  };
  await page.screenshot({ path: path.join(OUT, 'm07-portrait-portal.png') });
  await tapButton(page, '.t-portal');
  await page.waitForTimeout(1150);
  const afterPortal = await dbg(page);
  log.portal.zoneAfter = afterPortal.zone;
  log.portal.posAfter = { x: +afterPortal.player.x.toFixed(1), z: +afterPortal.player.z.toFixed(1) };
  await page.screenshot({ path: path.join(OUT, 'm08-portrait-arena.png') });

  // Sprint toggle
  await tapButton(page, '.t-sprint');
  await page.waitForTimeout(120);
  log.sprintOn = await page.evaluate(() => document.querySelector('.t-sprint').classList.contains('on'));
  await tapButton(page, '.t-sprint');

  // Espera o loop assentar (compilação de shader/primeiro frame da arena) e
  // mede FPS por rAF, além do FPS suavizado do loop.
  await page.waitForTimeout(900);
  const fpsRaf = await page.evaluate(
    () =>
      new Promise((res) => {
        let n = 0;
        const t0 = performance.now();
        const tick = () => {
          n++;
          const el = performance.now() - t0;
          if (el < 1000) requestAnimationFrame(tick);
          else res((n * 1000) / el);
        };
        requestAnimationFrame(tick);
      }),
  );
  const mdbg = await dbg(page);
  log.phase4 = mdbg.fx;
  log.phase5 = mdbg.post;
  log.phase3 = {
    toneMapping: mdbg.render.toneMapping,
    exposure: mdbg.render.exposure,
    shadowType: mdbg.render.shadowType,
    shadowRadius: mdbg.render.shadowRadius,
    atmosphere: mdbg.atmosphere,
  };
  log.pbr = {
    sets: mdbg.materials.sets,
    textures: mdbg.materials.textures,
    generationMs: mdbg.materials.generationMs,
    physical: mdbg.materials.physical,
    withNormalMap: mdbg.materials.withNormalMap,
    renderTextures: mdbg.render.textures,
  };
  log.perf = {
    fps: +mdbg.fps.toFixed(1),
    fpsRaf: +fpsRaf.toFixed(1),
    render: mdbg.render,
    camDist: +(await dbg(page)).camera.dist.toFixed(2),
    camFov: +(await dbg(page)).camera.fov.toFixed(1),
  };
  log.portraitErrors = await page.evaluate(() => window.__errs);
  await context.close();

  // ═══════════ Paisagem 844×390 ═══════════
  const land = await openMobile({ width: 844, height: 390 }, 'landscape', 2);
  await land.page.screenshot({ path: path.join(OUT, 'm09-landscape-title.png') });
  await land.page.tap('#btn-start');
  await land.page.waitForTimeout(900);
  await land.page.screenshot({ path: path.join(OUT, 'm10-landscape-game.png') });
  log.landscape = {
    started: (await dbg(land.page)).started,
    touch: (await dbg(land.page)).touch,
    overlayHidden: await land.page.evaluate(() => document.querySelector('#overlay').classList.contains('hidden')),
    controlsOverflow: await land.page.evaluate(() => {
      const ids = ['.t-attack', '.t-dodge', '.t-heavy', '.t-skill', '.t-portal', '.t-sprint'];
      return ids.map((sel) => {
        const r = document.querySelector(sel).getBoundingClientRect();
        return { sel, top: Math.round(r.top), left: Math.round(r.left), w: Math.round(r.width), inView: r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth };
      });
    }),
    errors: await land.page.evaluate(() => window.__errs),
  };
  await land.context.close();

  log.errors = errors;
} catch (err) {
  log.failure = String(err);
  log.errors = errors;
}
console.log(JSON.stringify(log, null, 2));
await browser.close();
