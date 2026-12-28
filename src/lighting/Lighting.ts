/**
 * FASE 3 — iluminação, céu, IBL e neblina.
 *
 * - ACESFilmicToneMapping + exposição (configurados no renderer em Game).
 * - Céu procedural (SkyDome) e IBL gerado via PMREMGenerator a partir do mesmo
 *   céu + cartões de luz (ciano/magenta/âmbar) para reflexos coloridos.
 * - Luz direcional principal com sombras suaves (PCFSoftShadowMap no renderer)
 *   e bias ajustáveis, acompanhando o jogador.
 * - HemisphereLight de preenchimento, rim magenta, luz da arena e point lights
 *   dos portais (essas continuam nos módulos de mundo).
 * - FogExp2 azul-violeta; o céu e os FX aditivos ficam fora da neblina.
 */
import * as THREE from 'three';
import type { Settings } from '../config/settings';
import { SkyDome } from './SkyDome';

export class Lighting {
  readonly hemi: THREE.HemisphereLight;
  readonly sun: THREE.DirectionalLight;
  readonly rim: THREE.DirectionalLight;
  readonly arenaGlow: THREE.PointLight;
  readonly sky: SkyDome;
  /** Tempo de geração do IBL (PMREM) em ms. */
  readonly envMs: number;

  private readonly scene: THREE.Scene;
  private readonly settings: Settings;
  private readonly fog: THREE.FogExp2;
  private readonly envRT: THREE.WebGLRenderTarget;

  private lastShadowRadius = -1;
  private lastFogDensity = -1;
  private lastFogColor = '';
  private lastBias = Number.NaN;
  private lastNormalBias = Number.NaN;

  constructor(scene: THREE.Scene, settings: Settings, renderer: THREE.WebGLRenderer) {
    this.scene = scene;
    this.settings = settings;

    // ── Céu procedural ─────────────────────────────────────
    this.sky = new SkyDome(170);
    scene.add(this.sky.mesh);

    // ── Neblina atmosférica ────────────────────────────────
    this.fog = new THREE.FogExp2(new THREE.Color(settings.atmosphere.fogColor), settings.atmosphere.fogDensity);
    scene.fog = this.fog;
    this.lastFogDensity = settings.atmosphere.fogDensity;
    this.lastFogColor = settings.atmosphere.fogColor;

    // ── IBL via PMREM a partir do céu + cartões de luz ─────
    const t0 = performance.now();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    const envDomeGeo = new THREE.SphereGeometry(30, 32, 16);
    // Compartilha o material do céu: o ambiente reflete exatamente o céu visível.
    const envDome = new THREE.Mesh(envDomeGeo, this.sky.material);
    envScene.add(envDome);

    // Cartões emissivos (HDR linear) simulando o brilho colorido da cidade no
    // horizonte — dão reflexos ciano/magenta/âmbar aos metais e ao asfalto molhado.
    const cards: Array<[number, number, number, number, number, [number, number, number]]> = [
      [16, 4.5, -17, 12, 5.5, [0.06, 0.5, 0.95]],
      [-18, 3.5, 7, 11, 5, [0.04, 0.34, 0.66]],
      [-11, 5, -19, 9, 4.5, [0.95, 0.1, 0.6]],
      [19, 3.5, 8, 10, 4.5, [0.5, 0.06, 0.36]],
      [2, 4.5, 21, 12, 4.5, [0.6, 0.3, 0.11]],
    ];
    const cardGeo = new THREE.PlaneGeometry(1, 1);
    const cardMats: THREE.Material[] = [];
    for (const [x, y, z, w, h, rgb] of cards) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        side: THREE.DoubleSide,
        fog: false,
        toneMapped: false,
      });
      mat.color.setRGB(rgb[0], rgb[1], rgb[2], THREE.LinearSRGBColorSpace);
      const card = new THREE.Mesh(cardGeo, mat);
      card.position.set(x, y, z);
      card.scale.set(w, h, 1);
      card.lookAt(0, y * 0.4, 0);
      envScene.add(card);
      cardMats.push(mat);
    }

    this.envRT = pmrem.fromScene(envScene, 0.02, 0.1, 80);
    scene.environment = this.envRT.texture;
    scene.environmentIntensity = settings.atmosphere.envIntensity;
    pmrem.dispose();
    envDomeGeo.dispose();
    cardGeo.dispose();
    for (const m of cardMats) m.dispose();
    this.envMs = performance.now() - t0;

    // ── Luzes ──────────────────────────────────────────────
    this.hemi = new THREE.HemisphereLight(0x8ea4ff, 0x14121c, settings.lights.hemi);
    scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xb8c6ff, settings.lights.dir);
    this.sun.castShadow = settings.render.shadows;
    const shadowSize = settings.render.shadowMapSize;
    this.sun.shadow.mapSize.set(shadowSize, shadowSize);
    this.sun.shadow.camera.near = 2;
    this.sun.shadow.camera.far = 75;
    this.sun.shadow.camera.left = -settings.lights.shadowRadius;
    this.sun.shadow.camera.right = settings.lights.shadowRadius;
    this.sun.shadow.camera.top = settings.lights.shadowRadius;
    this.sun.shadow.camera.bottom = -settings.lights.shadowRadius;
    this.sun.shadow.bias = settings.lights.shadowBias;
    this.sun.shadow.normalBias = settings.lights.shadowNormalBias;
    this.sun.shadow.radius = 2.5;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);
    this.lastShadowRadius = settings.lights.shadowRadius;
    this.lastBias = settings.lights.shadowBias;
    this.lastNormalBias = settings.lights.shadowNormalBias;

    // Rim magenta vindo de trás/baixo para separar silhuetas da noite.
    this.rim = new THREE.DirectionalLight(0xff4fd8, settings.lights.fill);
    this.rim.castShadow = false;
    this.scene.add(this.rim);
    this.scene.add(this.rim.target);

    // Brilho do obelisco na arena espiritual (posição fixa da arena).
    this.arenaGlow = new THREE.PointLight(0xff46d6, settings.lights.arena, 40, 1.8);
    this.arenaGlow.position.set(120, 6.5, -100);
    this.arenaGlow.castShadow = false;
    this.scene.add(this.arenaGlow);
  }

  /** Telemetria (dbg) da neblina em uso. */
  get fogDensity(): number {
    return this.fog.density;
  }
  get fogColor(): string {
    return `#${this.fog.color.getHexString()}`;
  }

  /** Libera o render target do IBL (não é chamado no jogo normal). */
  dispose(): void {
    this.envRT.dispose();
  }

  /**
   * Acompanha o jogador para manter o shadow map enquadrado na área ativa,
   * posiciona o domo do céu na câmera e sincroniza céu/neblina/IBL do painel.
   */
  update(focus: THREE.Vector3, cameraPos?: THREE.Vector3, dt = 0): void {
    const s = this.settings;
    const a = s.atmosphere;

    // Céu (segue a câmera) + relâmpagos + parâmetros ao vivo.
    this.sky.update(dt, cameraPos ?? focus, a, this.settings.fx.tears);

    // IBL
    this.scene.environmentIntensity = a.envIntensity;

    // Neblina
    if (a.fogDensity !== this.lastFogDensity) {
      this.lastFogDensity = a.fogDensity;
      this.fog.density = a.fogDensity;
    }
    if (a.fogColor !== this.lastFogColor) {
      this.lastFogColor = a.fogColor;
      this.fog.color.set(a.fogColor);
    }

    // Sol/lua com sombra
    this.sun.position.set(focus.x - 17, focus.y + 27, focus.z + 12);
    this.sun.target.position.set(focus.x, focus.y, focus.z);
    this.sun.target.updateMatrixWorld();
    this.sun.intensity = s.lights.dir;
    this.sun.castShadow = s.render.shadows;

    if (this.lastBias !== s.lights.shadowBias) {
      this.lastBias = s.lights.shadowBias;
      this.sun.shadow.bias = s.lights.shadowBias;
    }
    if (this.lastNormalBias !== s.lights.shadowNormalBias) {
      this.lastNormalBias = s.lights.shadowNormalBias;
      this.sun.shadow.normalBias = s.lights.shadowNormalBias;
    }

    // Rim magenta
    this.rim.position.set(focus.x + 15, focus.y + 7, focus.z - 19);
    this.rim.target.position.set(focus.x, focus.y + 1, focus.z);
    this.rim.target.updateMatrixWorld();
    this.rim.intensity = s.lights.fill;

    this.hemi.intensity = s.lights.hemi;
    this.arenaGlow.intensity = s.lights.arena;

    if (this.lastShadowRadius !== s.lights.shadowRadius) {
      this.lastShadowRadius = s.lights.shadowRadius;
      const cam = this.sun.shadow.camera;
      cam.left = -s.lights.shadowRadius;
      cam.right = s.lights.shadowRadius;
      cam.top = s.lights.shadowRadius;
      cam.bottom = -s.lights.shadowRadius;
      cam.updateProjectionMatrix();
    }
  }
}
