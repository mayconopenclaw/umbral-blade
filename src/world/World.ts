import * as THREE from 'three';
import { CollisionWorld } from '../physics/CollisionWorld';
import type { PuddleSpot } from '../fx/Puddles';
import type { ShaftSpec } from '../fx/LightShafts';
import { buildCity } from './CityZone';
import { ARENA_CENTER, buildSpirit } from './SpiritZone';

export type ZoneId = 'city' | 'spirit';

export interface ZoneDef {
  id: ZoneId;
  name: string;
  spawn: THREE.Vector3;
  spawnYaw: number;
  clamp: (pos: THREE.Vector3) => void;
  groundAt: (x: number, z: number) => number;
}

export interface PortalDef {
  id: string;
  zone: ZoneId;
  label: string;
  prompt: string;
  /** Ponto de referência (centro do arco) para o prompt de interação. */
  position: THREE.Vector3;
  radius: number;
  targetZone: ZoneId;
  targetSpawn: THREE.Vector3;
  targetYaw: number;
}

export interface PortalDiscAnim {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  baseOpacity: number;
  speed: number;
  pulse: number;
  phase: number;
}

export interface PortalAnim {
  ring: THREE.Mesh;
  inner: THREE.Mesh;
  ringMat: THREE.MeshStandardMaterial;
  discs: PortalDiscAnim[];
  light: THREE.PointLight;
  baseIntensity: number;
  phase: number;
}

export interface Floater {
  obj: THREE.Object3D;
  baseY: number;
  amp: number;
  speed: number;
  phase: number;
  spin: number;
  baseX?: number;
  baseZ?: number;
}

export interface EnemySpawn {
  zone: ZoneId;
  x: number;
  z: number;
  name: string;
}

export interface WorldCtx {
  group: THREE.Group;
  collision: CollisionWorld;
  portalAnims: PortalAnim[];
  floaters: Floater[];
  enemySpawns: EnemySpawn[];
  /** FASE 4 — locais de poças e especificações de luz volumétrica. */
  puddles: PuddleSpot[];
  shafts: ShaftSpec[];
}

const CITY_Z_MIN = -46.4;
const CITY_Z_MAX = 30.2;
const CITY_X_MAX = 12.2;

/**
 * Mundo da Fase 1 (blockout): cidade em ruínas + dimensão espiritual,
 * ligadas por portais. Geometria 100% procedural, sem assets externos.
 */
export class World {
  readonly group = new THREE.Group();
  readonly collision = new CollisionWorld();
  readonly city: ZoneDef;
  readonly spirit: ZoneDef;
  readonly portals: PortalDef[];
  readonly enemySpawns: EnemySpawn[] = [];
  /** FASE 4 — poças e feixes de luz coletados das zonas (o WeatherFx constrói). */
  readonly puddleSpots: PuddleSpot[] = [];
  readonly shaftSpecs: ShaftSpec[] = [];

  private readonly portalAnims: PortalAnim[] = [];
  private readonly floaters: Floater[] = [];

  constructor(scene: THREE.Scene) {
    this.group.name = 'world';
    scene.add(this.group);

    this.city = {
      id: 'city',
      name: 'Setor 7 — Rua das Cinzas',
      spawn: new THREE.Vector3(0, 0, 26),
      spawnYaw: Math.PI,
      clamp: (pos) => {
        pos.x = Math.max(-CITY_X_MAX, Math.min(CITY_X_MAX, pos.x));
        pos.z = Math.max(CITY_Z_MIN, Math.min(CITY_Z_MAX, pos.z));
      },
      groundAt: (x, z) => {
        const ax = Math.abs(x);
        // Calçadas elevadas em 0,14 m (topo do slab)
        if (ax > 6.1 && ax < 9.62 && z > -34 && z < 30.2) return 0.14;
        return 0;
      },
    };

    this.spirit = {
      id: 'spirit',
      name: 'Dimensão Espiritual — Arena do Umbral',
      spawn: new THREE.Vector3(ARENA_CENTER.x, 0, ARENA_CENTER.z + 12.5),
      spawnYaw: Math.PI,
      clamp: (pos) => {
        const dx = pos.x - ARENA_CENTER.x;
        const dz = pos.z - ARENA_CENTER.z;
        const r = Math.hypot(dx, dz);
        const maxR = 18.6;
        if (r > maxR) {
          pos.x = ARENA_CENTER.x + (dx / r) * maxR;
          pos.z = ARENA_CENTER.z + (dz / r) * maxR;
        }
      },
      groundAt: () => 0,
    };

    const ctx: WorldCtx = {
      group: this.group,
      collision: this.collision,
      portalAnims: this.portalAnims,
      floaters: this.floaters,
      puddles: this.puddleSpots,
      shafts: this.shaftSpecs,
      enemySpawns: [
        { zone: 'city', x: 1.6, z: 9, name: 'Guerreiro Sombrio' },
        { zone: 'city', x: -2.4, z: 0, name: 'Guerreiro Sombrio' },
        { zone: 'city', x: 0.2, z: -12, name: 'Sentinela do Umbral' },
        { zone: 'city', x: 2.4, z: -21, name: 'Guerreiro Sombrio' },
        { zone: 'city', x: -2.8, z: -29, name: 'Sentinela do Umbral' },
        { zone: 'spirit', x: 115, z: -99, name: 'Arauto do Umbral' },
        { zone: 'spirit', x: 125, z: -100, name: 'Guerreiro Sombrio' },
        { zone: 'spirit', x: 120, z: -107, name: 'Arauto do Umbral' },
      ],
    };

    buildCity(ctx);
    buildSpirit(ctx);
    this.enemySpawns.push(...ctx.enemySpawns);

    this.portals = [
      {
        id: 'portal-city',
        zone: 'city',
        label: 'Portal do Umbral',
        prompt: 'Atravessar o portal',
        position: new THREE.Vector3(0, 1.8, -45.35),
        radius: 2.7,
        targetZone: 'spirit',
        targetSpawn: this.spirit.spawn.clone(),
        targetYaw: Math.PI,
      },
      {
        id: 'portal-spirit',
        zone: 'spirit',
        label: 'Portal de Retorno',
        prompt: 'Retornar à cidade',
        position: new THREE.Vector3(ARENA_CENTER.x, 1.8, ARENA_CENTER.z + 19.3),
        radius: 2.7,
        targetZone: 'city',
        targetSpawn: new THREE.Vector3(0, 0, -40.0),
        targetYaw: 0,
      },
    ];
  }

  getZone(id: ZoneId): ZoneDef {
    return id === 'city' ? this.city : this.spirit;
  }

  /** Portal interativo mais próximo dentro do raio (mesma zona). */
  findPortal(pos: THREE.Vector3, zone: ZoneId): PortalDef | null {
    let best: PortalDef | null = null;
    let bestDist = Infinity;
    for (const portal of this.portals) {
      if (portal.zone !== zone) continue;
      const dist = Math.hypot(pos.x - portal.position.x, pos.z - portal.position.z);
      if (dist <= portal.radius && dist < bestDist) {
        best = portal;
        bestDist = dist;
      }
    }
    return best;
  }

  buildDebugGroup(): THREE.Group {
    return this.collision.buildDebugGroup();
  }

  update(dt: number, time: number): void {
    for (let i = 0; i < this.portalAnims.length; i++) {
      const p = this.portalAnims[i];
      p.ring.rotation.z = time * 0.2 + p.phase;
      p.inner.rotation.z = -time * 0.55 + p.phase;
      const pulse = Math.sin(time * 2.1 + p.phase);
      p.ringMat.emissiveIntensity = 2.1 + 0.6 * pulse;
      p.light.intensity = p.baseIntensity * (0.86 + 0.18 * pulse);
      for (let d = 0; d < p.discs.length; d++) {
        const disc = p.discs[d];
        disc.mesh.rotation.z = time * disc.speed + disc.phase;
        disc.mat.opacity =
          disc.baseOpacity * (1 + disc.pulse * Math.sin(time * (1.4 + Math.abs(disc.speed)) + disc.phase));
      }
    }

    for (let i = 0; i < this.floaters.length; i++) {
      const f = this.floaters[i];
      f.obj.position.y = f.baseY + Math.sin(time * f.speed + f.phase) * f.amp;
      f.obj.rotation.y += dt * f.spin;
      f.obj.rotation.x += dt * f.spin * 0.35;
    }
  }
}
