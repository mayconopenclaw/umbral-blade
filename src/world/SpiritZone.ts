import * as THREE from 'three';
import { materials as M } from '../materials/ProceduralMaterials';
import { mulberry32 } from '../utils/math';
import { addBox, cachedCylinderGeometry, instanced, UNIT_BOX, type InstanceXf } from './primitives';
import { buildPortal } from './Portal';
import type { WorldCtx } from './World';

export const ARENA_CENTER = new THREE.Vector3(120, 0, -100);
export const ARENA_RADIUS = 21;

/** Dimensão Espiritual — arena circular de ruínas com obelisco. */
export function buildSpirit(ctx: WorldCtx): void {
  const g = new THREE.Group();
  g.name = 'spirit';
  ctx.group.add(g);
  const col = ctx.collision;
  const rng = mulberry32(7741);
  const C = ARENA_CENTER;

  // ── Piso circular ───────────────────────────────────────
  // Base (borda) + disco superior com UV planar em metros (textura PBR na
  // escala correta; um CylinderGeometry comum esticaria a textura nos 42 m).
  const floorBase = new THREE.Mesh(
    new THREE.CylinderGeometry(ARENA_RADIUS, ARENA_RADIUS + 0.6, 0.6, 72),
    M.arenaFloorTrim,
  );
  floorBase.position.set(C.x, -0.3, C.z);
  floorBase.receiveShadow = true;
  g.add(floorBase);

  const floorGeo = new THREE.CircleGeometry(ARENA_RADIUS, 96);
  floorGeo.rotateX(-Math.PI / 2);
  {
    const uv = floorGeo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, (uv.getX(i) - 0.5) * ARENA_RADIUS * 2, (uv.getY(i) - 0.5) * ARENA_RADIUS * 2);
    }
    uv.needsUpdate = true;
  }
  const floor = new THREE.Mesh(floorGeo, M.arenaFloor);
  floor.position.set(C.x, 0.001, C.z);
  floor.receiveShadow = true;
  g.add(floor);

  // Anéis e raias rúnicas no piso
  const makeRing = (inner: number, outer: number, mat: THREE.Material, y: number): THREE.Mesh => {
    const ring = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 80), mat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(C.x, y, C.z);
    ring.receiveShadow = false;
    g.add(ring);
    return ring;
  };
  makeRing(20.1, 20.62, M.arenaRuneDim, 0.013);
  makeRing(11.35, 11.62, M.arenaRuneDim, 0.013);
  makeRing(4.55, 4.78, M.arenaRuneDim, 0.013);
  makeRing(15.4, 15.5, M.arenaFloorTrim, 0.013);

  const rays: InstanceXf[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + Math.PI / 8;
    rays.push({
      x: C.x + Math.sin(a) * 7.6,
      y: 0.013,
      z: C.z + Math.cos(a) * 7.6,
      sx: 0.1,
      sy: 0.012,
      sz: 5.6,
      ry: a,
    });
  }
  instanced(g, UNIT_BOX, M.arenaRuneDim, rays, { cast: false, receive: false });

  // ── Pilares ao redor ────────────────────────────────────
  const pillarMat = M.arenaStone;
  const brokenIdx = new Set([3, 6]);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + Math.PI / 8;
    const px = C.x + Math.sin(a) * 14.6;
    const pz = C.z + Math.cos(a) * 14.6;
    if (brokenIdx.has(i)) {
      // Pilar tombado
      const len = 5.2;
      const fallen = new THREE.Mesh(cachedCylinderGeometry(0.78, 0.86, len, 12), pillarMat);
      fallen.rotation.z = Math.PI / 2;
      fallen.rotation.y = a + 0.35;
      fallen.position.set(C.x + Math.sin(a) * 13.2, 0.8, C.z + Math.cos(a) * 13.2);
      fallen.castShadow = true;
      fallen.receiveShadow = true;
      g.add(fallen);
      const dir = a + 0.35;
      const cs = Math.abs(Math.cos(dir));
      const sn = Math.abs(Math.sin(dir));
      col.addBox(fallen.position.x, fallen.position.z, len * cs + 1.7 * sn, len * sn + 1.7 * cs, 1.3, 'pilar-caido');
      continue;
    }
    const h = 4.6 + rng() * 3.4;
    const pillar = new THREE.Mesh(cachedCylinderGeometry(0.8, 0.94, h, 12), pillarMat);
    pillar.position.set(px, h / 2, pz);
    pillar.rotation.y = rng() * Math.PI * 2;
    pillar.castShadow = true;
    pillar.receiveShadow = true;
    g.add(pillar);
    // Capitel quebrado
    addBox(g, M.arenaStone, px, h + 0.16, pz, 2.05, 0.36, 2.05, {
      ry: rng() * Math.PI,
      rx: (rng() - 0.5) * 0.16,
      rz: (rng() - 0.5) * 0.16,
      uvShift: [rng() * 9, rng() * 9],
    });
    col.addBox(px, pz, 1.6, 1.6, h, 'pilar');
  }

  // Tambores de coluna baixos junto às paredes
  for (let i = 0; i < 6; i++) {
    const a = rng() * Math.PI * 2;
    const r = 16.4 + rng() * 1.2;
    const px = C.x + Math.sin(a) * r;
    const pz = C.z + Math.cos(a) * r;
    const h = 0.9 + rng() * 1.1;
    const drum = new THREE.Mesh(cachedCylinderGeometry(0.62, 0.7, h, 10), pillarMat);
    drum.position.set(px, h / 2, pz);
    drum.rotation.y = rng() * Math.PI;
    drum.castShadow = true;
    drum.receiveShadow = true;
    g.add(drum);
    col.addBox(px, pz, 1.35, 1.35, h, 'tambor');
  }

  // ── Muralha circular em ruínas ──────────────────────────
  const WALL_R = 20.3;
  const SEGMENTS = 24;
  for (let i = 0; i < SEGMENTS; i++) {
    // i = 0 é o vão sul, onde o portal de retorno fica embutido
    if (i === 0 || i === 7 || i === 16 || i === 19) continue;
    const a = (i / SEGMENTS) * Math.PI * 2;
    const px = C.x + Math.sin(a) * WALL_R;
    const pz = C.z + Math.cos(a) * WALL_R;
    const h = 2.7 + rng() * 2.9;
    const segLen = (Math.PI * 2 * WALL_R) / SEGMENTS - 0.35;
    // Comprimento tangencial em X local (a rotação ry = a alinha o X local
    // à tangente). Cada segmento é uma caixa própria com UVs em metros para a
    // pedra PBR não esticar; 20 segmentos = 20 draw calls (barato).
    addBox(g, M.arenaStone, px, h / 2, pz, segLen, h, 1.5, {
      ry: a,
      uvShift: [rng() * 9, rng() * 9],
    });
    const cs = Math.abs(Math.cos(a));
    const sn = Math.abs(Math.sin(a));
    col.addBox(px, pz, segLen * cs + 1.5 * sn, segLen * sn + 1.5 * cs, h, 'muralha');
  }

  // Parede de fundo atrás do portal de retorno
  addBox(g, M.arenaStone, C.x, 3.1, C.z + WALL_R + 0.2, 7.6, 6.4, 1.1);
  col.addBox(C.x, C.z + WALL_R + 0.2, 7.6, 1.1, 6.4, 'muralha');

  // ── Obelisco central ────────────────────────────────────
  addBox(g, M.arenaStone, C.x, 0.55, C.z, 3.9, 1.1, 3.9);
  addBox(g, M.arenaFloorTrim, C.x, 1.38, C.z, 2.7, 0.56, 2.7);
  // Inlay rúnico no degrau superior
  const inlay = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.24, 32), M.arenaRuneDim);
  inlay.rotation.x = -Math.PI / 2;
  inlay.position.set(C.x, 1.665, C.z);
  g.add(inlay);

  const obeliskMat = M.make('obeliskFacet', {
    set: 'stone',
    color: 0x55536e,
    roughness: 0.85,
    flatShading: true,
  });
  const shaft = new THREE.Mesh(cachedCylinderGeometry(0.42, 1.05, 5.5, 4), obeliskMat);
  shaft.rotation.y = Math.PI / 4;
  shaft.position.set(C.x, 1.66 + 2.75, C.z);
  shaft.castShadow = true;
  shaft.receiveShadow = true;
  g.add(shaft);

  // Veios luminosos nas quatro faces (metade inferior do obelisco)
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    addBox(g, M.obeliskCore, C.x + Math.sin(a) * 0.68, 2.85, C.z + Math.cos(a) * 0.68, 0.1, 1.9, 0.055, {
      ry: a,
      cast: false,
      receive: false,
    });
  }
  col.addBox(C.x, C.z, 4.0, 4.0, 5.0, 'obelisco');

  // Fragmentos flutuantes ao redor do topo
  const shardMat = (M.obeliskCore as THREE.MeshStandardMaterial).clone();
  shardMat.name = 'shard-core';
  // FASE 4 — translucidez nos cristais (contraluz atravessa o fragmento)
  M.applySss(shardMat, { color: 0xff4fd8, strength: 1.4, power: 1.8, rim: 0.5 });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.4;
    const r = 1.7 + rng() * 1.2;
    const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.22 + rng() * 0.2, 0), shardMat);
    const baseY = 6.0 + rng() * 2.0;
    shard.position.set(C.x + Math.sin(a) * r, baseY, C.z + Math.cos(a) * r);
    shard.castShadow = false;
    g.add(shard);
    ctx.floaters.push({
      obj: shard,
      baseY,
      amp: 0.35 + rng() * 0.3,
      speed: 0.7 + rng() * 0.6,
      phase: rng() * Math.PI * 2,
      spin: 0.3 + rng() * 0.5,
      baseX: shard.position.x,
      baseZ: shard.position.z,
    });
  }

  // ── Rochas flutuantes no vazio (silhuetas de fundo) ─────
  const rocks: InstanceXf[] = [];
  for (let i = 0; i < 14; i++) {
    const a = rng() * Math.PI * 2;
    const r = 24 + rng() * 9;
    const s = 0.9 + rng() * 2.4;
    rocks.push({
      x: C.x + Math.sin(a) * r,
      y: 6 + rng() * 12,
      z: C.z + Math.cos(a) * r,
      sx: s,
      sy: s * (0.6 + rng() * 0.6),
      sz: s,
      rx: rng() * 2,
      ry: rng() * 2,
      rz: rng() * 2,
    });
  }
  instanced(g, new THREE.IcosahedronGeometry(1, 0), M.concreteDark, rocks, { cast: false, receive: true });

  // ── Portal de retorno (embutido no vão sul da muralha) ──
  buildPortal(ctx, { x: C.x, z: C.z + 19.3, lightColor: 0x52e8ff, lightIntensity: 24 });

  // ── FASE 4: poças e feixes de luz volumétrica ───────────
  for (let i = 0; i < 7; i++) {
    const a = rng() * Math.PI * 2;
    const r = 5.2 + rng() * 10.6;
    ctx.puddles.push({
      x: C.x + Math.sin(a) * r,
      z: C.z + Math.cos(a) * r,
      sx: 1.8 + rng() * 1.6,
      sz: 1.3 + rng() * 1.2,
      ry: rng() * 3,
    });
  }
  ctx.shafts.push({
    kind: 'beam',
    x: C.x,
    y: 2.2,
    z: C.z + 19.3,
    height: 8.5,
    radius: 1.15,
    color: 0x54e6ff,
    strength: 0.42,
    seed: 0.3,
  });
  ctx.shafts.push({
    kind: 'beam',
    x: C.x,
    y: 6.8,
    z: C.z,
    height: 9.0,
    radius: 1.1,
    color: 0xff58d8,
    strength: 0.36,
    seed: 0.72,
  });
}
