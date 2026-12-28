import * as THREE from 'three';
import { materials as M } from '../materials/ProceduralMaterials';
import { cachedBoxGeometry } from '../world/primitives';
import { clamp, damp, lerp, smoothstep } from '../utils/math';
import type { EnemyState } from './types';

export interface EnemyRigFrame {
  state: EnemyState;
  stateTime: number;
  speed: number;
  deadT?: number;
  /** Recoil curto ao levar dano (0..1, decai). */
  flinch?: number;
}

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const UNIT_SPHERE = new THREE.SphereGeometry(1, 16, 12);
const UNIT_CONE = new THREE.ConeGeometry(1, 1, 6);
const UNIT_CYL = new THREE.CylinderGeometry(1, 1, 1, 8);

/**
 * Rig procedural do Guerreiro Sombrio (Fase 1): silhueta maior e mais
 * curvada que o jogador, com lâmina larga e veios magenta. Materiais são
 * instanciados por inimigo para o flash de dano ser individual.
 */
export class EnemyRig {
  readonly root = new THREE.Group();
  readonly body = new THREE.Group();

  private readonly armR = new THREE.Group();
  private readonly armL = new THREE.Group();
  private readonly forearmR = new THREE.Group();
  private readonly forearmL = new THREE.Group();
  private readonly legL = new THREE.Group();
  private readonly legR = new THREE.Group();
  private readonly kneeL = new THREE.Group();
  private readonly kneeR = new THREE.Group();
  private readonly weapon = new THREE.Group();

  private readonly flashMats: THREE.MeshStandardMaterial[] = [];
  private readonly glowMat: THREE.MeshStandardMaterial;
  private flashTimer = 0;
  private walkPhase = 0;
  private moveBlend = 0;

  constructor(scale = 1) {
    this.root.name = 'enemy-rig';
    this.root.scale.setScalar(scale);
    this.root.add(this.body);

    // Materiais PBR por inimigo (sem cache): o flash de dano é individual.
    const bodyMat = M.create({ set: 'cloth', color: 0x3c445e, roughness: 1, metalness: 0 });
    const armorMat = M.create({ set: 'armor', color: 0x7886a4, roughness: 1, metalness: 1 });
    const darkMat = M.create({ set: 'cloth', color: 0x232838, roughness: 1, metalness: 0 });
    const clothMat = M.create({
      set: 'cloth',
      color: 0x3c4560,
      roughness: 1,
      metalness: 0,
      sss: { color: 0x8f5cff, strength: 0.8, power: 2.4, rim: 0.3 },
    });
    const bladeMat = M.create({
      set: 'metal',
      color: 0x8a7aa8,
      roughness: 0.7,
      metalness: 1,
      emissive: 0x5b2352,
      emissiveIntensity: 0.55,
    });
    this.glowMat = M.create({
      color: 0x2a0f2a,
      roughness: 0.4,
      metalness: 0.1,
      emissive: 0xff4fd8,
      emissiveIntensity: 2.4,
    });
    this.flashMats.push(bodyMat, armorMat, clothMat);

    const add = (
      parent: THREE.Object3D,
      material: THREE.Material,
      geo: THREE.BufferGeometry,
      x: number,
      y: number,
      z: number,
      sx: number,
      sy: number,
      sz: number,
      rx = 0,
      ry = 0,
      rz = 0,
    ): THREE.Mesh => {
      const mesh = new THREE.Mesh(geo, material);
      mesh.position.set(x, y, z);
      mesh.scale.set(sx, sy, sz);
      mesh.rotation.set(rx, ry, rz);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };
    const box = (
      parent: THREE.Object3D,
      material: THREE.Material,
      x: number,
      y: number,
      z: number,
      sx: number,
      sy: number,
      sz: number,
      rx = 0,
      ry = 0,
      rz = 0,
    ): THREE.Mesh => {
      // Geometria própria com UVs em metros → textura PBR na escala certa.
      const mesh = new THREE.Mesh(cachedBoxGeometry(sx, sy, sz), material);
      mesh.position.set(x, y, z);
      mesh.rotation.set(rx, ry, rz);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };

    // ── Quadril / tronco ─────────────────────────────────
    box(this.body, bodyMat, 0, 1.04, 0, 0.4, 0.24, 0.27);
    box(this.body, clothMat, 0, 1.08, 0, 0.46, 0.16, 0.31);
    // Tiras de tecido rotas
    box(this.body, clothMat, 0, 0.8, -0.13, 0.38, 0.52, 0.035, 0.14);
    box(this.body, clothMat, 0.15, 0.86, -0.1, 0.13, 0.56, 0.03, 0.2, 0, 0.1);
    box(this.body, clothMat, -0.16, 0.82, -0.1, 0.12, 0.44, 0.03, 0.12, 0, -0.08);

    box(this.body, bodyMat, 0, 1.42, 0, 0.46, 0.55, 0.29);
    box(this.body, armorMat, 0, 1.55, 0.015, 0.55, 0.33, 0.335);
    box(this.body, armorMat, 0, 1.24, 0.02, 0.42, 0.14, 0.31);
    box(this.body, this.glowMat, 0, 1.55, 0.18, 0.085, 0.25, 0.035);
    box(this.body, this.glowMat, 0.14, 1.64, 0.17, 0.05, 0.1, 0.03, 0, 0, -0.6);
    box(this.body, this.glowMat, -0.14, 1.64, 0.17, 0.05, 0.1, 0.03, 0, 0, 0.6);

    // Ombreiras com espinhos
    box(this.body, armorMat, 0.37, 1.72, 0, 0.25, 0.16, 0.37, 0, 0, 0.3);
    box(this.body, armorMat, -0.37, 1.72, 0, 0.25, 0.16, 0.37, 0, 0, -0.3);
    add(this.body, this.glowMat, UNIT_CONE, 0.47, 1.87, 0, 0.045, 0.26, 0.045, 0, 0, 0.42);
    add(this.body, this.glowMat, UNIT_CONE, -0.47, 1.87, 0, 0.045, 0.26, 0.045, 0, 0, -0.42);

    // Pescoço e cabeça
    box(this.body, darkMat, 0, 1.77, 0, 0.15, 0.14, 0.15);
    const head = new THREE.Group();
    head.position.set(0, 1.94, 0.02);
    this.body.add(head);
    add(head, darkMat, UNIT_SPHERE, 0, 0, 0, 0.15, 0.17, 0.15);
    box(head, armorMat, 0, -0.02, 0.1, 0.21, 0.18, 0.09);
    box(head, this.glowMat, 0.055, 0.02, 0.152, 0.05, 0.028, 0.03);
    box(head, this.glowMat, -0.055, 0.02, 0.152, 0.05, 0.028, 0.03);
    add(head, darkMat, UNIT_CONE, 0.13, 0.16, -0.01, 0.055, 0.34, 0.055, 0, 0, 0.5);
    add(head, darkMat, UNIT_CONE, -0.13, 0.16, -0.01, 0.055, 0.34, 0.055, 0, 0, -0.5);
    // Queixo / presas
    box(head, darkMat, 0, -0.11, 0.075, 0.15, 0.08, 0.1);

    // ── Braço direito + lâmina larga ─────────────────────
    this.armR.position.set(0.37, 1.68, 0);
    this.body.add(this.armR);
    box(this.armR, armorMat, 0, -0.06, 0, 0.17, 0.2, 0.2);
    box(this.armR, bodyMat, 0, -0.2, 0, 0.13, 0.38, 0.15);
    this.forearmR.position.set(0, -0.37, 0);
    this.armR.add(this.forearmR);
    box(this.forearmR, armorMat, 0, -0.2, 0, 0.14, 0.4, 0.17);
    box(this.forearmR, darkMat, 0, -0.43, 0, 0.12, 0.12, 0.16);

    this.weapon.position.set(0, -0.44, 0.04);
    this.weapon.rotation.x = 0.95;
    this.forearmR.add(this.weapon);
    add(this.weapon, darkMat, UNIT_CYL, 0, -0.05, 0, 0.032, 0.3, 0.032);
    box(this.weapon, armorMat, 0, 0.09, 0, 0.31, 0.06, 0.1);
    box(this.weapon, bladeMat, 0, 0.63, 0, 0.2, 0.95, 0.045);
    box(this.weapon, bladeMat, 0.03, 1.17, 0, 0.14, 0.16, 0.04, 0, 0, -0.3);
    box(this.weapon, this.glowMat, 0.103, 0.64, 0, 0.018, 0.92, 0.052);
    box(this.weapon, this.glowMat, 0, 0.63, 0.026, 0.12, 0.76, 0.012);

    // ── Braço esquerdo ───────────────────────────────────
    this.armL.position.set(-0.37, 1.68, 0);
    this.body.add(this.armL);
    box(this.armL, armorMat, 0, -0.06, 0, 0.17, 0.2, 0.2);
    box(this.armL, bodyMat, 0, -0.2, 0, 0.13, 0.38, 0.15);
    this.forearmL.position.set(0, -0.37, 0);
    this.armL.add(this.forearmL);
    box(this.forearmL, armorMat, 0, -0.2, 0, 0.14, 0.4, 0.17);
    box(this.forearmL, darkMat, 0, -0.43, 0, 0.13, 0.14, 0.17);
    // Garras
    box(this.forearmL, this.glowMat, 0.05, -0.52, 0.02, 0.025, 0.14, 0.03);
    box(this.forearmL, this.glowMat, -0.05, -0.52, 0.02, 0.025, 0.14, 0.03);

    // ── Pernas ───────────────────────────────────────────
    const buildLeg = (side: number): void => {
      const leg = side < 0 ? this.legL : this.legR;
      const knee = side < 0 ? this.kneeL : this.kneeR;
      leg.position.set(side * 0.14, 1.02, 0);
      this.body.add(leg);
      box(leg, bodyMat, 0, -0.24, 0, 0.19, 0.48, 0.22);
      box(leg, armorMat, 0, -0.1, 0.06, 0.21, 0.2, 0.16);
      knee.position.set(0, -0.47, 0);
      leg.add(knee);
      box(knee, armorMat, 0, -0.02, 0.06, 0.17, 0.16, 0.13);
      box(knee, bodyMat, 0, -0.22, 0, 0.16, 0.42, 0.18);
      box(knee, darkMat, 0, -0.49, 0.06, 0.2, 0.13, 0.36);
    };
    buildLeg(-1);
    buildLeg(1);
  }

  flashHit(): void {
    this.flashTimer = 0.1;
  }

  update(dt: number, time: number, f: EnemyRigFrame): void {
    this.flashTimer = Math.max(0, this.flashTimer - dt);
    const fl = this.flashTimer > 0 ? this.flashTimer / 0.1 : 0;
    for (const m of this.flashMats) {
      if (fl > 0) {
        // Flash contido: tinge a armadura sem estourar a silhueta em branco
        m.emissive.setHex(0x9fc0ff);
        m.emissiveIntensity = fl * 0.14;
      } else {
        m.emissive.setHex(0x000000);
        m.emissiveIntensity = 0;
      }
    }

    // Letras do estado
    let armRx = -0.4;
    let armRz = 0.24;
    let armLx = -0.18;
    let armLz = -0.26;
    let forearmRx = -0.65;
    let forearmLx = -0.55;
    let bodyYaw = 0;
    let bodyPitch = 0.16;
    let rise = 0;
    let legLx = 0;
    let legRx = 0;
    let kneeLx = 0;
    let kneeRx = 0;
    let glow = 2.4;

    const moving = clamp(f.speed / 3.6, 0, 1.5);
    this.moveBlend = damp(this.moveBlend, moving > 0.05 ? 1 : 0, 10, dt);
    if (moving > 0.05) this.walkPhase += dt * (4.2 + f.speed * 1.1);
    const mb = this.moveBlend;
    const swing = Math.sin(this.walkPhase);

    // Base de locomoção
    legLx = -swing * 0.68 * mb;
    legRx = swing * 0.68 * mb;
    kneeLx = Math.max(0, Math.sin(this.walkPhase - 1.0)) * 0.62 * mb;
    kneeRx = Math.max(0, -Math.sin(this.walkPhase - 1.0)) * 0.62 * mb;
    armRx += swing * 0.1 * mb;
    armLx -= swing * 0.34 * mb;
    bodyYaw = swing * 0.06 * mb;
    bodyPitch = 0.16 + clamp(moving, 0, 1.3) * 0.07;
    rise = Math.abs(Math.cos(this.walkPhase)) * 0.035 * mb + Math.sin(time * 1.5) * 0.012 * (1 - mb);

    if (f.state === 'windup') {
      const p = smoothstep(0, 0.62, f.stateTime);
      const tremble = Math.sin(time * 38) * 0.03 * p;
      armRx = lerp(-0.4, -2.95, p) + tremble;
      armRz = lerp(0.24, 0.5, p);
      armLx = lerp(-0.18, -0.9, p);
      forearmRx = lerp(-0.65, -0.45, p);
      bodyYaw = lerp(0, 0.5, p);
      bodyPitch = lerp(0.16, -0.2, p);
      rise = 0.035 * p;
      legLx = -0.26 * p;
      legRx = 0.22 * p;
      kneeLx = 0.28 * p;
      kneeRx = 0.16 * p;
      glow = 2.6 + 3.4 * p + Math.sin(time * 30) * 0.4;
    } else if (f.state === 'attack') {
      const s = smoothstep(0, 0.2, f.stateTime);
      armRx = lerp(-2.95, -0.12, s);
      armRz = lerp(0.5, -0.05, s);
      armLx = -0.5;
      forearmRx = lerp(-0.45, -0.3, s);
      bodyYaw = lerp(0.5, -0.58, s);
      bodyPitch = lerp(-0.2, 0.44, s);
      rise = lerp(0.035, -0.05, s);
      legLx = -0.46;
      legRx = 0.36;
      kneeLx = 0.5;
      kneeRx = 0.24;
      glow = 4.8;
    } else if (f.state === 'recover') {
      const p = smoothstep(0, 0.55, f.stateTime);
      armRx = lerp(-0.12, -0.4, p);
      armRz = lerp(-0.05, 0.24, p);
      armLx = lerp(-0.5, -0.18, p);
      bodyYaw = lerp(-0.58, 0, p);
      bodyPitch = lerp(0.44, 0.16, p);
      rise = lerp(-0.05, 0, p);
      legLx = -0.46 * (1 - p);
      legRx = 0.36 * (1 - p);
      kneeLx = 0.5 * (1 - p);
      kneeRx = 0.24 * (1 - p);
      glow = 3.0;
    } else if (f.state === 'stagger') {
      const s = Math.sin(Math.PI * clamp(f.stateTime / 0.3, 0, 1));
      bodyPitch = 0.16 - 0.5 * s;
      bodyYaw = -0.22 * s;
      armRx = -0.4 + 0.35 * s;
      armRz = 0.24 + 0.45 * s;
      armLx = -0.18 - 0.45 * s;
      armLz = -0.26 - 0.4 * s;
      kneeLx = 0.35 * s;
      kneeRx = 0.25 * s;
      glow = 1.6;
    } else if (f.state === 'dead') {
      const t = clamp(f.deadT ?? 0, 0, 1);
      const e = 1 - (1 - t) * (1 - t);
      bodyPitch = 0.16 - 1.58 * e;
      armRx = -0.25;
      armRz = 0.7;
      armLx = -0.1;
      armLz = -0.7;
      forearmRx = -0.35;
      forearmLx = -0.3;
      legLx = 0.22 * e;
      legRx = -0.16 * e;
      kneeLx = 0.3 * e;
      kneeRx = 0.2 * e;
      glow = 2.4 * (1 - t * 0.8);
    }

    this.armR.rotation.set(armRx, 0, armRz);
    this.armL.rotation.set(armLx, 0, armLz);
    this.forearmR.rotation.x = forearmRx;
    this.forearmL.rotation.x = forearmLx;
    this.legL.rotation.x = legLx;
    this.legR.rotation.x = legRx;
    this.kneeL.rotation.x = kneeLx;
    this.kneeR.rotation.x = kneeRx;
    this.body.rotation.y = bodyYaw - 0.14 * (f.flinch ?? 0);
    this.body.rotation.x = bodyPitch - 0.22 * (f.flinch ?? 0);
    this.body.position.y = rise;
    this.weapon.rotation.x = 0.95;
    this.glowMat.emissiveIntensity = glow;
  }

  place(x: number, y: number, z: number, yaw: number): void {
    this.root.position.set(x, y, z);
    this.root.rotation.y = yaw;
  }

  setVisible(v: boolean): void {
    this.root.visible = v;
  }
}
