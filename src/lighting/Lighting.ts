import * as THREE from 'three';
import type { Settings } from '../config/settings';

/**
 * FASE 1 — iluminação básica para validar escala e leitura:
 * hemisphere de preenchimento, sol frio com sombra e um rim magenta.
 * (FASE 3 substitui/adiciona céu procedural, IBL via PMREM e ACES.)
 */
export class Lighting {
  readonly hemi: THREE.HemisphereLight;
  readonly sun: THREE.DirectionalLight;
  readonly rim: THREE.DirectionalLight;
  readonly arenaGlow: THREE.PointLight;

  private lastShadowRadius = -1;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly settings: Settings,
  ) {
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
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.045;
    this.sun.shadow.radius = 2.5;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);
    this.lastShadowRadius = settings.lights.shadowRadius;

    // Rim magenta vindo de trás/baixo para separar silhuetas da noite.
    this.rim = new THREE.DirectionalLight(0xff4fd8, settings.lights.fill);
    this.rim.castShadow = false;
    this.scene.add(this.rim);
    this.scene.add(this.rim.target);

    // Brilho do obelisco na arena espiritual (posição fixa da arena).
    this.arenaGlow = new THREE.PointLight(0xff46d6, settings.lights.arena, 40, 1.8);
    this.arenaGlow.position.set(120, 5.0, -100);
    this.arenaGlow.castShadow = false;
    this.scene.add(this.arenaGlow);
  }

  /** Acompanha o jogador para manter o shadow map enquadrado na área ativa. */
  update(focus: THREE.Vector3): void {
    const s = this.settings;

    this.sun.position.set(focus.x - 17, focus.y + 27, focus.z + 12);
    this.sun.target.position.set(focus.x, focus.y, focus.z);
    this.sun.target.updateMatrixWorld();
    this.sun.intensity = s.lights.dir;
    this.sun.castShadow = s.render.shadows;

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
