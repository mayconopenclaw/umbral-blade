/**
 * Fábrica de conjuntos PBR procedurais.
 *
 * Cada conjunto gera, em uma única varredura de pixels:
 *  - albedo (DataTexture sRGB)
 *  - altura → normalMap (derivada por diferenças centrais com wrap)
 *  - ORM empacotado (R = 1, G = roughness, B = metalness) — padrão glTF
 *
 * As texturas são tileable (repeat) e recebem repeat = 1/tileMeters, então as
 * UVs das geometrias ficam em metros (ver primitives.boxGeometryMeterUV).
 */
import * as THREE from 'three';

export interface Texel {
  r: number;
  g: number;
  b: number;
  /** Altura local 0..1 (usada para derivar o normal map). */
  h: number;
  /** Rugosidade 0..1. */
  rough: number;
  /** Metalicidade 0..1. */
  metal: number;
}

export type SampleFn = (u: number, v: number, out: Texel) => void;

export interface PbrSetDef {
  name: string;
  size: number;
  /** Metros cobertos por uma repetição da textura. */
  tile: number;
  normalStrength: number;
  hasMetal: boolean;
  /** Não participa da escala global de texturas (ex.: máscara de janela). */
  fixedUv?: boolean;
  sample: SampleFn;
}

export interface PbrTextureSet {
  name: string;
  tile: number;
  size: number;
  hasMetal: boolean;
  fixedUv: boolean;
  map: THREE.DataTexture;
  normalMap: THREE.DataTexture;
  orm: THREE.DataTexture;
}

function toByte(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0;
}

function createDataTexture(
  data: Uint8Array,
  size: number,
  tile: number,
  anisotropy: number,
  srgb: boolean,
): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.repeat.set(1 / tile, 1 / tile);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function buildPbrSet(def: PbrSetDef, anisotropy = 4): PbrTextureSet {
  const size = def.size;
  const count = size * size;
  const albedo = new Uint8Array(count * 4);
  const normal = new Uint8Array(count * 4);
  const orm = new Uint8Array(count * 4);
  const height = new Float32Array(count);
  const rough = new Float32Array(count);
  const metal = new Float32Array(count);
  const out: Texel = { r: 0.5, g: 0.5, b: 0.5, h: 0.5, rough: 0.8, metal: 0 };

  for (let y = 0; y < size; y++) {
    const v = (y + 0.5) / size;
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size;
      out.metal = 0;
      def.sample(u, v, out);
      const i = y * size + x;
      height[i] = out.h;
      rough[i] = out.rough;
      metal[i] = out.metal;
      const j = i * 4;
      albedo[j] = toByte(out.r);
      albedo[j + 1] = toByte(out.g);
      albedo[j + 2] = toByte(out.b);
      albedo[j + 3] = 255;
    }
  }

  // Normal map: gradiente central com wrap nas bordas.
  const k = def.normalStrength * (size / 256) * 1.6;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const i = y * size + x;
      const dx = (height[y * size + xp] - height[y * size + xm]) * 0.5 * k;
      const dy = (height[yp * size + x] - height[ym * size + x]) * 0.5 * k;
      let nx = -dx;
      let ny = -dy;
      let nz = 1;
      const inv = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx *= inv;
      ny *= inv;
      nz *= inv;
      const j = i * 4;
      normal[j] = toByte(nx * 0.5 + 0.5);
      normal[j + 1] = toByte(ny * 0.5 + 0.5);
      normal[j + 2] = toByte(nz * 0.5 + 0.5);
      normal[j + 3] = 255;
      orm[j] = 255;
      orm[j + 1] = toByte(rough[i]);
      orm[j + 2] = def.hasMetal ? toByte(metal[i]) : 0;
      orm[j + 3] = 255;
    }
  }

  return {
    name: def.name,
    tile: def.tile,
    size,
    hasMetal: def.hasMetal,
    fixedUv: def.fixedUv ?? false,
    map: createDataTexture(albedo, size, def.tile, anisotropy, true),
    normalMap: createDataTexture(normal, size, def.tile, anisotropy, false),
    orm: createDataTexture(orm, size, def.tile, anisotropy, false),
  };
}
