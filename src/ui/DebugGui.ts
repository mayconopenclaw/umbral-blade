import GUI from 'lil-gui';
import { settings } from '../config/settings';

export interface DebugGuiHooks {
  onToggleColliders: (on: boolean) => void;
  onResetPlayer: () => void;
  onToggle: (open: boolean) => void;
}

/**
 * Painel de ajustes ao vivo (lil-gui). Fica oculto por padrão; a tecla H
 * alterna. As pastas começam recolhidas para não poluir a tela.
 */
export class DebugGui {
  readonly gui: GUI;
  open = false;

  private readonly hooks: DebugGuiHooks;

  constructor(hooks: DebugGuiHooks) {
    this.hooks = hooks;
    const gui = new GUI({ title: 'Fase 5 — Ajustes ao vivo (H)', width: 300 });
    this.gui = gui;
    const el = gui.domElement;
    el.style.position = 'fixed';
    el.style.top = '14px';
    el.style.right = '14px';
    el.style.display = 'none';
    el.style.maxHeight = 'calc(100vh - 28px)';

    // ── Simulação ────────────────────────────────────────
    const sim = gui.addFolder('Simulação');
    sim.add(settings.simulation, 'timeScale', 0.1, 1.5, 0.01).name('Velocidade do tempo');
    sim.add(settings.simulation, 'hitStop', 0, 0.12, 0.005).name('Hitstop (s)');
    sim.close();

    // ── Jogador ──────────────────────────────────────────
    const ply = gui.addFolder('Jogador');
    ply.add(settings.player, 'moveSpeed', 2.5, 9, 0.1).name('Velocidade (m/s)');
    ply.add(settings.player, 'sprintSpeed', 4, 14, 0.1).name('Corrida (m/s)');
    ply.add(settings.player, 'accel', 4, 30, 0.5).name('Aceleração');
    ply.add(settings.player, 'dodgeSpeed', 6, 20, 0.25).name('Esquiva — impulso');
    ply.add(settings.player, 'dodgeDuration', 0.25, 0.8, 0.01).name('Esquiva — duração');
    ply.add(settings.player, 'dodgeCost', 0, 50, 1).name('Esquiva — custo');
    ply.add(settings.player, 'spiritCost', 0, 80, 1).name('Corte espiritual — custo');
    ply.add(settings.player, 'spiritRegen', 0, 12, 0.25).name('Regen. espírito');
    ply.add(settings.player, 'staminaRegen', 5, 60, 1).name('Regen. stamina');
    ply.close();

    // ── Câmera ───────────────────────────────────────────
    const cam = gui.addFolder('Câmera');
    cam.add(settings.camera, 'fov', 35, 90, 0.5).name('FOV base');
    cam.add(settings.camera, 'distance', 2.5, 8, 0.05).name('Distância');
    cam.add(settings.camera, 'shoulder', 0, 1.2, 0.02).name('Ombro (offset)');
    cam.add(settings.camera, 'height', 0.8, 2.2, 0.02).name('Altura do alvo');
    cam.add(settings.camera, 'damping', 4, 30, 0.5).name('Damping (follow)');
    cam.add(settings.camera, 'sensitivity', 0.0008, 0.005, 0.0001).name('Sensibilidade mouse');
    cam.add(settings.camera, 'sprintFov', 0, 10, 0.25).name('FOV + corrida');
    cam.add(settings.camera, 'combatFov', 0, 8, 0.25).name('FOV + combate');
    cam.add(settings.camera, 'zoomFov', 0, 14, 0.25).name('Zoom habilidade');
    cam.add(settings.camera, 'shake', 0, 2.5, 0.05).name('Tremor');
    cam.close();

    // ── Materiais PBR (Fase 2) ───────────────────────────
    const mat = gui.addFolder('Materiais PBR (procedurais)');
    mat.add(settings.materials, 'normalStrength', 0, 3, 0.05).name('Força do relevo (normal)');
    mat.add(settings.materials, 'wetClearcoat', 0, 1, 0.02).name('Asfalto/piso molhado');
    mat.add(settings.materials, 'roughnessScale', 0.5, 1.5, 0.02).name('Escala de rugosidade');
    mat.add(settings.materials, 'metalnessScale', 0, 1.5, 0.02).name('Escala de metalicidade');
    mat.add(settings.materials, 'textureScale', 0.5, 2, 0.05).name('Escala das texturas');
    mat
      .add(
        {
          reset: () => {
            settings.materials.normalStrength = 1;
            settings.materials.wetClearcoat = 1;
            settings.materials.roughnessScale = 1;
            settings.materials.metalnessScale = 1;
            settings.materials.textureScale = 1;
            gui.controllersRecursive().forEach((c) => c.updateDisplay());
          },
        },
        'reset',
      )
      .name('Resetar materiais');
    mat.close();

    // ── Céu, IBL e neblina (Fase 3) ──────────────────────
    const atmo = gui.addFolder('Céu e atmosfera');
    atmo.add(settings.render, 'exposure', 0.4, 2.4, 0.02).name('Exposição (ACES)');
    atmo.add(settings.atmosphere, 'envIntensity', 0, 2.5, 0.02).name('IBL / ambiente');
    atmo.add(settings.atmosphere, 'fogDensity', 0, 0.03, 0.0005).name('Neblina (densidade)');
    atmo.addColor(settings.atmosphere, 'fogColor').name('Neblina (cor)');
    atmo.add(settings.atmosphere, 'cloudCover', 0.2, 0.9, 0.01).name('Cobertura de nuvens');
    atmo.add(settings.atmosphere, 'cloudSpeed', 0, 2, 0.02).name('Velocidade das nuvens');
    atmo.add(settings.atmosphere, 'horizonGlow', 0, 2.5, 0.02).name('Brilho do horizonte');
    atmo.add(settings.atmosphere, 'starIntensity', 0, 2, 0.02).name('Estrelas');
    atmo.add(settings.atmosphere, 'lightning', 0, 2, 0.02).name('Relâmpagos');
    atmo
      .add(
        {
          reset: () => {
            settings.render.exposure = 1.22;
            settings.atmosphere.envIntensity = 1.1;
            settings.atmosphere.fogDensity = 0.011;
            settings.atmosphere.fogColor = '#1c2646';
            settings.atmosphere.cloudCover = 0.66;
            settings.atmosphere.cloudSpeed = 0.4;
            settings.atmosphere.horizonGlow = 1;
            settings.atmosphere.starIntensity = 0.55;
            settings.atmosphere.lightning = 0.7;
            gui.controllersRecursive().forEach((c) => c.updateDisplay());
          },
        },
        'reset',
      )
      .name('Resetar atmosfera');
    atmo.close();

    // ── Pós-processamento (Fase 5) ───────────────────────
    const post = gui.addFolder('Pós-processamento');
    post.add(settings.post, 'enabled').name('Ligado');
    post.add(settings.post, 'ao', 0, 5, 0.1).name('SSAO — intensidade (0 desliga)');
    post.add(settings.post, 'aoRadius', 0.2, 4, 0.05).name('SSAO — raio (m)');
    post.add(settings.post, 'bloom', 0, 2, 0.02).name('Bloom');
    post.add(settings.post, 'bloomThreshold', 0.5, 1.6, 0.02).name('Bloom — threshold HDR');
    post.add(settings.post, 'bloomRadius', 0, 1, 0.02).name('Bloom — raio');
    post.add(settings.post, 'motionBlur', 0, 1, 0.02).name('Motion blur (velocidade)');
    post.add(settings.post, 'vignette', 0, 1, 0.02).name('Vinheta');
    post.add(settings.post, 'grain', 0, 1, 0.02).name('Grão de filme');
    post.add(settings.post, 'saturation', 0.5, 1.5, 0.01).name('Saturação');
    post.add(settings.post, 'contrast', 0.7, 1.4, 0.01).name('Contraste');
    post.add(settings.post, 'sharpen', 0, 1, 0.01).name('Sharpening (CAS)');
    post.add(settings.post, 'temperature', -1, 1, 0.02).name('Tonalidade (−frio/+magenta)');
    post.add(settings.post, 'aa', ['smaa', 'fxaa', 'none']).name('Antialiasing');
    post
      .add(
        {
          reset: () => {
            settings.post.enabled = true;
            settings.post.ao = 5.0;
            settings.post.aoRadius = 2.2;
            settings.post.bloom = 0.24;
            settings.post.bloomThreshold = 1.25;
            settings.post.bloomRadius = 0.32;
            settings.post.motionBlur = 0.5;
            settings.post.vignette = 0.18;
            settings.post.grain = 0.08;
            settings.post.saturation = 1.05;
            settings.post.contrast = 1.05;
            settings.post.sharpen = 0.35;
            settings.post.temperature = 0;
            settings.post.aa = 'smaa';
            gui.controllersRecursive().forEach((c) => c.updateDisplay());
          },
        },
        'reset',
      )
      .name('Resetar pós-processamento');
    post.close();

    // ── Clima e efeitos (Fase 4) ─────────────────────────
    const fx = gui.addFolder('Clima e efeitos');
    fx.add(settings.fx, 'rain', 0, 2, 0.02).name('Chuva');
    fx.add(settings.fx, 'wind', 0, 1, 0.02).name('Vento');
    fx.add(settings.fx, 'splashes', 0, 2, 0.02).name('Respingos no chão');
    fx.add(settings.fx, 'motes', 0, 2, 0.02).name('Partículas espirituais');
    fx.add(settings.fx, 'puddles', 0, 1.5, 0.02).name('Reflexo das poças');
    fx.add(settings.fx, 'ripple', 0, 0.04, 0.002).name('Ondulação das poças');
    fx.add(settings.fx, 'shafts', 0, 2, 0.02).name('Luz volumétrica');
    fx.add(settings.fx, 'tears', 0, 2, 0.02).name('Rasgos no céu');
    fx.add(settings.fx, 'sss', 0, 2, 0.02).name('Translucidez (SSS)');
    fx.add(settings.fx, 'reflections').name('Reflexos planares');
    fx
      .add(
        {
          reset: () => {
            settings.fx.rain = 1;
            settings.fx.wind = 0.25;
            settings.fx.splashes = 1;
            settings.fx.motes = 1;
            settings.fx.puddles = 1;
            settings.fx.ripple = 0.006;
            settings.fx.shafts = 1;
            settings.fx.tears = 1;
            settings.fx.sss = 1;
            settings.fx.reflections = true;
            gui.controllersRecursive().forEach((c) => c.updateDisplay());
          },
        },
        'reset',
      )
      .name('Resetar efeitos');
    fx.close();

    // ── Iluminação ───────────────────────────────────────
    const light = gui.addFolder('Iluminação');
    light.add(settings.lights, 'hemi', 0, 2.5, 0.02).name('Hemisphere');
    light.add(settings.lights, 'dir', 0, 5, 0.05).name('Direcional (sombra)');
    light.add(settings.lights, 'fill', 0, 2.5, 0.02).name('Rim magenta');
    light.add(settings.lights, 'arena', 0, 160, 1).name('Luz da arena');
    light.add(settings.lights, 'shadowRadius', 8, 40, 0.5).name('Raio da sombra');
    light.add(settings.lights, 'shadowBias', -0.003, 0, 0.00005).name('Shadow bias');
    light.add(settings.lights, 'shadowNormalBias', 0, 0.2, 0.005).name('Normal bias');
    light.add(settings.render, 'shadows').name('Sombras');
    light.close();

    // ── Render / debug ───────────────────────────────────
    const dbg = gui.addFolder('Debug');
    dbg.add(settings.render, 'pixelRatio', 0.6, 2, 0.05).name('Pixel ratio (máx)');
    dbg.add(settings.debug, 'showColliders').name('Mostrar colisores').onChange((v: boolean) => {
      hooks.onToggleColliders(v);
    });
    dbg.add(settings.debug, 'showHud').name('Mostrar HUD');
    dbg.add(settings.debug, 'invincible').name('Invulnerável');
    dbg
      .add(
        {
          reset: () => {
            hooks.onResetPlayer();
          },
        },
        'reset',
      )
      .name('Resetar jogador (posição)');
    dbg.close();
  }

  toggle(): void {
    this.setOpen(!this.open);
  }

  setOpen(open: boolean): void {
    if (this.open === open) return;
    this.open = open;
    this.gui.domElement.style.display = open ? 'block' : 'none';
    this.hooks.onToggle(open);
  }

  refresh(): void {
    this.gui.controllersRecursive().forEach((c) => c.updateDisplay());
  }
}
