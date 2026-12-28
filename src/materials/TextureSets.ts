/**
 * Definições dos conjuntos PBR procedurais do jogo.
 *
 * Cada `sample(u, v, out)` preenche cor (albedo, em sRGB 0..1), altura e
 * rugosidade/metalicidade. O albedo é neutro (a cor final vem do tint do
 * material); o contraste de rugosidade/metalicidade é o que dá o "molhado vs
 * fosco" e "aço vs ferrugem" do cenário.
 */
import {
  clamp01,
  createWorleyOut,
  fbm01,
  fract,
  hash2,
  mix,
  perlin,
  smoothstep,
  worley,
} from './noise';
import type { PbrSetDef, Texel } from './TextureFactory';

const wo = createWorleyOut();

function p01(u: number, v: number, px: number, py: number, seed: number): number {
  return perlin(u * px, v * py, px, py, seed) * 0.5 + 0.5;
}

/* ------------------------------------------------------------------ */
/* ASFALTO — 4 m por tile                                              */
/* ------------------------------------------------------------------ */
const asphalt: PbrSetDef = {
  name: 'asphalt',
  size: 512,
  tile: 2.4,
  normalStrength: 1.5,
  hasMetal: false,
  sample(u, v, o: Texel) {
    // Fissuras finas (células de ~0,6 m) com halo suave, e agregado graúdo
    // em três escalas para o grão aparecer de perto e não virar "mancha".
    const wu = fract(u + (fbm01(u, v, 5, 5, 11, 3) - 0.5) * 0.05);
    const wv = fract(v + (fbm01(u, v, 5, 5, 23, 3) - 0.5) * 0.05);
    worley(wu, wv, 5, 71, wo);
    const edge = wo.f2 - wo.f1;
    // Só parte da área é fissurada: rachadura ocasional, não rede de placas.
    const patch = fbm01(u, v, 3, 3, 5, 4);
    const crackZone = smoothstep(0.5, 0.68, fbm01(u, v, 4, 4, 211, 2));
    const crack = (1 - smoothstep(0, 0.02, edge)) * crackZone;
    const crackHalo = (1 - smoothstep(0, 0.075, edge)) * crackZone;
    const grain = fbm01(u, v, 96, 96, 31, 2);
    const grain2 = fbm01(u, v, 48, 48, 71, 2);
    const fine = hash2((u * 512) | 0, (v * 512) | 0, 91);
    const speck = smoothstep(0.66, 0.9, grain);
    const stain = smoothstep(0.6, 0.76, fbm01(u, v, 5, 5, 77, 3));
    const wet = smoothstep(0.55, 0.76, fbm01(u, v, 3, 3, 131, 3));

    const h =
      0.5 + (patch - 0.5) * 0.3 + (grain - 0.5) * 0.42 + (grain2 - 0.5) * 0.2 +
      (fine - 0.5) * 0.1 - crack * 0.5;
    let lum =
      0.47 + (patch - 0.5) * 0.18 + (grain - 0.5) * 0.62 + (grain2 - 0.5) * 0.24 +
      speck * 0.14 + (fine - 0.5) * 0.12;
    lum -= crackHalo * 0.2;
    lum = mix(lum, lum * 0.6, stain);

    o.r = clamp01(lum * 0.96 + 0.012);
    o.g = clamp01(lum * 0.985);
    o.b = clamp01(lum * 1.05);
    o.h = h;

    let rough = 0.86 + (grain - 0.5) * 0.22 - speck * 0.12 - wet * 0.42 + (1 - patch) * 0.05;
    rough = mix(rough, 0.95, crack);
    o.rough = clamp01(rough);
    o.metal = 0;
  },
};

/* ------------------------------------------------------------------ */
/* CALÇADA — placas de 1 m, 2×2 por tile (2 m)                         */
/* ------------------------------------------------------------------ */
const sidewalk: PbrSetDef = {
  name: 'sidewalk',
  size: 512,
  tile: 2,
  normalStrength: 1.15,
  hasMetal: false,
  sample(u, v, o: Texel) {
    const gu = u * 2;
    const gv = v * 2;
    const iu = Math.floor(gu);
    const iv = Math.floor(gv);
    const fu = gu - iu;
    const fv = gv - iv;
    const edge = Math.min(fu, 1 - fu, fv, 1 - fv); // 0 na junta, 0.5 no centro
    const joint = 1 - smoothstep(0.006, 0.016, edge);
    const slabTone = hash2(iu, iv, 211) - 0.5;
    const n1 = fbm01(u, v, 6, 6, 9, 4);
    const n2 = fbm01(u, v, 48, 48, 17, 2);
    const grain = fbm01(u, v, 96, 96, 23, 2);
    const fine = hash2((u * 512) | 0, (v * 512) | 0, 33);

    worley(fract(u + (n1 - 0.5) * 0.03), fract(v + (n1 - 0.5) * 0.03), 4, 43, wo);
    const crackZone = smoothstep(0.46, 0.66, fbm01(u, v, 3, 3, 157, 2));
    const crack =
      (1 - smoothstep(0, 0.026, wo.f2 - wo.f1)) * smoothstep(0.02, 0.08, edge) * crackZone;
    const chipped = (1 - smoothstep(0.02, 0.1, edge)) * smoothstep(0.35, 0.6, n1);
    const nearJoint = (1 - smoothstep(0.02, 0.16, edge)) * smoothstep(0.45, 0.7, fbm01(u, v, 8, 8, 61, 3));
    const stain = smoothstep(0.62, 0.8, fbm01(u, v, 4, 4, 90, 3));

    const h =
      0.62 + (n1 - 0.5) * 0.12 + (n2 - 0.5) * 0.14 + (grain - 0.5) * 0.26 +
      slabTone * 0.08 + (fine - 0.5) * 0.08 - joint * 0.5 - crack * 0.28 - chipped * 0.25;
    let lum =
      0.62 + slabTone * 0.12 + (n1 - 0.5) * 0.16 + (n2 - 0.5) * 0.12 +
      (grain - 0.5) * 0.34 + (fine - 0.5) * 0.1;
    lum = mix(lum, 0.28, joint * 0.9);
    lum = mix(lum, 0.3, crack * 0.65);
    lum = mix(lum, lum * 0.62, nearJoint);
    lum = mix(lum, lum * 0.7, stain);

    o.r = clamp01(lum);
    o.g = clamp01(lum);
    o.b = clamp01(lum * 1.05);
    o.h = h;
    o.rough = clamp01(0.86 + (n2 - 0.5) * 0.14 + joint * 0.1 - stain * 0.3 + nearJoint * 0.06);
    o.metal = 0;
  },
};

/* ------------------------------------------------------------------ */
/* TIJOLO — 9×24 tijolos por tile (1,8 m)                              */
/* ------------------------------------------------------------------ */
const brick: PbrSetDef = {
  name: 'brick',
  size: 512,
  tile: 1.8,
  normalStrength: 1.2,
  hasMetal: false,
  sample(u, v, o: Texel) {
    const COLS = 9;
    const ROWS = 24;
    const rowF = v * ROWS;
    const rowIdx = Math.floor(rowF);
    const fy = rowF - rowIdx;
    const colF = u * COLS + (rowIdx % 2) * 0.5;
    const colIdx = Math.floor(colF);
    const fx = colF - colIdx;
    const idX = ((colIdx % COLS) + COLS) % COLS;
    const idY = ((rowIdx % ROWS) + ROWS) % ROWS;

    const mCol = 0.055;
    const mRow = 0.11;
    const mortar = Math.max(
      1 - smoothstep(mCol * 0.55, mCol, Math.min(fx, 1 - fx)),
      1 - smoothstep(mRow * 0.55, mRow, Math.min(fy, 1 - fy)),
    );
    const tone = hash2(idX, idY, 301);
    const n1 = fbm01(u, v, 8, 8, 12, 4);
    const n2 = fbm01(u, v, 44, 44, 19, 2);
    const chipSeed = hash2(idX, idY, 311);
    const chip =
      (1 - smoothstep(0, 0.16, Math.min(fx, 1 - fx))) * smoothstep(0.5, 0.75, chipSeed);

    let brickH = 0.78 + (tone - 0.5) * 0.12 + (n1 - 0.5) * 0.1 + (n2 - 0.5) * 0.12;
    brickH -= chip * 0.35;
    const h = mix(brickH, 0.15 + (n2 - 0.5) * 0.1, mortar);

    let lum = 0.58 + (tone - 0.5) * 0.26 + (n1 - 0.5) * 0.16 + (n2 - 0.5) * 0.12;
    lum -= chip * 0.15;
    const streak = smoothstep(0.55, 0.8, fbm01(u, v, 9, 2, 77, 3));
    let rC = lum * 1.04;
    let gC = lum * 0.97;
    let bC = lum * 0.92;
    rC = mix(rC, 0.16, streak * 0.55);
    gC = mix(gC, 0.16, streak * 0.55);
    bC = mix(bC, 0.18, streak * 0.55);
    rC = mix(rC, 0.5, mortar);
    gC = mix(gC, 0.5, mortar);
    bC = mix(bC, 0.52, mortar);

    o.r = clamp01(rC);
    o.g = clamp01(gC);
    o.b = clamp01(bC);
    o.h = h;
    o.rough = clamp01(mix(0.86 + (tone - 0.5) * 0.1 - streak * 0.25, 0.96, mortar));
    o.metal = 0;
  },
};

/* ------------------------------------------------------------------ */
/* CONCRETO — 2 m por tile                                             */
/* ------------------------------------------------------------------ */
const concrete: PbrSetDef = {
  name: 'concrete',
  size: 256,
  tile: 2,
  normalStrength: 0.9,
  hasMetal: false,
  sample(u, v, o: Texel) {
    const lv = fract(v * 4);
    const lineV = 1 - smoothstep(0, 0.035, Math.min(lv, 1 - lv));
    const n1 = fbm01(u, v, 4, 4, 14, 4);
    const n2 = fbm01(u, v, 26, 26, 27, 3);
    const fine = hash2((u * 256) | 0, (v * 256) | 0, 41);
    const pores = smoothstep(0.86, 0.95, hash2((u * 128) | 0, (v * 128) | 0, 53)) * smoothstep(0.3, 0.6, n1);

    worley(fract(u + (n1 - 0.5) * 0.05), fract(v + (n1 - 0.5) * 0.05), 3, 87, wo);
    const crack = 1 - smoothstep(0, 0.03, wo.f2 - wo.f1);
    const streak = smoothstep(0.55, 0.82, fbm01(u, v, 6, 2, 73, 3));
    const patch = smoothstep(0.6, 0.8, fbm01(u, v, 3, 3, 101, 3));

    o.h =
      0.55 + (n1 - 0.5) * 0.2 + (n2 - 0.5) * 0.16 + (fine - 0.5) * 0.05 - lineV * 0.12 -
      pores * 0.25 - crack * 0.3;
    let lum = 0.68 + (n1 - 0.5) * 0.2 + (n2 - 0.5) * 0.16 + (fine - 0.5) * 0.05;
    lum -= lineV * 0.12 + pores * 0.3 + crack * 0.28;
    lum = mix(lum, lum * 0.6, streak * 0.7);
    lum = mix(lum, lum * 0.82, patch);

    o.r = clamp01(lum * 0.98);
    o.g = clamp01(lum);
    o.b = clamp01(lum * 1.03);
    o.rough = clamp01(0.86 + (n2 - 0.5) * 0.12 - streak * 0.3 + crack * 0.08 - pores * 0.05);
    o.metal = 0;
  },
};

/* ------------------------------------------------------------------ */
/* REBOCO / GESSO — 2 m por tile                                       */
/* ------------------------------------------------------------------ */
const plaster: PbrSetDef = {
  name: 'plaster',
  size: 256,
  tile: 2,
  normalStrength: 0.85,
  hasMetal: false,
  sample(u, v, o: Texel) {
    const n1 = fbm01(u, v, 3, 3, 10, 4);
    const n2 = fbm01(u, v, 20, 20, 21, 3);
    const grain = fbm01(u, v, 64, 64, 41, 2);
    const trowel = fbm01(u, v, 6, 18, 33, 2);
    worley(u, v, 5, 55, wo);
    const edgeC = wo.f2 - wo.f1;
    const flake = (1 - smoothstep(0.05, 0.14, edgeC)) * smoothstep(0.52, 0.74, n1);
    const crack = 1 - smoothstep(0, 0.018, edgeC);
    const streak = smoothstep(0.56, 0.82, fbm01(u, v, 7, 2, 67, 3));

    o.h =
      0.58 + (n1 - 0.5) * 0.2 + (n2 - 0.5) * 0.12 + (grain - 0.5) * 0.18 +
      (trowel - 0.5) * 0.12 - flake * 0.35 - crack * 0.25;
    let lum =
      0.72 + (n1 - 0.5) * 0.12 + (n2 - 0.5) * 0.1 + (grain - 0.5) * 0.16 +
      (trowel - 0.5) * 0.08;
    lum = mix(lum, 0.56, flake * 0.55);
    lum = mix(lum, 0.34, crack * 0.65);
    lum = mix(lum, lum * 0.68, streak * 0.65);

    o.r = clamp01(lum);
    o.g = clamp01(lum * 0.98);
    o.b = clamp01(lum * 0.96);
    o.rough = clamp01(0.88 + (n2 - 0.5) * 0.12 - streak * 0.28 + flake * 0.05);
    o.metal = 0;
  },
};

/* ------------------------------------------------------------------ */
/* PEDRA (arena / portal) — blocos de 1,2 m, 2×2 por tile (2,4 m)      */
/* ------------------------------------------------------------------ */
const stone: PbrSetDef = {
  name: 'stone',
  size: 512,
  tile: 2.4,
  normalStrength: 1.1,
  hasMetal: false,
  sample(u, v, o: Texel) {
    const gu = u * 2;
    const gv = v * 2;
    const iu = Math.floor(gu);
    const iv = Math.floor(gv);
    const fu = gu - iu;
    const fv = gv - iv;
    const edge = Math.min(fu, 1 - fu, fv, 1 - fv);
    const joint = 1 - smoothstep(0.012, 0.04, edge);
    const blockTone = hash2(iu, iv, 401) - 0.5;
    const n1 = fbm01(u, v, 5, 5, 15, 4);
    const n2 = fbm01(u, v, 28, 28, 25, 3);
    const chisel = fbm01(u, v, 4, 24, 44, 2);

    worley(fract(u + (n1 - 0.5) * 0.04), fract(v + (n1 - 0.5) * 0.04), 3, 57, wo);
    const crackZone = smoothstep(0.44, 0.64, fbm01(u, v, 4, 4, 199, 2));
    const crack =
      (1 - smoothstep(0, 0.022, wo.f2 - wo.f1)) * smoothstep(0.03, 0.07, edge) * crackZone;
    const chip = (1 - smoothstep(0, 0.09, edge)) * smoothstep(0.5, 0.75, hash2(iu, iv, 433));
    const pit = smoothstep(0.87, 0.95, hash2((u * 300) | 0, (v * 300) | 0, 63));
    const streak = smoothstep(0.58, 0.84, fbm01(u, v, 7, 3, 87, 3));
    const grime = smoothstep(0.5, 0.8, fbm01(u, v, 9, 9, 123, 3)) * (1 - smoothstep(0.02, 0.2, edge));

    o.h =
      0.6 + blockTone * 0.14 + (n1 - 0.5) * 0.18 + (n2 - 0.5) * 0.14 + (chisel - 0.5) * 0.06 -
      joint * 0.55 - crack * 0.3 - chip * 0.3 - pit * 0.2;
    let lum = 0.6 + blockTone * 0.16 + (n1 - 0.5) * 0.2 + (n2 - 0.5) * 0.14 + (chisel - 0.5) * 0.05;
    lum = mix(lum, 0.22, joint * 0.92);
    lum = mix(lum, 0.24, crack * 0.62);
    lum = mix(lum, 0.3, chip * 0.5);
    lum = mix(lum, lum * 0.58, streak * 0.65);

    o.r = clamp01(lum + grime * 0.02);
    o.g = clamp01(lum * 0.98 + grime * 0.05);
    o.b = clamp01(lum * 1.02);
    o.rough = clamp01(0.78 + (n2 - 0.5) * 0.14 - streak * 0.22 + joint * 0.1 + pit * 0.06);
    o.metal = 0;
  },
};

/* ------------------------------------------------------------------ */
/* PISO DA ARENA — lajes de 1,5 m, 2×2 por tile (3 m)                  */
/* ------------------------------------------------------------------ */
const arenaFloor: PbrSetDef = {
  name: 'arenaFloor',
  size: 512,
  tile: 3,
  normalStrength: 0.9,
  hasMetal: false,
  sample(u, v, o: Texel) {
    const gu = u * 2;
    const gv = v * 2;
    const iu = Math.floor(gu);
    const iv = Math.floor(gv);
    const fu = gu - iu;
    const fv = gv - iv;
    const edge = Math.min(fu, 1 - fu, fv, 1 - fv);
    const joint = 1 - smoothstep(0.01, 0.03, edge);
    const frame = 1 - smoothstep(0.004, 0.016, Math.abs(edge - 0.085));
    const tone = hash2(iu, iv, 501) - 0.5;
    const n1 = fbm01(u, v, 4, 4, 16, 4);
    const n2 = fbm01(u, v, 30, 30, 29, 3);
    const wear = smoothstep(0.5, 0.75, fbm01(u, v, 2, 2, 144, 3));

    worley(u, v, 3, 61, wo);
    const crack = (1 - smoothstep(0, 0.022, wo.f2 - wo.f1)) * smoothstep(0.02, 0.06, edge);

    o.h =
      0.56 + tone * 0.12 + (n1 - 0.5) * 0.14 + (n2 - 0.5) * 0.12 - joint * 0.5 - crack * 0.26 -
      frame * 0.3;
    let lum = 0.55 + tone * 0.14 + (n1 - 0.5) * 0.16 + (n2 - 0.5) * 0.12;
    lum = mix(lum, 0.2, joint * 0.92);
    lum = mix(lum, 0.2, crack * 0.7);
    lum = mix(lum, 0.3, frame * 0.8);
    lum *= 1 + wear * 0.1;

    o.r = clamp01(lum);
    o.g = clamp01(lum * 0.97);
    o.b = clamp01(lum * 1.03);
    o.rough = clamp01(0.58 + (n2 - 0.5) * 0.16 + joint * 0.28 + crack * 0.1 + frame * 0.1 - wear * 0.22);
    o.metal = 0;
  },
};

/* ------------------------------------------------------------------ */
/* METAL — 1 m por tile, aço escovado com ferrugem (contraste ORM)     */
/* ------------------------------------------------------------------ */
const metal: PbrSetDef = {
  name: 'metal',
  size: 256,
  tile: 1,
  normalStrength: 0.75,
  hasMetal: true,
  sample(u, v, o: Texel) {
    const n1 = fbm01(u, v, 4, 4, 18, 4);
    const n2 = fbm01(u, v, 36, 36, 28, 2);
    const brush = p01(u, v, 2, 48, 37);
    const scratch = smoothstep(0.72, 0.95, p01(u, v, 3, 60, 45));
    const rustA = smoothstep(0.58, 0.72, fbm01(u, v, 5, 5, 72, 4)) * smoothstep(0.35, 0.6, fbm01(u, v, 12, 12, 91, 2));
    worley(u, v, 5, 83, wo);
    const rust = clamp01(rustA * (0.65 + (1 - smoothstep(0, 0.25, wo.f2 - wo.f1)) * 0.9));
    const clean = 1 - rust;

    o.h = 0.5 + (n1 - 0.5) * 0.12 + (brush - 0.5) * 0.1 + (n2 - 0.5) * 0.05 - rust * 0.15 - scratch * clean * 0.08;
    const steel = 0.66 + (n1 - 0.5) * 0.16 + (brush - 0.5) * 0.18 + (n2 - 0.5) * 0.06 + scratch * 0.12 * clean;
    o.r = clamp01(mix(steel * 0.98, 0.42 + (n2 - 0.5) * 0.2, rust));
    o.g = clamp01(mix(steel, 0.24 + (n2 - 0.5) * 0.12, rust));
    o.b = clamp01(mix(steel * 1.03, 0.12 + (n2 - 0.5) * 0.08, rust));
    o.rough = clamp01(mix(0.32 + (brush - 0.5) * 0.18 + (n2 - 0.5) * 0.08 - scratch * 0.12 * clean, 0.86, rust));
    o.metal = clamp01(mix(0.95, 0.18, rust));
  },
};

/* ------------------------------------------------------------------ */
/* TECIDO — trama 28 fios por tile (0,4 m)                             */
/* ------------------------------------------------------------------ */
const cloth: PbrSetDef = {
  name: 'cloth',
  size: 128,
  tile: 0.4,
  normalStrength: 1.15,
  hasMetal: false,
  sample(u, v, o: Texel) {
    const N = 28;
    const wu = u * N;
    const wv = v * N;
    const cu = Math.floor(wu);
    const cv = Math.floor(wv);
    const over = ((cu + cv) & 1) === 0;
    const tu = wu - cu;
    const tv = wv - cv;
    const warpBump = Math.sin(Math.PI * tv) * (over ? 1 : 0.35);
    const weftBump = Math.sin(Math.PI * tu) * (over ? 0.35 : 1);
    const weave = Math.max(warpBump, weftBump);
    const n1 = fbm01(u, v, 3, 3, 19, 3);
    const fuzz = hash2((u * 128) | 0, (v * 128) | 0, 77);

    o.h = 0.35 + weave * 0.5 + (n1 - 0.5) * 0.15 + (fuzz - 0.5) * 0.08;
    const lum = 0.62 + weave * 0.22 + (n1 - 0.5) * 0.12 + (fuzz - 0.5) * 0.06;
    o.r = clamp01(lum);
    o.g = clamp01(lum * 0.98);
    o.b = clamp01(lum * 0.96);
    o.rough = clamp01(0.86 + (n1 - 0.5) * 0.1 - weave * 0.05);
    o.metal = 0;
  },
};

/* ------------------------------------------------------------------ */
/* ARMADURA — 0,6 m por tile, aço arranhado com sujeira               */
/* ------------------------------------------------------------------ */
const armor: PbrSetDef = {
  name: 'armor',
  size: 256,
  tile: 0.6,
  normalStrength: 0.8,
  hasMetal: true,
  sample(u, v, o: Texel) {
    const n1 = fbm01(u, v, 4, 4, 21, 4);
    const brushed = p01(u, v, 3, 44, 39);
    const n2 = fbm01(u, v, 24, 24, 55, 2);
    const scratch = smoothstep(0.74, 0.96, p01(u, v, 2, 50, 61));
    const grime = smoothstep(0.56, 0.8, fbm01(u, v, 7, 7, 83, 3));

    o.h = 0.55 + (n1 - 0.5) * 0.1 + (brushed - 0.5) * 0.08 + (n2 - 0.5) * 0.05 - grime * 0.06 - scratch * 0.12;
    const lum = 0.66 + (n1 - 0.5) * 0.14 + (brushed - 0.5) * 0.16 + scratch * 0.18 - grime * 0.26;
    o.r = clamp01(lum * 0.98);
    o.g = clamp01(lum);
    o.b = clamp01(lum * 1.05);
    o.rough = clamp01(mix(0.38 + (brushed - 0.5) * 0.16 - scratch * 0.15, 0.82, grime) + (n2 - 0.5) * 0.08);
    o.metal = clamp01(mix(0.96, 0.45, grime));
  },
};

/* ------------------------------------------------------------------ */
/* VIDRO — 1 m por tile (sujeira, marcas de chuva, ondulação antiga)   */
/* ------------------------------------------------------------------ */
const glass: PbrSetDef = {
  name: 'glass',
  size: 128,
  tile: 1,
  normalStrength: 0.5,
  hasMetal: false,
  sample(u, v, o: Texel) {
    const streak = smoothstep(0.45, 0.8, fbm01(u, v, 3, 9, 17, 3));
    const dust = smoothstep(0.55, 0.8, fbm01(u, v, 4, 4, 39, 3));
    const n1 = fbm01(u, v, 3, 3, 12, 3);

    let lum = 0.8 + (n1 - 0.5) * 0.08;
    lum = mix(lum, 0.55, streak * 0.5);
    lum = mix(lum, 0.48, dust * 0.4);
    o.r = clamp01(lum * 0.96);
    o.g = clamp01(lum * 0.99);
    o.b = clamp01(lum * 1.04);
    o.h = (n1 - 0.5) * 0.1 - dust * 0.05;
    o.rough = clamp01(0.05 + streak * 0.35 + dust * 0.35 + (n1 - 0.5) * 0.03);
    o.metal = 0;
  },
};

/* ------------------------------------------------------------------ */
/* PINTURA AUTOMOTIVA — 0,7 m por tile (laranja casca + poeira)        */
/* ------------------------------------------------------------------ */
const carpaint: PbrSetDef = {
  name: 'carpaint',
  size: 128,
  tile: 0.7,
  normalStrength: 0.35,
  hasMetal: true,
  sample(u, v, o: Texel) {
    const n1 = fbm01(u, v, 3, 3, 22, 3);
    const n2 = fbm01(u, v, 30, 30, 31, 2);
    const dust = smoothstep(0.55, 0.8, fbm01(u, v, 5, 5, 44, 3));
    const flake = hash2((u * 128) | 0, (v * 128) | 0, 88);

    let lum = 0.86 + (n1 - 0.5) * 0.1 + (n2 - 0.5) * 0.06;
    lum = mix(lum, 0.62, dust * 0.5);
    o.r = clamp01(lum);
    o.g = clamp01(lum);
    o.b = clamp01(lum);
    o.h = (n1 - 0.5) * 0.12 + (n2 - 0.5) * 0.05 + (flake - 0.5) * 0.04;
    o.rough = clamp01(0.22 + (n1 - 0.5) * 0.12 + dust * 0.45 + (flake - 0.5) * 0.12);
    o.metal = clamp01(0.9 - dust * 0.5);
  },
};

/* ------------------------------------------------------------------ */
/* JANELA — máscara de luz (caixilho, travessa, persianas e silhuetas) */
/* 1 janela por tile; usada como map + emissiveMap (UV 0..1, fixa).    */
/* ------------------------------------------------------------------ */
const windowMask: PbrSetDef = {
  name: 'window',
  size: 128,
  tile: 1,
  normalStrength: 0.2,
  hasMetal: false,
  fixedUv: true,
  sample(u, v, o: Texel) {
    const border = 1 - smoothstep(0.035, 0.06, Math.min(u, 1 - u, v, 1 - v));
    const cu = u * 2;
    const cv = v * 2;
    const iu = Math.floor(cu);
    const iv = Math.floor(cv);
    const fu = cu - iu;
    const fv = cv - iv;
    const mullU = 1 - smoothstep(0.018, 0.04, Math.min(fu, 1 - fu));
    const mullV = 1 - smoothstep(0.018, 0.04, Math.min(fv, 1 - fv));
    const mull = Math.max(mullU, mullV);
    const paneSeed = hash2(iu, iv, 307);
    const hasBlinds = hash2(iu, iv, 417) > 0.4;
    const blinds = hasBlinds && fv > 0.28 ? 0.7 + 0.3 * Math.sin(fv * 38) : 1;
    const grad = 0.6 + 0.32 * smoothstep(0.1, 0.9, fv);
    const clutter =
      (1 - smoothstep(0.0, 0.36, fv)) * smoothstep(0.5, 0.72, hash2(iu, iv, 77)) * 0.5;
    let glow = grad * blinds * (0.68 + 0.32 * paneSeed);
    glow = clamp01(glow - clutter);
    const paneMask = clamp01((1 - Math.max(border, mull)) * glow);

    o.r = paneMask;
    o.g = paneMask;
    o.b = paneMask;
    o.h = paneMask * 0.2 - mull * 0.15 + border * 0.12;
    o.rough = clamp01(0.22 + (1 - paneMask) * 0.35);
    o.metal = 0;
  },
};

export const SET_DEFS: PbrSetDef[] = [
  asphalt,
  sidewalk,
  brick,
  concrete,
  plaster,
  stone,
  arenaFloor,
  metal,
  cloth,
  armor,
  glass,
  carpaint,
  windowMask,
];

export type SetName =
  | 'asphalt'
  | 'sidewalk'
  | 'brick'
  | 'concrete'
  | 'plaster'
  | 'stone'
  | 'arenaFloor'
  | 'metal'
  | 'cloth'
  | 'armor'
  | 'glass'
  | 'carpaint'
  | 'window';
