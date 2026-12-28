/**
 * FASE 4 — orquestrador de clima e efeitos dinâmicos.
 *
 * Junta: reflexão planar (poças), chuva + respingos (GPU), partículas
 * espirituais que reagem ao jogador, luz volumétrica dos postes/portais.
 * O Game chama `renderReflection()` antes do render principal e `update()`
 * a cada frame; todos os parâmetros vêm de `settings.fx` (painel H).
 */
import * as THREE from 'three';
import type { Settings } from '../config/settings';
import { PlanarReflection } from './PlanarReflection';
import { buildPuddles, createPuddleMaterial, FX_LAYER, type PuddleSpot } from './Puddles';
import { LightShaftSystem, type ShaftSpec } from './LightShafts';
import { RainSystem, SplashSystem } from './Rain';
import { SpiritMotes } from './SpiritMotes';

export interface WeatherOpts {
  touch: boolean;
  puddles: PuddleSpot[];
  shafts: ShaftSpec[];
}

export class WeatherFx {
  readonly reflection: PlanarReflection;
  readonly puddleMat: THREE.ShaderMaterial;
  readonly rain: RainSystem;
  readonly splashes: SplashSystem;
  readonly motes: SpiritMotes;
  readonly shafts: LightShaftSystem;
  readonly puddleCount: number;
  readonly shaftCount: number;

  private readonly settings: Settings;
  private readonly prevPlayer = new THREE.Vector3();
  private readonly vel = new THREE.Vector3();
  private readonly _buf = new THREE.Vector2();
  private hasPrev = false;

  constructor(
    scene: THREE.Scene,
    renderer: THREE.WebGLRenderer,
    camera: THREE.PerspectiveCamera,
    settings: Settings,
    opts: WeatherOpts,
  ) {
    this.settings = settings;
    this.reflection = new PlanarReflection(renderer, {
      scale: opts.touch ? 0.34 : 0.5,
      interval: opts.touch ? 2 : 1,
    });
    this.puddleMat = createPuddleMaterial(this.reflection);
    this.puddleCount = opts.puddles.length;
    buildPuddles(scene, this.puddleMat, opts.puddles);

    this.rain = new RainSystem(opts.touch ? 1200 : 2800);
    this.splashes = new SplashSystem(opts.touch ? 64 : 190);
    this.motes = new SpiritMotes(opts.touch ? 200 : 360);
    scene.add(this.rain.mesh, this.splashes.mesh, this.motes.points);

    this.shafts = new LightShaftSystem(scene, opts.shafts);
    this.shaftCount = opts.shafts.length;

    // A câmera principal enxerga a layer de FX; a câmera do reflexo só a 0.
    camera.layers.enable(FX_LAYER);
  }

  /** Passe de reflexão planar (antes do render principal). */
  renderReflection(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
    if (!this.settings.fx.reflections) return;
    this.reflection.update(renderer, scene, camera);
  }

  update(
    dt: number,
    time: number,
    renderer: THREE.WebGLRenderer,
    camera: THREE.PerspectiveCamera,
    playerPos: THREE.Vector3,
  ): void {
    const fx = this.settings.fx;

    const pu = this.puddleMat.uniforms;
    pu.uTime.value = time;
    pu.uReflection.value = fx.puddles * 1.55;
    pu.uRipple.value = fx.ripple;

    this.rain.update(time, camera.position, fx.rain, fx.wind * 0.85, fx.wind * 0.3);
    this.splashes.update(time, camera.position, fx.splashes);

    // Velocidade do jogador para as partículas reagirem ao movimento.
    if (this.hasPrev && dt > 0.0001) {
      this.vel.copy(playerPos).sub(this.prevPlayer).divideScalar(dt);
      this.vel.y = 0;
      if (this.vel.length() > 14) this.vel.setLength(14);
    } else {
      this.vel.set(0, 0, 0);
    }
    this.prevPlayer.copy(playerPos);
    this.hasPrev = true;

    renderer.getDrawingBufferSize(this._buf);
    const pointScale =
      ((this._buf.y * 0.5) / Math.tan(THREE.MathUtils.degToRad(camera.fov) * 0.5)) *
      0.07 *
      (0.75 + 0.45 * fx.motes);
    this.motes.update(time, camera.position, playerPos, this.vel, fx.motes, pointScale);

    this.shafts.update(time, fx.shafts);
  }

  stats(): {
    rainDrops: number;
    splashes: number;
    motes: number;
    puddles: number;
    shafts: number;
    reflection: { enabled: boolean; width: number; height: number; scale: number; interval: number; calls: number };
  } {
    return {
      rainDrops: this.rain.count,
      splashes: this.splashes.count,
      motes: this.motes.count,
      puddles: this.puddleCount,
      shafts: this.shaftCount,
      reflection: {
        enabled: this.settings.fx.reflections,
        width: this.reflection.width,
        height: this.reflection.height,
        scale: this.reflection.scale,
        interval: this.reflection.interval,
        calls: this.reflection.calls,
      },
    };
  }
}
