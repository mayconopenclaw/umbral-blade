import * as THREE from 'three';
import type { AttackDef } from '../config/combat';
import { clamp, lerp } from '../utils/math';

type FxKind = 'crescent' | 'ring' | 'pillar' | 'spark';

interface FxItem {
  obj: THREE.Object3D;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  geo: THREE.BufferGeometry;
  kind: FxKind;
  age: number;
  life: number;
  delay: number;
  baseOpacity: number;
  s0: number;
  s1: number;
  spin: number;
  baseYaw: number;
  height: number;
}

export interface CrescentOptions {
  color: number;
  /** Raio médio da lua crescente (m). */
  radius: number;
  /** Meia espessura máxima no centro do arco (m). */
  halfWidth: number;
  /** Meio ângulo do arco (radianos). */
  halfAngle: number;
  life?: number;
  strength?: number;
  spin?: number;
  tilt?: number;
  yawOffset?: number;
  height?: number;
  zOffset?: number;
}

/**
 * Geometria de lua crescente afilada com alfa por vértice (RGB + A):
 * espessa e brilhante no centro, afinando até sumir nas pontas e nas bordas.
 * É o "traço de lâmina" da Fase 1 — barato e legível sem shaders pesados.
 */
function makeCrescent(
  radius: number,
  halfWidth: number,
  halfAngle: number,
  segments = 28,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const rows = 3; // borda interna (alfa 0), centro (alfa 1), borda externa (alfa 0)
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const a = Math.PI / 2 - halfAngle + 2 * halfAngle * t;
    const envelope = Math.pow(Math.sin(Math.PI * t), 0.55);
    const w = halfWidth * envelope;
    const cs = Math.cos(a);
    const sn = Math.sin(a);
    const radii = [radius - w, radius, radius + w];
    const alphas = [0, envelope, 0];
    for (let k = 0; k < rows; k++) {
      positions.push(cs * radii[k], sn * radii[k], 0);
      colors.push(1, 1, 1, alphas[k]);
    }
  }
  for (let i = 0; i < segments; i++) {
    for (let k = 0; k < rows - 1; k++) {
      const a0 = i * rows + k;
      const a1 = a0 + 1;
      const b0 = (i + 1) * rows + k;
      const b1 = b0 + 1;
      indices.push(a0, b0, a1, a1, b0, b1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

/**
 * FX de combate da Fase 1: crescentes de corte, anéis de choque, pilar de
 * energia e faíscas — todos aditivos e descartáveis. A FASE 4 troca isso
 * por partículas/shader de verdade; aqui é o mínimo legível e barato.
 */
export class CombatFx {
  readonly group = new THREE.Group();
  private items: FxItem[] = [];

  constructor() {
    this.group.name = 'combat-fx';
  }

  private addItem(
    obj: THREE.Object3D,
    mesh: THREE.Mesh,
    mat: THREE.MeshBasicMaterial,
    geo: THREE.BufferGeometry,
    kind: FxKind,
    params: {
      life: number;
      delay?: number;
      baseOpacity: number;
      s0?: number;
      s1?: number;
      spin?: number;
      baseYaw?: number;
      height?: number;
    },
  ): void {
    this.group.add(obj);
    this.items.push({
      obj,
      mesh,
      mat,
      geo,
      kind,
      age: 0,
      life: params.life,
      delay: params.delay ?? 0,
      baseOpacity: params.baseOpacity,
      s0: params.s0 ?? 1,
      s1: params.s1 ?? 1,
      spin: params.spin ?? 0,
      baseYaw: params.baseYaw ?? 0,
      height: params.height ?? 1,
    });
  }

  private makeAdditive(color: number, opacity: number, vertexColors = false): THREE.MeshBasicMaterial {
    return new THREE.MeshBasicMaterial({
      fog: false,
      color,
      transparent: true,
      opacity,
      vertexColors,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  }

  /** Traço de lâmina (crescente afilado) à frente do atacante. */
  addCrescent(x: number, z: number, dirX: number, dirZ: number, o: CrescentOptions): void {
    const geo = makeCrescent(o.radius, o.halfWidth, o.halfAngle);
    const strength = o.strength ?? 0.95;
    const mat = this.makeAdditive(o.color, strength, true);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0, o.height ?? 1.18, o.zOffset ?? -0.72);
    mesh.rotation.z = o.tilt ?? 0;
    mesh.renderOrder = 5;

    const holder = new THREE.Group();
    holder.position.set(x, 0, z);
    const baseYaw = Math.atan2(-dirX, -dirZ) + (o.yawOffset ?? 0);
    holder.rotation.y = baseYaw;
    holder.add(mesh);

    this.addItem(holder, mesh, mat, geo, 'crescent', {
      life: o.life ?? 0.2,
      baseOpacity: strength,
      spin: o.spin ?? 0,
      baseYaw,
    });
  }

  private addRing(
    x: number,
    y: number,
    z: number,
    o: { color: number; s0: number; s1: number; life: number; baseOpacity: number; delay?: number },
  ): void {
    const geo = new THREE.RingGeometry(0.86, 1.0, 64);
    geo.rotateX(-Math.PI / 2);
    const mat = this.makeAdditive(o.color, o.baseOpacity);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 4;
    const holder = new THREE.Group();
    holder.position.set(x, y, z);
    holder.add(mesh);
    this.addItem(holder, mesh, mat, geo, 'ring', {
      life: o.life,
      delay: o.delay ?? 0,
      baseOpacity: o.baseOpacity,
      s0: o.s0,
      s1: o.s1,
    });
  }

  private addPillar(
    x: number,
    z: number,
    o: { color: number; height: number; life: number; baseOpacity: number; delay?: number },
  ): void {
    const geo = new THREE.CylinderGeometry(0.86, 1.12, 1, 28, 1, true);
    const mat = this.makeAdditive(o.color, o.baseOpacity);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 3;
    const holder = new THREE.Group();
    holder.position.set(x, 0, z);
    mesh.position.y = o.height * 0.5;
    holder.add(mesh);
    this.addItem(holder, mesh, mat, geo, 'pillar', {
      life: o.life,
      delay: o.delay ?? 0,
      baseOpacity: o.baseOpacity,
      height: o.height,
    });
  }

  spawnPlayerSlash(x: number, z: number, dirX: number, dirZ: number, def: AttackDef): void {
    const heavy = def.kind === 'heavy';
    const finisher = def.id === 'light-3';
    const color = heavy ? 0x7fe9ff : def.id === 'light-2' ? 0xb4e9ff : 0xdcf6ff;
    const radius = heavy ? 1.32 : finisher ? 1.24 : 1.12;
    const halfWidth = heavy ? 0.4 : finisher ? 0.34 : 0.28;
    const halfAngle = heavy ? 0.92 : finisher ? 0.82 : 0.95;
    const tilt = def.id === 'light-1' ? -0.7 : def.id === 'light-2' ? 0.7 : 0;
    const spin = def.id === 'light-1' ? 0.36 : def.id === 'light-2' ? -0.36 : 0;

    this.addCrescent(x, z, dirX, dirZ, {
      color,
      radius,
      halfWidth,
      halfAngle,
      life: heavy ? 0.28 : 0.2,
      strength: heavy ? 0.95 : 1,
      spin,
      tilt,
      height: heavy ? 1.14 : 1.18,
      zOffset: -0.72,
      yawOffset: 0.06,
    });

    if (heavy || finisher) {
      this.addCrescent(x, z, dirX, dirZ, {
        color: heavy ? 0x58d6ff : 0xff69df,
        radius: radius + 0.24,
        halfWidth: halfWidth * 0.6,
        halfAngle: halfAngle * 0.82,
        life: heavy ? 0.36 : 0.28,
        strength: 0.55,
        spin: -spin * 0.7,
        tilt: -tilt * 0.6,
        height: 1.24,
        zOffset: -0.62,
      });
    }
  }

  spawnEnemySlash(x: number, z: number, dirX: number, dirZ: number): void {
    this.addCrescent(x, z, dirX, dirZ, {
      color: 0xff4fd8,
      radius: 1.02,
      halfWidth: 0.3,
      halfAngle: 0.86,
      life: 0.24,
      strength: 0.8,
      spin: -0.34,
      tilt: -0.58,
      height: 1.3,
      zOffset: -0.64,
    });
  }

  spawnHitSpark(x: number, y: number, z: number, color = 0xe6f8ff): void {
    this.addRing(x, y, z, {
      color,
      s0: 0.12,
      s1: 0.95,
      life: 0.2,
      baseOpacity: 0.9,
    });
  }

  spawnSpiritBurst(x: number, z: number): void {
    this.addRing(x, 0.06, z, { color: 0x7df0ff, s0: 0.5, s1: 5.7, life: 0.42, baseOpacity: 0.95 });
    this.addRing(x, 0.08, z, { color: 0xff5fdc, s0: 0.3, s1: 4.7, life: 0.52, baseOpacity: 0.8, delay: 0.05 });
    this.addRing(x, 0.1, z, { color: 0xbff7ff, s0: 0.2, s1: 3.0, life: 0.3, baseOpacity: 0.7, delay: 0.02 });
    this.addPillar(x, z, { color: 0x74e9ff, height: 6.2, life: 0.36, baseOpacity: 0.42 });
    this.addPillar(x, z, { color: 0xff5fdc, height: 4.4, life: 0.46, baseOpacity: 0.28, delay: 0.05 });
  }

  update(dt: number): void {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.age += dt;
      if (it.age < it.delay) {
        it.obj.visible = false;
        continue;
      }
      it.obj.visible = true;
      const p = clamp((it.age - it.delay) / it.life, 0, 1);
      const e = 1 - Math.pow(1 - p, 3);

      if (it.kind === 'crescent') {
        const s = lerp(0.82, 1.12, e);
        it.obj.scale.setScalar(s);
        it.obj.rotation.y = it.baseYaw + it.spin * p;
        it.mat.opacity = it.baseOpacity * Math.pow(1 - p, 1.4);
      } else if (it.kind === 'ring' || it.kind === 'spark') {
        const s = lerp(it.s0, it.s1, e);
        it.obj.scale.set(s, 1, s);
        it.mat.opacity = it.baseOpacity * Math.pow(1 - p, 1.35);
      } else {
        const sy = lerp(0.16, 1, e);
        it.obj.scale.set(lerp(1.06, 0.7, p), sy, lerp(1.06, 0.7, p));
        it.mesh.position.y = it.height * 0.5 * sy;
        it.mat.opacity = it.baseOpacity * Math.pow(1 - p, 1.25);
      }

      if (p >= 1) this.removeAt(i);
    }
  }

  private removeAt(index: number): void {
    const it = this.items[index];
    this.group.remove(it.obj);
    it.geo.dispose();
    it.mat.dispose();
    this.items.splice(index, 1);
  }

  clear(): void {
    for (let i = this.items.length - 1; i >= 0; i--) this.removeAt(i);
  }
}
