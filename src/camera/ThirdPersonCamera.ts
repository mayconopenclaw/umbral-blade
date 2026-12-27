import * as THREE from 'three';
import { settings } from '../config/settings';
import type { CollisionWorld } from '../physics/CollisionWorld';
import { clamp, damp } from '../utils/math';

export interface CameraUpdateInfo {
  speed: number;
  sprinting: boolean;
  inCombat: boolean;
  time: number;
}

/**
 * Câmera de 3ª pessoa sobre o ombro:
 * - órbita com yaw/pitch (mouse);
 * - follow suavizado (damping independente de framerate);
 * - colisão via raycast contra o mundo (aproxima quando há parede atrás);
 * - enquadramento dinâmico em combate, FOV elástico e zoom em habilidades;
 * - tremor por trauma (decai ao quadrado).
 */
export class ThirdPersonCamera {
  readonly camera: THREE.PerspectiveCamera;
  yaw = 0;
  pitch: number;
  actualDistance = 0;

  private smoothedLook = new THREE.Vector3();
  private currentDist: number;
  private trauma = 0;
  private zoomPulse = 0;
  private combatBlend = 0;
  private fovCurrent: number;
  private initialized = false;
  private shakeTime = 0;

  private readonly tmpLook = new THREE.Vector3();
  private readonly tmpBack = new THREE.Vector3();
  private readonly tmpCamPos = new THREE.Vector3();
  private readonly tmpDir = new THREE.Vector3();

  constructor() {
    this.pitch = settings.camera.pitch;
    this.currentDist = settings.camera.distance;
    this.fovCurrent = settings.camera.fov;
    this.camera = new THREE.PerspectiveCamera(
      settings.camera.fov,
      window.innerWidth / window.innerHeight,
      0.1,
      420,
    );
    this.camera.name = 'third-person-camera';
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  /** Aplica o delta do mouse (chamado antes do update do jogador). */
  applyLook(dx: number, dy: number): void {
    const c = settings.camera;
    const sens = c.sensitivity * (58 / Math.max(30, this.camera.fov));
    this.yaw -= dx * sens;
    this.pitch += dy * sens;
    this.pitch = clamp(this.pitch, c.minPitch, c.maxPitch);
  }

  addTrauma(amount: number): void {
    this.trauma = clamp(this.trauma + amount * settings.camera.shake, 0, 1);
  }

  pulseZoom(amount: number): void {
    this.zoomPulse = Math.max(this.zoomPulse, clamp(amount, 0, 1));
  }

  /** Reposiciona imediatamente (teleporte / reset). */
  snap(yaw?: number, pitch?: number): void {
    this.initialized = false;
    this.combatBlend = 0;
    this.zoomPulse = 0;
    this.trauma = 0;
    if (yaw !== undefined) this.yaw = yaw;
    this.pitch = pitch ?? settings.camera.pitch;
  }

  update(dt: number, playerPos: THREE.Vector3, info: CameraUpdateInfo, collision: CollisionWorld): void {
    const c = settings.camera;

    this.combatBlend = damp(this.combatBlend, info.inCombat ? 1 : 0, 4.5, dt);
    this.zoomPulse = Math.max(0, this.zoomPulse - dt * 2.9);
    this.trauma = Math.max(0, this.trauma - dt * 1.7);
    this.shakeTime += dt;

    const cp = Math.cos(this.pitch);
    const sp = Math.sin(this.pitch);
    const sy = Math.sin(this.yaw);
    const cy = Math.cos(this.yaw);

    // Em telas estreitas (retrato / celular), aproxima o ombro e afasta um pouco
    // a câmera para o personagem não ficar espremido na borda.
    const narrow = this.camera.aspect < 0.8 ? clamp((0.8 - this.camera.aspect) / 0.35, 0, 1) : 0;
    const dist = Math.max(
      2.3,
      c.distance * (1 + 0.16 * narrow) + this.combatBlend * 0.4 - this.zoomPulse * 0.85,
    );
    const shoulder = c.shoulder * (1 - 0.45 * narrow) + this.combatBlend * 0.1 * (1 - 0.5 * narrow);

    // Ponto de interesse sobre o ombro direito (o jogador fica à esquerda do centro)
    this.tmpLook.set(
      playerPos.x + cy * shoulder,
      playerPos.y + c.height + this.zoomPulse * 0.06,
      playerPos.z - sy * shoulder,
    );

    if (!this.initialized) {
      this.smoothedLook.copy(this.tmpLook);
      this.currentDist = dist;
      this.initialized = true;
    } else {
      this.smoothedLook.x = damp(this.smoothedLook.x, this.tmpLook.x, c.damping, dt);
      this.smoothedLook.y = damp(this.smoothedLook.y, this.tmpLook.y, c.damping, dt);
      this.smoothedLook.z = damp(this.smoothedLook.z, this.tmpLook.z, c.damping, dt);
    }

    // Vetor do alvo para a câmera (atrás e acima, conforme pitch)
    this.tmpBack.set(sy * cp, sp, cy * cp).normalize();
    this.tmpDir.copy(this.tmpBack);

    const hit = collision.raycast(this.smoothedLook, this.tmpDir, dist + 0.35);
    let targetDist = dist;
    if (hit !== null) targetDist = Math.max(1.2, Math.min(dist, hit - 0.3));

    const lambdaDist = targetDist < this.currentDist ? 32 : 5.5;
    this.currentDist = damp(this.currentDist, targetDist, lambdaDist, dt);

    this.tmpCamPos.copy(this.smoothedLook).addScaledVector(this.tmpBack, this.currentDist);
    this.tmpCamPos.y = Math.max(0.34, this.tmpCamPos.y);

    // Tremor
    const shake = this.trauma * this.trauma;
    if (shake > 0.0002) {
      const t = this.shakeTime;
      const ox = Math.sin(t * 71.3) * 0.6 + Math.sin(t * 37.1 + 1.7) * 0.4;
      const oy = Math.sin(t * 63.7 + 0.6) * 0.6 + Math.sin(t * 41.3 + 2.2) * 0.4;
      this.tmpCamPos.x += (cy * ox - sy * oy * 0.3) * 0.24 * shake;
      this.tmpCamPos.y += oy * 0.17 * shake;
      this.tmpCamPos.z += (-sy * ox - cy * oy * 0.3) * 0.24 * shake;
    }

    this.camera.position.copy(this.tmpCamPos);
    this.camera.lookAt(this.smoothedLook.x, this.smoothedLook.y + 0.05, this.smoothedLook.z);
    if (shake > 0.0002) {
      this.camera.rotation.z += Math.sin(this.shakeTime * 51.7) * 0.014 * shake;
    }
    this.actualDistance = this.camera.position.distanceTo(this.smoothedLook);

    // FOV: base + corrida + combate - zoom + leve kick por velocidade
    const fovTarget =
      c.fov +
      (info.sprinting ? c.sprintFov : 0) +
      this.combatBlend * c.combatFov -
      this.zoomPulse * c.zoomFov +
      Math.min(2.2, info.speed * 0.1);
    this.fovCurrent = damp(this.fovCurrent, fovTarget, 6, dt);
    if (Math.abs(this.camera.fov - this.fovCurrent) > 0.005) {
      this.camera.fov = this.fovCurrent;
      this.camera.updateProjectionMatrix();
    }
  }
}
