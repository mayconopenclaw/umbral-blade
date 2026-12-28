import * as THREE from 'three';
import { materials as M } from '../materials/ProceduralMaterials';
import { cachedBoxGeometry } from '../world/primitives';
import { clamp, damp, lerp, smoothstep, TAU } from '../utils/math';
import type { PlayerState } from './types';

export interface RigFrame {
  state: PlayerState;
  speed: number;
  stateTime: number;
  /** 'light-1' | 'light-2' | 'light-3' | 'heavy' | 'skill' */
  attackId?: string;
  attackHitStart?: number;
  attackHitEnd?: number;
  attackDuration?: number;
  dodgeT?: number;
  deadT?: number;
}

type Pose = [number, number, number, number, number, number, number];
// Pose = [armRx, armRz, armLx, armLz, bodyYaw, bodyPitch, bodyRise]

const GUARD: Pose = [-0.5, 0.6, -0.22, -0.26, -0.12, 0.02, 0];

const ATTACK_POSES: Record<string, { windup: Pose; strike: Pose }> = {
  'light-1': {
    windup: [-2.15, 0.95, -0.55, -0.55, 0.55, -0.06, 0.02],
    strike: [-0.5, -0.4, -0.15, -0.3, -0.62, 0.16, -0.04],
  },
  'light-2': {
    windup: [-1.7, -0.5, -0.3, -0.7, -0.55, 0.04, 0.0],
    strike: [-0.62, 0.92, -0.2, -0.25, 0.62, 0.12, -0.03],
  },
  'light-3': {
    windup: [-2.95, 0.25, -1.15, -0.45, 0.12, -0.16, 0.05],
    strike: [-0.2, 0.12, -0.25, -0.3, -0.1, 0.33, -0.09],
  },
  heavy: {
    windup: [-3.0, 0.7, -1.3, -0.7, 0.66, -0.2, 0.07],
    strike: [0.08, -0.3, -0.2, -0.3, -0.56, 0.4, -0.13],
  },
  skill: {
    windup: [-2.95, 0.16, -2.9, -0.16, 0, -0.18, 0.08],
    strike: [-0.45, 0.12, -0.45, -0.12, 0, 0.32, -0.11],
  },
};

function blendPose(a: Pose, b: Pose, t: number, out: Pose): Pose {
  for (let i = 0; i < 7; i++) out[i] = lerp(a[i], b[i], t);
  return out;
}

/**
 * Rig procedural do jogador (blockout articulado). O modelo olha para +Z.
 * Cada parte é animada por código: guarda, ciclos de caminhada/corrida,
 * golpes (poses-chave), esquiva giratória, reação a dano e morte.
 */
export class PlayerRig {
  readonly root = new THREE.Group();
  /** Camada de rotação visual (esquiva giratória), não interfere no yaw lógico. */
  readonly spin = new THREE.Group();
  readonly body = new THREE.Group();

  private readonly hips: THREE.Group;
  private readonly armR: THREE.Group;
  private readonly forearmR: THREE.Group;
  private readonly armL: THREE.Group;
  private readonly forearmL: THREE.Group;
  private readonly legL: THREE.Group;
  private readonly legR: THREE.Group;
  private readonly kneeL: THREE.Group;
  private readonly kneeR: THREE.Group;
  private readonly sword: THREE.Group;
  private readonly capePivot: THREE.Group;

  private walkPhase = 0;
  private moveBlend = 0;
  private readonly tmpPose: Pose = [0, 0, 0, 0, 0, 0, 0];
  private readonly poseA: Pose = [0, 0, 0, 0, 0, 0, 0];

  constructor() {
    this.root.name = 'player-rig';
    this.root.add(this.spin);
    this.spin.add(this.body);

    const suit = M.make('rig-suit', { set: 'cloth', color: 0x4c566e, roughness: 1 });
    const suitDark = M.make('rig-suitDark', { set: 'cloth', color: 0x323b4f, roughness: 1 });
    const armor = M.make('rig-armor', {
      set: 'armor',
      color: 0xaab6d0,
      roughness: 0.85,
      metalness: 1,
      physical: true,
      clearcoat: 0.25,
      clearcoatRoughness: 0.35,
    });
    const armorDark = M.make('rig-armorDark', { set: 'armor', color: 0x6d7994, roughness: 1, metalness: 1 });
    const cloth = M.make('rig-cloth', {
      set: 'cloth',
      color: 0xa82c40,
      roughness: 1,
      // cachecol/capa finos: contraluz atravessa o tecido (SSS aproximado)
      sss: { color: 0xff5a46, strength: 2.0, power: 1.8, rim: 0.65 },
    });
    const boot = M.make('rig-boot', { set: 'cloth', color: 0x2c3140, roughness: 1 });
    const glow = M.make('rig-glow', {
      color: 0x0c1a22,
      roughness: 0.35,
      emissive: 0x79e8ff,
      emissiveIntensity: 2.0,
    });
    const blade = M.make('rig-blade', {
      set: 'metal',
      color: 0xd6e0f0,
      roughness: 0.55,
      metalness: 1,
      physical: true,
      clearcoat: 0.35,
      clearcoatRoughness: 0.2,
      normalScale: 0.6,
      emissive: 0x16323c,
      emissiveIntensity: 0.4,
    });
    const bladeEdge = M.make('rig-bladeEdge', {
      color: 0x59d9ff,
      roughness: 0.3,
      emissive: 0xaeeeff,
      emissiveIntensity: 1.4,
    });

    const box = (
      parent: THREE.Object3D,
      mat: THREE.Material,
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
      const mesh = new THREE.Mesh(cachedBoxGeometry(sx, sy, sz), mat);
      mesh.position.set(x, y, z);
      mesh.rotation.set(rx, ry, rz);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };

    // ── Quadril / tronco ─────────────────────────────────
    this.hips = new THREE.Group();
    this.body.add(this.hips);
    box(this.hips, suit, 0, 0.98, 0, 0.34, 0.24, 0.24);
    box(this.hips, cloth, 0, 1.065, 0, 0.37, 0.085, 0.27);
    box(this.hips, cloth, 0.11, 0.86, 0.12, 0.1, 0.34, 0.03, 0.06, 0, 0.08);
    box(this.hips, cloth, -0.11, 0.86, 0.12, 0.1, 0.34, 0.03, 0.06, 0, -0.08);

    box(this.body, suit, 0, 1.3, 0, 0.42, 0.5, 0.26);
    box(this.body, armor, 0, 1.4, 0.015, 0.48, 0.3, 0.29);
    box(this.body, armorDark, 0, 1.13, 0, 0.4, 0.12, 0.28);
    box(this.body, glow, 0, 1.4, 0.168, 0.085, 0.17, 0.03);
    // Detalhes do peitoral
    box(this.body, armorDark, 0.15, 1.46, 0.172, 0.13, 0.05, 0.025, 0, 0, -0.5);
    box(this.body, armorDark, -0.15, 1.46, 0.172, 0.13, 0.05, 0.025, 0, 0, 0.5);

    // Ombreiras
    box(this.body, armorDark, 0.33, 1.5, 0, 0.18, 0.1, 0.28, 0, 0, 0.26);
    box(this.body, armorDark, -0.33, 1.5, 0, 0.18, 0.1, 0.28, 0, 0, -0.26);
    box(this.body, armor, 0.3, 1.545, 0, 0.13, 0.05, 0.2, 0, 0, 0.26);
    box(this.body, armor, -0.3, 1.545, 0, 0.13, 0.05, 0.2, 0, 0, -0.26);

    // Pescoço e cachecol
    box(this.body, armorDark, 0, 1.575, 0, 0.14, 0.12, 0.14);
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.042, 8, 18), cloth);
    scarf.rotation.x = Math.PI / 2;
    scarf.position.set(0, 1.598, 0);
    scarf.castShadow = true;
    this.body.add(scarf);

    // Cabeça
    const head = new THREE.Group();
    head.position.set(0, 1.705, 0);
    this.body.add(head);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.132, 18, 14), armorDark);
    skull.scale.set(0.95, 1.06, 0.92);
    skull.castShadow = true;
    head.add(skull);
    box(head, armor, 0, 0.005, 0.105, 0.21, 0.12, 0.06); // máscara
    box(head, glow, 0, 0.025, 0.138, 0.165, 0.028, 0.02); // visor
    box(head, suitDark, 0, -0.085, 0.075, 0.15, 0.09, 0.1); // queixo
    // Crista baixa do elmo
    box(head, armor, 0, 0.13, -0.03, 0.035, 0.08, 0.2);

    // ── Braço direito (espada) ───────────────────────────
    this.armR = new THREE.Group();
    this.armR.position.set(0.33, 1.45, 0);
    this.body.add(this.armR);
    box(this.armR, suit, 0, -0.17, 0, 0.115, 0.34, 0.13);
    box(this.armR, armor, 0, -0.06, 0, 0.15, 0.17, 0.17);
    this.forearmR = new THREE.Group();
    this.forearmR.position.set(0, -0.33, 0);
    this.armR.add(this.forearmR);
    box(this.forearmR, armor, 0, -0.15, 0, 0.125, 0.32, 0.14);
    box(this.forearmR, armorDark, 0, -0.13, 0.045, 0.14, 0.2, 0.09);
    box(this.forearmR, suitDark, 0, -0.335, 0.01, 0.105, 0.1, 0.125);

    this.sword = new THREE.Group();
    this.sword.position.set(0, -0.36, 0.035);
    this.sword.rotation.x = 0.9;
    this.forearmR.add(this.sword);
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.25, 8), suitDark);
    grip.position.set(0, -0.06, 0);
    grip.castShadow = true;
    this.sword.add(grip);
    box(this.sword, glow, 0, -0.19, 0, 0.07, 0.055, 0.07); // pomo
    box(this.sword, armorDark, 0, 0.07, 0, 0.34, 0.055, 0.095); // guarda
    box(this.sword, blade, 0, 0.63, 0, 0.096, 1.04, 0.026); // lâmina
    box(this.sword, blade, 0, 1.195, 0, 0.07, 0.1, 0.023);
    box(this.sword, bladeEdge, 0, 0.63, 0.015, 0.016, 1.0, 0.012); // fio luminoso
    box(this.sword, bladeEdge, 0.045, 0.63, 0, 0.012, 0.98, 0.028);

    // ── Braço esquerdo ───────────────────────────────────
    this.armL = new THREE.Group();
    this.armL.position.set(-0.33, 1.45, 0);
    this.body.add(this.armL);
    box(this.armL, suit, 0, -0.17, 0, 0.115, 0.34, 0.13);
    box(this.armL, armor, 0, -0.06, 0, 0.15, 0.17, 0.17);
    this.forearmL = new THREE.Group();
    this.forearmL.position.set(0, -0.33, 0);
    this.armL.add(this.forearmL);
    box(this.forearmL, armor, 0, -0.15, 0, 0.125, 0.32, 0.14);
    box(this.forearmL, armorDark, 0, -0.13, 0.045, 0.14, 0.2, 0.09);
    box(this.forearmL, suitDark, 0, -0.335, 0.01, 0.105, 0.1, 0.125);

    // ── Pernas ───────────────────────────────────────────
    const makeLeg = (side: number): { leg: THREE.Group; knee: THREE.Group } => {
      const leg = new THREE.Group();
      leg.position.set(side * 0.125, 0.96, 0);
      this.body.add(leg);
      box(leg, suit, 0, -0.21, 0, 0.168, 0.44, 0.19);
      const knee = new THREE.Group();
      knee.position.set(0, -0.43, 0);
      leg.add(knee);
      box(knee, armorDark, 0, -0.015, 0.06, 0.155, 0.15, 0.115);
      box(knee, suit, 0, -0.2, 0, 0.142, 0.36, 0.165);
      box(knee, boot, 0, -0.45, 0.045, 0.168, 0.15, 0.3);
      box(knee, cloth, 0, -0.3, 0, 0.15, 0.05, 0.172);
      return { leg, knee };
    };
    const leftLeg = makeLeg(-1);
    const rightLeg = makeLeg(1);
    this.legL = leftLeg.leg;
    this.kneeL = leftLeg.knee;
    this.legR = rightLeg.leg;
    this.kneeR = rightLeg.knee;

    // Brasão luminoso nas costas (leitura da silhueta por trás)
    box(this.body, glow, 0, 1.37, -0.152, 0.045, 0.26, 0.02);
    box(this.body, armorDark, 0.1, 1.32, -0.15, 0.026, 0.2, 0.022, 0, 0, -0.42);
    box(this.body, armorDark, -0.1, 1.32, -0.15, 0.026, 0.2, 0.022, 0, 0, 0.42);

    // Faixa da cintura (lado esquerdo, atrás)
    box(this.body, cloth, 0.17, 0.86, -0.105, 0.14, 0.46, 0.032, 0.12, 0, 0.16);

    // ── Tiras do cachecol (substituem a capa na Fase 1) ──
    this.capePivot = new THREE.Group();
    this.capePivot.position.set(0.03, 1.57, -0.16);
    this.body.add(this.capePivot);
    box(this.capePivot, cloth, 0.06, -0.42, -0.01, 0.14, 0.84, 0.034, 0.04, 0, 0.06);
    box(this.capePivot, cloth, -0.1, -0.36, 0.005, 0.12, 0.72, 0.03, 0.1, 0, -0.08);
    box(this.capePivot, cloth, 0.17, -0.3, -0.02, 0.09, 0.6, 0.028, 0.02, 0, 0.2);
  }

  update(dt: number, time: number, f: RigFrame): void {
    // Base: postura de guarda + respiração/andar
    let armRx = GUARD[0];
    let armRz = GUARD[1];
    let armLx = GUARD[2];
    let armLz = GUARD[3];
    let bodyYaw = GUARD[4];
    let bodyPitch = GUARD[5];
    let rise = GUARD[6];
    let forearmRx = -0.78;
    let forearmLx = -0.5;
    let legLx = 0;
    let legRx = 0;
    let kneeLx = 0;
    let kneeRx = 0;
    let spinY = 0;
    let deadPitch = 0;
    let deadDrop = 0;

    const moving = clamp(f.speed / 5.4, 0, 1.5);
    this.moveBlend = damp(this.moveBlend, moving > 0.05 ? 1 : 0, 12, dt);
    if (moving > 0.05) this.walkPhase += dt * (4.6 + f.speed * 1.05);
    const mb = this.moveBlend;
    const swing = Math.sin(this.walkPhase);
    const stride = clamp(moving, 0, 1) * 0.72;
    const strideRun = clamp((moving - 1) * 0.7, 0, 0.3);

    if (f.state === 'attack' || f.state === 'skill') {
      const def = ATTACK_POSES[f.attackId ?? 'light-1'] ?? ATTACK_POSES['light-1'];
      const dur = Math.max(0.01, f.attackDuration ?? 0.45);
      const hu = clamp((f.attackHitStart ?? 0.13) / dur, 0.05, 0.95);
      const he = clamp((f.attackHitEnd ?? 0.23) / dur, hu + 0.02, 0.98);
      const u = clamp(f.stateTime / dur, 0, 1);
      const windT = hu * 0.85;
      const settleT = Math.min(0.97, he + (1 - he) * 0.4);

      if (u <= windT) {
        blendPose(GUARD, def.windup, smoothstep(0, windT, u), this.tmpPose);
      } else if (u <= he) {
        blendPose(def.windup, def.strike, smoothstep(windT, he, u), this.tmpPose);
      } else {
        // Pós-golpe: relaxa ~14% em direção à guarda e retorna suavemente
        const relax = 0.14 * smoothstep(he, settleT, u);
        for (let i = 0; i < 7; i++) this.poseA[i] = lerp(def.strike[i], GUARD[i], relax);
        blendPose(this.poseA, GUARD, smoothstep(settleT, 1, u), this.tmpPose);
      }

      armRx = this.tmpPose[0];
      armRz = this.tmpPose[1];
      armLx = this.tmpPose[2];
      armLz = this.tmpPose[3];
      bodyYaw = this.tmpPose[4];
      bodyPitch = this.tmpPose[5];
      rise = this.tmpPose[6];
      forearmRx = -0.55;
      forearmLx = -0.45;

      // Base de pernas em afastamento de golpe
      const lunge = Math.sin(Math.PI * clamp(u * 1.1, 0, 1));
      legLx = -0.38 * lunge;
      legRx = 0.34 * lunge;
      kneeLx = 0.42 * lunge;
      kneeRx = 0.22 * lunge;
    } else {
      // Ciclo de caminhada/corrida
      legLx = -swing * (stride + strideRun) * mb;
      legRx = swing * (stride + strideRun) * mb;
      kneeLx = Math.max(0, Math.sin(this.walkPhase - 1.1)) * (0.65 + strideRun) * mb;
      kneeRx = Math.max(0, -Math.sin(this.walkPhase - 1.1)) * (0.65 + strideRun) * mb;

      armRx = GUARD[0] + swing * 0.07 * mb;
      armRz = GUARD[1] + 0.03 * Math.sin(time * 1.7) * (1 - mb);
      armLx = GUARD[2] + swing * 0.42 * mb;
      armLz = GUARD[3] - 0.05 * mb;
      forearmRx = -0.78 + 0.05 * Math.sin(time * 1.9) * (1 - mb);
      forearmLx = -0.5 - Math.max(0, -swing) * 0.3 * mb;

      bodyYaw = GUARD[4] + swing * 0.05 * mb;
      bodyPitch = GUARD[5] + clamp(moving, 0, 1.3) * 0.085;
      rise = Math.abs(Math.cos(this.walkPhase)) * 0.032 * mb + Math.sin(time * 1.9) * 0.006 * (1 - mb);
    }

    if (f.state === 'dodge') {
      const t = clamp(f.dodgeT ?? 0, 0, 1);
      const s = Math.sin(Math.PI * t);
      const e = t * t * (3 - 2 * t);
      spinY = -TAU * e;
      rise = -0.26 * s;
      bodyPitch = 0.52 * s;
      bodyYaw = 0;
      legLx = -0.95 * s;
      legRx = 0.55 * s;
      kneeLx = 1.35 * s;
      kneeRx = 1.2 * s;
      armRx = -1.15;
      armRz = 0.5;
      armLx = -0.95;
      armLz = -0.5;
      forearmRx = -1.25;
      forearmLx = -1.15;
    } else if (f.state === 'hit') {
      const t = clamp(f.stateTime / 0.3, 0, 1);
      const s = Math.sin(Math.PI * t);
      bodyPitch = -0.24 * s;
      bodyYaw = 0.16 * s;
      rise = -0.04 * s;
      armRx = GUARD[0] + 0.3 * s;
      armRz = GUARD[1] + 0.35 * s;
      armLx = GUARD[2] - 0.2 * s;
      armLz = GUARD[3] - 0.3 * s;
      legLx = 0.25 * s;
      legRx = -0.2 * s;
      kneeLx = 0.25 * s;
    } else if (f.state === 'dead') {
      const t = clamp(f.deadT ?? 0, 0, 1);
      const e = 1 - (1 - t) * (1 - t);
      deadPitch = -1.45 * e;
      deadDrop = -0.12 * e;
      armRx = -0.5;
      armRz = 0.6;
      armLx = -0.4;
      armLz = -0.6;
      forearmRx = -0.5;
      forearmLx = -0.4;
      legLx = 0.25 * e;
      legRx = -0.2 * e;
      kneeLx = 0.35 * e;
      kneeRx = 0.2 * e;
    }

    // Aplica
    this.armR.rotation.x = armRx;
    this.armR.rotation.z = armRz;
    this.armL.rotation.x = armLx;
    this.armL.rotation.z = armLz;
    this.forearmR.rotation.x = forearmRx;
    this.forearmL.rotation.x = forearmLx;
    this.sword.rotation.x = 0.9;

    this.legL.rotation.x = legLx;
    this.legR.rotation.x = legRx;
    this.kneeL.rotation.x = kneeLx;
    this.kneeR.rotation.x = kneeRx;

    this.body.rotation.y = bodyYaw;
    this.body.rotation.x = bodyPitch + deadPitch;
    this.body.position.y = rise + deadDrop;
    this.spin.rotation.y = spinY;

    // Capa: inércia + balanço
    const capeFlow = 0.2 + clamp(moving, 0, 1.4) * 0.55;
    this.capePivot.rotation.x = capeFlow + Math.sin(time * 3.1 + this.walkPhase) * 0.06 + (f.state === 'dodge' ? 0.5 : 0);
    this.capePivot.rotation.z = Math.sin(time * 2.3) * 0.04 - bodyYaw * 0.35;

    // Pêndulo sutil no braço da espada quando parado
    if (f.state === 'idle' || f.state === 'move') {
      this.sword.rotation.z = Math.sin(time * 1.4) * 0.02;
    } else {
      this.sword.rotation.z = 0;
    }
  }

  setVisible(visible: boolean): void {
    this.root.visible = visible;
  }

  /** Posiciona o rig no mundo (pés em y). */
  place(x: number, y: number, z: number, yaw: number): void {
    this.root.position.set(x, y, z);
    this.root.rotation.y = yaw;
  }
}
