/**
 * Ruído procedural tileable (Perlin com período inteiro, FBM e Worley/cellular).
 * Tudo é calculado em JS puro e assado em texturas na inicialização — sem
 * dependências externas. Os períodos são inteiros para as texturas repetirem
 * sem costura (u, v ∈ [0,1) → período px, py).
 */

const GRAD_N = 32;
const GX = new Float32Array(GRAD_N);
const GY = new Float32Array(GRAD_N);
for (let i = 0; i < GRAD_N; i++) {
  const a = (i / GRAD_N) * Math.PI * 2 + 0.13;
  GX[i] = Math.cos(a);
  GY[i] = Math.sin(a);
}

export function hash2(ix: number, iy: number, seed: number): number {
  let h =
    (Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263) + Math.imul(seed | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

export function mod(a: number, n: number): number {
  const r = a % n;
  return r < 0 ? r + n : r;
}

/** Parte fracionária em [0,1). */
export function fract(x: number): number {
  return x - Math.floor(x);
}

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function smoothstep(a: number, b: number, x: number): number {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

export function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Perlin 2D com período inteiro (px, py) — tileable.
 * Retorna aproximadamente [-1, 1].
 */
export function perlin(x: number, y: number, px: number, py: number, seed = 0): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const ix0 = mod(x0, px);
  const ix1 = mod(x0 + 1, px);
  const iy0 = mod(y0, py);
  const iy1 = mod(y0 + 1, py);
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const g00 = (hash2(ix0, iy0, seed) * GRAD_N) | 0;
  const g10 = (hash2(ix1, iy0, seed) * GRAD_N) | 0;
  const g01 = (hash2(ix0, iy1, seed) * GRAD_N) | 0;
  const g11 = (hash2(ix1, iy1, seed) * GRAD_N) | 0;
  const n00 = GX[g00] * fx + GY[g00] * fy;
  const n10 = GX[g10] * (fx - 1) + GY[g10] * fy;
  const n01 = GX[g01] * fx + GY[g01] * (fy - 1);
  const n11 = GX[g11] * (fx - 1) + GY[g11] * (fy - 1);
  const nx0 = n00 + u * (n10 - n00);
  const nx1 = n01 + u * (n11 - n01);
  return (nx0 + v * (nx1 - nx0)) * 1.45;
}

/**
 * FBM tileable em [0,1]. `px/py` são o período (em células) da primeira
 * oitava; cada oitava dobra a frequência e o período (2, 4, 8...).
 */
export function fbm01(
  u: number,
  v: number,
  px: number,
  py: number,
  seed = 0,
  octaves = 4,
  gain = 0.5,
): number {
  let amp = 1;
  let sum = 0;
  let norm = 0;
  let pX = px;
  let pY = py;
  for (let o = 0; o < octaves; o++) {
    const n = perlin(u * pX, v * pY, pX, pY, seed + o * 31) * 0.5 + 0.5;
    sum += n * amp;
    norm += amp;
    amp *= gain;
    pX *= 2;
    pY *= 2;
  }
  return sum / norm;
}

export interface WorleyOut {
  f1: number;
  f2: number;
  id: number;
}

/** Worley/cellular tileable. Distâncias em unidades de célula; `id` em [0,1). */
export function worley(u: number, v: number, cells: number, seed: number, out: WorleyOut): WorleyOut {
  const x = u * cells;
  const y = v * cells;
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  let f1 = 9;
  let f2 = 9;
  let id = 0;
  for (let oy = -1; oy <= 1; oy++) {
    for (let ox = -1; ox <= 1; ox++) {
      const gx = cx + ox;
      const gy = cy + oy;
      const wx = mod(gx, cells);
      const wy = mod(gy, cells);
      const h1 = hash2(wx, wy, seed);
      const h2 = hash2(wx, wy, seed + 57);
      const h3 = hash2(wx, wy, seed + 113);
      const dx = gx + h1 - x;
      const dy = gy + h2 - y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < f1) {
        f2 = f1;
        f1 = d;
        id = h3;
      } else if (d < f2) {
        f2 = d;
      }
    }
  }
  out.f1 = f1;
  out.f2 = f2;
  out.id = id;
  return out;
}

export function createWorleyOut(): WorleyOut {
  return { f1: 0, f2: 0, id: 0 };
}
