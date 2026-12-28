/**
 * FASE 5 — pós-processamento (EffectComposer).
 *
 * Cadeia:
 *   0. N8AOPass        — SSAO de alta qualidade (substitui o RenderPass; renderiza
 *                        a cena em RT HDR próprio e aplica AO). gammaCorrection
 *                        desligado: quem faz tonemapping/sRGB é o OutputPass.
 *   1. UnrealBloomPass — bloom HDR por threshold: só o que passa de ~1.0 em
 *                        linear (emissores, lâminas, portal, rasgos do céu)
 *                        floresce — bloom seletivo sem mascarar materiais.
 *   2. MotionBlurPass  — blur radial (zoom) guiado por velocidade/esquiva/golpe.
 *   3. OutputPass      — ACESFilmic + exposição + sRGB (lê do renderer).
 *   4. GradePass       — contraste, saturação, balanço tonal, vinheta e grão.
 *   5. SMAAPass / FXAAPass — antialiasing na imagem final (sRGB). No mobile o
 *                        preset usa FXAA + AO em meia resolução + bloom em 0.5×.
 *
 * Com `settings.post.enabled = false` o Game volta a renderizar direto (útil
 * para comparar e como fallback de performance).
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';
import { N8AOPass } from 'n8ao';
import type { Settings } from '../config/settings';
import { CasShader, GradeShader, MotionBlurShader } from './shaders';

export interface PostStats {
  enabled: boolean;
  aa: string;
  passes: Array<{ name: string; enabled: boolean }>;
  size: [number, number];
  ao: { intensity: number; radius: number; halfRes: boolean };
  bloom: { strength: number; threshold: number; radius: number; resolution: [number, number] };
  motion: number;
  grade: { contrast: number; saturation: number; temperature: number; vignette: number; grain: number };
  sharpen: number;
}

export class PostFx {
  readonly composer: EffectComposer;
  readonly aoPass: N8AOPass;
  readonly bloomPass: UnrealBloomPass;
  readonly motionPass: ShaderPass;
  readonly outputPass: OutputPass;
  readonly gradePass: ShaderPass;
  readonly casPass: ShaderPass;
  readonly smaaPass: SMAAPass;
  readonly fxaaPass: FXAAPass;

  private readonly settings: Settings;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly touch: boolean;
  private lastAA = '';

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    settings: Settings,
    touch: boolean,
  ) {
    this.renderer = renderer;
    this.settings = settings;
    this.touch = touch;

    const composer = new EffectComposer(renderer);
    this.composer = composer;

    // 0) SSAO (também é o passe que renderiza a cena)
    const aoPass = new N8AOPass(scene, camera, 1, 1);
    const c = aoPass.configuration;
    c.gammaCorrection = false; // OutputPass cuida de ACES + sRGB
    c.halfRes = touch;
    c.aoSamples = touch ? 8 : 16;
    c.denoiseSamples = touch ? 4 : 8;
    c.distanceFalloff = 1.0;
    c.aoRadius = settings.post.aoRadius;
    c.intensity = settings.post.ao;
    c.depthMips = true;
    this.aoPass = aoPass;
    composer.addPass(aoPass as unknown as import('three/addons/postprocessing/Pass.js').Pass);

    // 1) Bloom seletivo por threshold HDR
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(1, 1),
      settings.post.bloom,
      settings.post.bloomRadius,
      settings.post.bloomThreshold,
    );
    this.bloomPass = bloomPass;
    if (touch) {
      // mobile: bloom em meia resolução (mip base menor = bem mais barato)
      const orig = bloomPass.setSize.bind(bloomPass);
      bloomPass.setSize = (w: number, h: number): void => {
        orig(Math.max(2, Math.floor(w * 0.5)), Math.max(2, Math.floor(h * 0.5)));
      };
    }
    composer.addPass(bloomPass);

    // 2) Motion blur radial (linear)
    this.motionPass = new ShaderPass(MotionBlurShader as unknown as { uniforms: Record<string, THREE.IUniform> });
    composer.addPass(this.motionPass);

    // 3) Tonemapping ACES + exposição + sRGB
    this.outputPass = new OutputPass();
    composer.addPass(this.outputPass);

    // 4) Color grading + vinheta + grão (sRGB)
    this.gradePass = new ShaderPass(GradeShader as unknown as { uniforms: Record<string, THREE.IUniform> });
    composer.addPass(this.gradePass);

    // 4.5) Sharpening adaptativo (CAS) — compensa o haze do bloom/fog
    this.casPass = new ShaderPass(CasShader as unknown as { uniforms: Record<string, THREE.IUniform> });
    this.casPass.uniforms.uTexel.value = new THREE.Vector2(1 / 1440, 1 / 900);
    composer.addPass(this.casPass);

    // 5) Antialiasing final
    this.smaaPass = new SMAAPass();
    this.fxaaPass = new FXAAPass();
    composer.addPass(this.smaaPass);
    composer.addPass(this.fxaaPass);

    this.lastAA = settings.post.aa;
    this.applyStaticSettings();
    this.resize(window.innerWidth, window.innerHeight);
  }

  /** Aplica campos que não mudam a cada frame (AA). */
  private applyStaticSettings(): void {
    const p = this.settings.post;
    this.smaaPass.enabled = p.aa === 'smaa';
    this.fxaaPass.enabled = p.aa === 'fxaa';
    this.lastAA = p.aa;
  }

  resize(width: number, height: number): void {
    const pr = this.renderer.getPixelRatio();
    this.composer.setPixelRatio(pr);
    this.composer.setSize(Math.max(1, width), Math.max(1, height));
    const w = Math.max(1, width * pr);
    const h = Math.max(1, height * pr);
    (this.casPass.uniforms.uTexel.value as THREE.Vector2).set(1 / w, 1 / h);
  }

  /** Sincroniza o painel com os passes (barato; só escreve uniforms). */
  update(time: number, motionAmount: number): void {
    const p = this.settings.post;
    const c = this.aoPass.configuration;
    if (c.aoRadius !== p.aoRadius) c.aoRadius = p.aoRadius;
    if (c.intensity !== p.ao) c.intensity = p.ao;

    this.bloomPass.strength = p.bloom;
    this.bloomPass.radius = p.bloomRadius;
    this.bloomPass.threshold = p.bloomThreshold;

    this.motionPass.uniforms.uStrength.value = p.motionBlur * motionAmount;

    const g = this.gradePass.uniforms;
    g.uContrast.value = p.contrast;
    g.uSaturation.value = p.saturation;
    g.uTemp.value = p.temperature;
    g.uVignette.value = p.vignette;
    g.uGrain.value = p.grain;
    g.uTime.value = time;

    this.casPass.uniforms.uSharpness.value = p.sharpen;

    if (p.aa !== this.lastAA) this.applyStaticSettings();
  }

  render(deltaSeconds: number): void {
    this.composer.render(deltaSeconds);
  }

  stats(): PostStats {
    const p = this.settings.post;
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const bright = (this.bloomPass as unknown as { renderTargetBright?: { width: number; height: number } })
      .renderTargetBright;
    const resX = bright?.width ?? 0;
    const resY = bright?.height ?? 0;
    return {
      enabled: p.enabled,
      aa: p.aa,
      passes: [
        { name: 'N8AO', enabled: this.aoPass.enabled },
        { name: 'UnrealBloom', enabled: this.bloomPass.enabled },
        { name: 'MotionBlur', enabled: this.motionPass.enabled },
        { name: 'Output', enabled: this.outputPass.enabled },
        { name: 'Grade', enabled: this.gradePass.enabled },
        { name: 'CAS', enabled: this.casPass.enabled },
        { name: 'SMAA', enabled: this.smaaPass.enabled },
        { name: 'FXAA', enabled: this.fxaaPass.enabled },
      ],
      size: [Math.round(size.x), Math.round(size.y)],
      ao: {
        intensity: this.aoPass.configuration.intensity,
        radius: this.aoPass.configuration.aoRadius,
        halfRes: this.aoPass.configuration.halfRes,
      },
      bloom: {
        strength: this.bloomPass.strength,
        threshold: this.bloomPass.threshold,
        radius: this.bloomPass.radius,
        resolution: [resX, resY],
      },
      motion: this.motionPass.uniforms.uStrength.value,
      grade: {
        contrast: p.contrast,
        saturation: p.saturation,
        temperature: p.temperature,
        vignette: p.vignette,
        grain: p.grain,
      },
      sharpen: p.sharpen,
    };
  }

  get touchMode(): boolean {
    return this.touch;
  }
}
