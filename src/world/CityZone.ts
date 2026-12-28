import * as THREE from 'three';
import { materials as M } from '../materials/ProceduralMaterials';
import { mulberry32 } from '../utils/math';
import { addBox, instanced, UNIT_BOX, UNIT_CYL, type InstanceXf } from './primitives';
import { buildPortal } from './Portal';
import type { WorldCtx } from './World';

const FACADE_MATS = () => [M.buildingA, M.buildingB, M.buildingC, M.buildingD, M.buildingE];

/** Rua das Cinzas — corredor urbano em ruínas + praça do portal. */
export function buildCity(ctx: WorldCtx): void {
  const g = new THREE.Group();
  g.name = 'city';
  ctx.group.add(g);
  const col = ctx.collision;
  const rng = mulberry32(20261021);
  const facades = FACADE_MATS();

  // ── Piso ────────────────────────────────────────────────
  // Asfalto (z de 31 a -34)
  addBox(g, M.asphalt, 0, -0.1, -1.5, 12.2, 0.2, 65, { cast: false });
  // Praça do portal (z de -34 a -47.5)
  addBox(g, M.asphaltDark, 0, -0.1, -40.75, 27.4, 0.2, 13.5, { cast: false });
  // Calçadas elevadas (topo em y = 0.14)
  for (const side of [-1, 1]) {
    addBox(g, M.sidewalk, side * 7.78, 0, -1.9, 3.56, 0.28, 64.2, { cast: false });
    addBox(g, M.curb, side * 6.06, 0.02, -1.9, 0.16, 0.32, 64.2, { cast: false });
  }

  // ── Faixas viárias ──────────────────────────────────────
  const dashes: InstanceXf[] = [];
  for (let z = 28; z > -33; z -= 5.4) dashes.push({ x: 0, y: 0.008, z, sx: 0.16, sy: 0.012, sz: 2.3 });
  instanced(g, UNIT_BOX, M.roadLine, dashes, { cast: false, receive: false });

  const crosswalk: InstanceXf[] = [];
  for (let i = 0; i < 7; i++) {
    crosswalk.push({ x: -4.8 + i * 1.6, y: 0.008, z: 23.8, sx: 0.62, sy: 0.012, sz: 3.0 });
  }
  instanced(g, UNIT_BOX, M.roadLine, crosswalk, { cast: false, receive: false });

  for (const side of [-1, 1]) {
    addBox(g, M.roadLine, side * 5.68, 0.006, -1.9, 0.12, 0.012, 62.4, { cast: false, receive: false });
  }

  // ── Prédios ─────────────────────────────────────────────
  const darkWindows: InstanceXf[] = [];
  const litWindows: InstanceXf[] = [];
  const warmWindows: InstanceXf[] = [];
  const shutters: InstanceXf[] = [];
  const shuttersLight: InstanceXf[] = [];
  const acUnits: InstanceXf[] = [];
  const signCyan: InstanceXf[] = [];
  const signMagenta: InstanceXf[] = [];

  const buildSegment = (side: number, zCenter: number, len: number): void => {
    const depth = 9 + rng() * 4.2;
    const height = [9.5, 12.8, 16.2, 19.5, 23.5, 27][Math.floor(rng() * 6)] + (rng() - 0.5) * 1.4;
    const cx = side * (9.5 + depth / 2);
    const bodyMat = facades[Math.floor(rng() * facades.length)];

    addBox(g, bodyMat, cx, height / 2, zCenter, depth, height, len - 0.2, {
      uvShift: [rng() * 7.5, rng() * 7.5],
    });
    // Faixa de térreo
    addBox(g, M.facadeBase, side * 9.44, 1.45, zCenter, 0.16, 2.9, len - 0.4, { cast: false });
    // Laje de cobertura
    addBox(g, M.concreteDark, cx, height + 0.16, zCenter, depth + 0.36, 0.32, len - 0.08);

    // Caixa d'água / climatizador no topo
    if (rng() < 0.8) {
      const tx = cx + (rng() - 0.5) * depth * 0.4;
      const tz = zCenter + (rng() - 0.5) * len * 0.4;
      addBox(g, M.metalDark, tx, height + 1.2, tz, 1.9, 1.7, 1.9);
      addBox(g, M.metal, tx, height + 2.15, tz, 2.05, 0.18, 2.05);
      if (rng() < 0.5) addBox(g, M.metalDark, tx + 1.9, height + 0.85, tz - 1.2, 1.0, 0.9, 0.8);
    }

    // Janelas dos andares superiores
    const rows = Math.floor((height - 4.4) / 2.75);
    const cols = Math.max(1, Math.floor((len - 1.0) / 2.2));
    for (let r = 0; r < rows; r++) {
      const y = 4.7 + r * 2.75;
      if (y > height - 1.05) break;
      for (let c = 0; c < cols; c++) {
        const z = zCenter - len / 2 + (c + 0.5) * (len / cols);
        const roll = rng();
        const item: InstanceXf = { x: side * 9.42, y, z, sx: 0.1, sy: 1.45, sz: 1.05 };
        if (roll < 0.15) litWindows.push(item);
        else if (roll < 0.23) warmWindows.push(item);
        else darkWindows.push(item);
        if (rng() < 0.13) {
          acUnits.push({ x: side * 9.18, y: y - 0.58, z: z + 0.42, sx: 0.36, sy: 0.46, sz: 0.72 });
        }
      }
    }

    // Térreo: portões metálicos + letreiros
    const bays = Math.max(1, Math.floor((len - 1.2) / 2.7));
    for (let b = 0; b < bays; b++) {
      const z = zCenter - len / 2 + (b + 0.5) * (len / bays);
      (rng() < 0.34 ? shuttersLight : shutters).push({ x: side * 9.4, y: 1.25, z, sx: 0.12, sy: 2.15, sz: 1.9 });
      if (rng() < 0.38) {
        const sign: InstanceXf = { x: side * 9.34, y: 2.66, z, sx: 0.08, sy: 0.24, sz: 1.5 };
        (rng() < 0.55 ? signCyan : signMagenta).push(sign);
      }
    }

    col.addBox(cx, zCenter, depth, len - 0.2, height, 'predio');
  };

  const fillRow = (side: number, zTop: number, zBottom: number): void => {
    const range = zTop - zBottom;
    const n = Math.max(1, Math.round(range / 9.2));
    const weights: number[] = [];
    let total = 0;
    for (let i = 0; i < n; i++) {
      const w = 0.75 + rng() * 0.5;
      weights.push(w);
      total += w;
    }
    let z = zTop;
    for (const w of weights) {
      const len = (range * w) / total;
      buildSegment(side, z - len / 2, len);
      z -= len;
    }
  };

  fillRow(-1, 30, -33.6);
  fillRow(1, 30, -13.8);
  // Vão do beco à direita: z de -13.8 a -18.2
  fillRow(1, -18.2, -33.6);

  // Instâncias de janelas / vãos
  instanced(g, UNIT_BOX, M.windowDark, darkWindows, { cast: false, receive: false });
  instanced(g, UNIT_BOX, M.windowLit, litWindows, { cast: false, receive: false });
  instanced(g, UNIT_BOX, M.windowWarm, warmWindows, { cast: false, receive: false });
  instanced(g, UNIT_BOX, M.metalDark, shutters, { cast: false, receive: true });
  instanced(g, UNIT_BOX, M.metal, shuttersLight, { cast: false, receive: true });
  instanced(g, UNIT_BOX, M.metal, acUnits, { cast: false, receive: false });
  instanced(g, UNIT_BOX, M.signCyan, signCyan, { cast: false, receive: false });
  instanced(g, UNIT_BOX, M.alleySign, signMagenta, { cast: false, receive: false });

  // ── Beco (à direita, z ≈ -16) ───────────────────────────
  addBox(g, M.asphaltDark, 14.95, -0.1, -16, 10.9, 0.2, 4.4, { cast: false });
  // Parede de fundo do beco
  addBox(g, M.buildingC, 20.6, 5.5, -16, 1.0, 11, 4.6);
  col.addBox(20.6, -16, 1.0, 4.6, 11, 'beco-fundo');
  // Letreiros do beco
  addBox(g, M.alleySign, 14.2, 2.95, -13.91, 2.7, 0.52, 0.08, { cast: false, receive: false });
  addBox(g, M.windowLit, 20.04, 3.5, -16, 0.08, 0.62, 2.7, { cast: false, receive: false });
  addBox(g, M.metalDark, 20.02, 5.6, -16, 0.1, 0.34, 3.6, { cast: false, receive: false });
  // Entulho no beco
  addBox(g, M.metalDark, 18.7, 0.58, -17.3, 1.5, 1.16, 2.3, { ry: 0.08 });
  col.addBox(18.7, -17.3, 1.7, 2.4, 1.2, 'caçamba');
  addBox(g, M.concrete, 11.4, 0.42, -14.55, 0.84, 0.84, 0.84, { ry: 0.2 });
  addBox(g, M.concreteDark, 11.35, 1.25, -14.6, 0.8, 0.8, 0.8, { ry: -0.3 });
  addBox(g, M.concreteDark, 12.35, 0.36, -15.35, 0.72, 0.72, 0.72, { ry: 0.55 });
  col.addBox(11.6, -14.9, 2.1, 1.6, 1.7, 'caixas');

  // ── Postes de luz ───────────────────────────────────────
  const poles: InstanceXf[] = [];
  const arms: InstanceXf[] = [];
  const heads: InstanceXf[] = [];
  for (const side of [-1, 1]) {
    for (const z of [25, 13, 1, -11, -23]) {
      const px = side * 6.72;
      poles.push({ x: px, y: 0.14 + 2.6, z, sx: 0.085, sy: 5.2, sz: 0.085 });
      arms.push({ x: side * 6.24, y: 5.12, z, sx: 0.96, sy: 0.1, sz: 0.16 });
      heads.push({ x: side * 5.98, y: 5.0, z, sx: 0.58, sy: 0.16, sz: 0.34 });
      col.addBox(px, z, 0.3, 0.3, 5, 'poste');
      // FASE 4 — cone de luz volumétrica sob cada luminária
      ctx.shafts.push({
        kind: 'cone',
        x: side * 5.98,
        y: 4.94,
        z,
        height: 4.8,
        radius: 1.85,
        color: 0xcfe0ff,
        strength: 0.82,
        seed: rng(),
      });
    }
  }
  instanced(g, UNIT_CYL, M.lampPole, poles);
  instanced(g, UNIT_BOX, M.lampPole, arms, { cast: false });
  instanced(g, UNIT_BOX, M.lampHead, heads, { cast: false, receive: false });

  // ── Carros abandonados ──────────────────────────────────
  const addCar = (x: number, z: number, ry: number, bodyMat: THREE.Material): void => {
    const car = new THREE.Group();
    car.position.set(x, 0, z);
    car.rotation.y = ry;
    g.add(car);
    addBox(car, bodyMat, 0, 0.68, 0, 1.96, 0.5, 4.35);
    addBox(car, M.metalDark, 0, 0.36, 0, 1.86, 0.26, 4.2);
    addBox(car, M.carGlass, 0, 1.16, -0.22, 1.72, 0.5, 2.2);
    addBox(car, bodyMat, 0, 1.44, -0.22, 1.68, 0.12, 2.05);
    addBox(car, bodyMat, 0, 0.95, 1.52, 1.82, 0.14, 1.1);
    addBox(car, M.metalDark, 0, 0.5, 2.2, 1.9, 0.22, 0.16);
    addBox(car, M.metalDark, 0, 0.5, -2.2, 1.9, 0.22, 0.16);
    for (const wx of [-0.9, 0.9]) {
      for (const wz of [1.38, -1.38]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.26, 14), M.tire);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(wx, 0.34, wz);
        wheel.castShadow = true;
        car.add(wheel);
      }
    }
    // Lanternas traseiras (magenta) e faróis (azul-claro)
    for (const lx of [-0.65, 0.65]) {
      addBox(car, M.portalRune, lx, 0.8, -2.19, 0.34, 0.12, 0.05, { cast: false, receive: false });
      addBox(car, M.lampHead, lx, 0.8, 2.19, 0.34, 0.12, 0.05, { cast: false, receive: false });
    }
    const c = Math.abs(Math.cos(ry));
    const s = Math.abs(Math.sin(ry));
    col.addBox(x, z, 2.05 * c + 4.45 * s, 4.45 * c + 2.05 * s, 1.6, 'carro');
  };

  addCar(3.45, 14.5, 0.14, M.carGrey);
  addCar(-3.5, -6.2, -0.16, M.carBlue);
  addCar(3.2, -25.2, 0.36, M.carRed);
  addCar(-8.6, -39.2, 1.12, M.carGrey);

  // ── Pilha de ruínas (prédio desabado) ───────────────────
  addBox(g, M.concrete, -7.5, 0.36, -28.6, 4.0, 0.62, 3.4, { rx: 0.07, rz: 0.05 });
  addBox(g, M.concreteDark, -8.15, 1.02, -28.3, 3.1, 0.52, 2.5, { rx: -0.16, rz: 0.21 });
  addBox(g, M.concrete, -6.85, 1.72, -28.95, 2.3, 0.46, 1.9, { rx: 0.23, rz: -0.28 });
  addBox(g, M.concreteDark, -9.0, 1.55, -27.6, 1.4, 0.5, 1.6, { rx: 0.4, rz: 0.15, ry: 0.4 });
  addBox(g, M.debris, -5.7, 0.35, -27.8, 1.2, 0.7, 1.0, { ry: 0.5 });
  col.addBox(-7.5, -28.5, 4.2, 3.7, 2.5, 'ruina');

  // ── Barreiras de concreto ───────────────────────────────
  const addBarrier = (x: number, z: number, ry: number): void => {
    const grp = new THREE.Group();
    grp.position.set(x, 0, z);
    grp.rotation.y = ry;
    g.add(grp);
    addBox(grp, M.barrier, 0, 0.56, 0, 2.2, 0.74, 0.5);
    addBox(grp, M.barrier, 0, 0.14, 0, 2.34, 0.28, 0.74);
    addBox(grp, M.curb, 0, 0.88, 0, 1.3, 0.14, 0.36, { cast: false });
    const c = Math.abs(Math.cos(ry));
    const s = Math.abs(Math.sin(ry));
    col.addBox(x, z, 2.34 * c + 0.74 * s, 2.34 * s + 0.74 * c, 1.0, 'barreira');
  };
  addBarrier(-4.7, -34.6, 0.1);
  addBarrier(4.8, -34.3, -0.14);
  addBarrier(-8.8, -36.2, 0.52);
  addBarrier(9.2, -43.6, -0.28);

  // ── Entulho solto pelas ruas ────────────────────────────
  const debris: InstanceXf[] = [];
  for (let i = 0; i < 78; i++) {
    const side = rng() < 0.5 ? -1 : 1;
    const s = 0.1 + rng() * 0.3;
    debris.push({
      x: side * (5.5 + rng() * 3.7),
      y: s * 0.42,
      z: -45 + rng() * 74,
      sx: s * (0.8 + rng() * 1.2),
      sy: s * (0.5 + rng() * 0.7),
      sz: s * (0.8 + rng() * 1.2),
      rx: rng() * 1.2,
      ry: rng() * Math.PI,
      rz: rng() * 1.2,
    });
  }
  for (let i = 0; i < 18; i++) {
    const s = 0.14 + rng() * 0.34;
    debris.push({
      x: (rng() - 0.5) * 24,
      y: s * 0.42,
      z: -46 + rng() * 11,
      sx: s * (0.9 + rng()),
      sy: s * (0.5 + rng() * 0.6),
      sz: s * (0.9 + rng()),
      rx: rng() * 1.2,
      ry: rng() * Math.PI,
      rz: rng() * 1.2,
    });
  }
  instanced(g, UNIT_BOX, M.debris, debris, { cast: false, receive: true });

  // ── Muros da praça e fundo do portal ────────────────────
  for (const side of [-1, 1]) {
    addBox(g, M.concreteDark, side * 13.4, 2.3, -38.4, 0.9, 4.6, 5.2);
    addBox(g, M.concrete, side * 13.4, 1.8, -44.2, 0.9, 3.6, 6.0);
    addBox(g, M.debris, side * 12.9, 0.4, -41.2, 1.8, 0.8, 1.6, { ry: 0.3 });
    // Parede atrás do portal (com preenchimento entre o arco e os muros)
    addBox(g, M.concreteDark, side * 8.9, 3.1, -47.0, 8.4, 6.2, 0.9);
    addBox(g, M.concreteDark, side * 3.55, 2.7, -46.95, 1.8, 5.4, 0.9);
    col.addBox(side * 9.6, -47.1, 7.4, 1.0, 6.4, 'muro-fundo');
    col.addBox(side * 3.55, -46.95, 1.8, 0.9, 5.4, 'muro-fundo');
    col.addBox(side * 13.4, -41.2, 1.0, 13.0, 5.0, 'muro-praca');
  }
  addBox(g, M.concrete, 0, 6.65, -47.0, 8.6, 1.2, 0.9);

  // ── Barricada atrás do spawn ────────────────────────────
  addBox(g, M.concreteDark, 0, 1.3, 31.3, 14, 2.6, 0.9);
  // Colisor da parede: sem ele a câmera (sobretudo em retrato, mais afastada)
  // fica atrás do muro e a tela é coberta pela laje.
  col.addBox(0, 31.3, 14, 0.9, 2.7, 'barricada');
  addBarrier(-3.6, 30.4, 0.06);
  addBarrier(3.7, 30.5, -0.08);

  // ── Portal para a dimensão espiritual ───────────────────
  buildPortal(ctx, { x: 0, z: -45.35, lightColor: 0x52e8ff, lightIntensity: 26 });
  // Feixe vertical do portal (luz volumétrica)
  ctx.shafts.push({
    kind: 'beam',
    x: 0,
    y: 2.6,
    z: -45.35,
    height: 9.0,
    radius: 1.25,
    color: 0x54e6ff,
    strength: 0.42,
    seed: 0.31,
  });

  // ── Poças d'água (FASE 4) ───────────────────────────────
  // Sarjeta e meio da pista ao longo do corredor; mais algumas na praça.
  for (let z = 24; z > -33; z -= 4.2 + rng() * 1.6) {
    const side = rng() < 0.5 ? -1 : 1;
    ctx.puddles.push({
      x: side * (3.2 + rng() * 1.8),
      z: z + (rng() - 0.5) * 1.6,
      sx: 1.4 + rng() * 1.6,
      sz: 0.9 + rng() * 1.1,
      ry: (rng() - 0.5) * 0.6,
    });
    if (rng() < 0.45) {
      ctx.puddles.push({
        x: (rng() - 0.5) * 5.4,
        z: z - 2 + rng() * 2,
        sx: 1.7 + rng() * 1.8,
        sz: 1.0 + rng() * 1.2,
        ry: rng() * 3,
      });
    }
  }
  for (let i = 0; i < 6; i++) {
    ctx.puddles.push({
      x: (rng() - 0.5) * 21,
      z: -35.6 - rng() * 9.0,
      sx: 1.8 + rng() * 2.4,
      sz: 1.2 + rng() * 1.4,
      ry: rng() * 3,
    });
  }
  ctx.puddles.push({ x: 14.8, z: -16, sx: 2.2, sz: 3.0, ry: 0.25 });
}
