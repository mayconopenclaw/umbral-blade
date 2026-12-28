/**
 * FASE 2 — biblioteca de materiais PBR procedurais.
 *
 * Substitui a paleta chapada do blockout por MeshStandardMaterial /
 * MeshPhysicalMaterial alimentados por conjuntos de texturas geradas em código
 * (albedo + normal + ORM). Nenhum asset externo é usado.
 *
 * As UVs das geometrias do mundo ficam em METROS e cada conjunto define seu
 * `tile` (metros por repetição); o repeat das texturas é 1/tile. O ajuste ao
 * vivo (tecla H) multiplica normal/roughness/metalness, escala as texturas e
 * controla o clearcoat "molhado" via `applyTuning`.
 */
import * as THREE from 'three';
import { buildPbrSet, type PbrTextureSet } from './TextureFactory';
import { SET_DEFS, type SetName } from './TextureSets';
import { applyThinTranslucency, type SssHandle, type SssOptions } from './Subsurface';

export interface MaterialTuning {
  normalStrength: number;
  roughnessScale: number;
  metalnessScale: number;
  textureScale: number;
  wetClearcoat: number;
}

export const DEFAULT_TUNING: MaterialTuning = {
  normalStrength: 1,
  roughnessScale: 1,
  metalnessScale: 1,
  textureScale: 1,
  wetClearcoat: 1,
};

export interface MatSpec {
  /** Tint multiplicativo sobre o albedo procedural (sRGB). */
  color?: number;
  /** Multiplica o mapa de rugosidade (1 = mapa controla). */
  roughness?: number;
  /** Multiplica o mapa de metalicidade (1 = mapa controla). */
  metalness?: number;
  emissive?: number;
  emissiveIntensity?: number;
  /** Usa o albedo do conjunto como emissiveMap (janelas acesas). */
  emissiveMap?: boolean;
  flatShading?: boolean;
  /** Conjunto de texturas procedurais a aplicar. */
  set?: SetName;
  /** Multiplicador do normal map (base; o painel escala por cima). */
  normalScale?: number;
  /** Usa MeshPhysicalMaterial (clearcoat, vidro, pintura). */
  physical?: boolean;
  clearcoat?: number;
  clearcoatRoughness?: number;
  /** Marca o clearcoat como "molhado" (segue o slider wetClearcoat). */
  wet?: boolean;
  side?: THREE.Side;
  transparent?: boolean;
  opacity?: number;
  depthWrite?: boolean;
  /** FASE 4 — translucidez fina (SSS aproximado) via onBeforeCompile. */
  sss?: SssOptions;
}

interface Reg {
  mat: THREE.MeshStandardMaterial;
  baseRough: number;
  baseMetal: number;
  baseNormal: number;
  baseClear: number;
  physical: boolean;
  wet: boolean;
  hasNormal: boolean;
}

export class ProceduralMaterials {
  readonly sets = new Map<SetName, PbrTextureSet>();
  readonly setTimings: Array<{ name: string; ms: number }> = [];
  /** Tempo total de geração das texturas (ms). */
  readonly generationMs: number;

  private readonly cache = new Map<string, THREE.MeshStandardMaterial>();
  private readonly all: THREE.MeshStandardMaterial[] = [];
  private readonly registry: Reg[] = [];
  private readonly sssHandles: SssHandle[] = [];
  private lastTuning: MaterialTuning | null = null;
  private lastSssScale = 1;

  constructor(anisotropy = 4) {
    const t0 = performance.now();
    for (const def of SET_DEFS) {
      const s0 = performance.now();
      const set = buildPbrSet(def, anisotropy);
      this.sets.set(def.name as SetName, set);
      this.setTimings.push({ name: def.name, ms: performance.now() - s0 });
    }
    this.generationMs = performance.now() - t0;
  }

  get anisotropy(): number {
    return this.sets.get('asphalt')?.map.anisotropy ?? 4;
  }

  /** Cria um material novo (sem cache) — usado por rigs que clonam por instância. */
  create(spec: MatSpec): THREE.MeshStandardMaterial {
    const set = spec.set ? this.sets.get(spec.set) : undefined;
    const physical = spec.physical ?? false;
    const baseRough = spec.roughness ?? 1;
    const baseMetal = spec.metalness ?? (set && set.hasMetal ? 1 : 0);
    const metalMap = !!set && set.hasMetal && baseMetal > 0;
    const baseNormal = spec.normalScale ?? 1;

    const common: THREE.MeshStandardMaterialParameters = {
      color: spec.color ?? 0xffffff,
      roughness: baseRough,
      metalness: baseMetal,
      emissive: spec.emissive ?? 0x000000,
      emissiveIntensity: spec.emissiveIntensity ?? 1,
      flatShading: spec.flatShading ?? false,
    };
    if (set) {
      common.map = set.map;
      if (spec.emissiveMap) common.emissiveMap = set.map;
      common.normalMap = set.normalMap;
      common.normalScale = new THREE.Vector2(baseNormal, baseNormal);
      common.roughnessMap = set.orm;
      if (metalMap) common.metalnessMap = set.orm;
    }
    if (spec.side !== undefined) common.side = spec.side;
    if (spec.transparent !== undefined) common.transparent = spec.transparent;
    if (spec.opacity !== undefined) common.opacity = spec.opacity;
    if (spec.depthWrite !== undefined) common.depthWrite = spec.depthWrite;

    let mat: THREE.MeshStandardMaterial;
    if (physical) {
      const p: THREE.MeshPhysicalMaterialParameters = {
        ...common,
        clearcoat: spec.clearcoat ?? 0,
        clearcoatRoughness: spec.clearcoatRoughness ?? 0.1,
      };
      mat = new THREE.MeshPhysicalMaterial(p);
    } else {
      mat = new THREE.MeshStandardMaterial(common);
    }
    mat.name = spec.set ? `pbr:${spec.set}` : 'pbr:plain';
    if (spec.sss) this.applySss(mat, spec.sss);
    this.all.push(mat);
    this.registry.push({
      mat,
      baseRough,
      baseMetal,
      baseNormal,
      baseClear: spec.clearcoat ?? 0,
      physical,
      wet: spec.wet ?? false,
      hasNormal: !!set,
    });
    if (this.lastTuning) this.applyReg(this.registry[this.registry.length - 1], this.lastTuning);
    return mat;
  }

  /** Aplica SSS aproximado a qualquer material (inclusive clones) e registra o slider. */
  applySss(mat: THREE.MeshStandardMaterial, opts: SssOptions): SssHandle {
    const h = applyThinTranslucency(mat, opts);
    this.sssHandles.push(h);
    if (this.lastSssScale !== 1) h.uniform.value = h.base * this.lastSssScale;
    return h;
  }

  /** Escala global do SSS (painel H → Clima e efeitos). */
  setSssScale(scale: number): void {
    if (scale === this.lastSssScale) return;
    this.lastSssScale = scale;
    for (const h of this.sssHandles) h.uniform.value = h.base * scale;
  }

  /** Cria (ou devolve do cache) um material nomeado. */
  make(key: string, spec: MatSpec): THREE.MeshStandardMaterial {
    const existing = this.cache.get(key);
    if (existing) return existing;
    const mat = this.create(spec);
    mat.name = `pbr:${key}`;
    this.cache.set(key, mat);
    return mat;
  }

  /**
   * Aplica o ajuste ao vivo. Barato quando nada mudou (comparação dos campos).
   * `wetClearcoat` controla apenas os materiais marcados como `wet`.
   */
  applyTuning(t: MaterialTuning): void {
    const l = this.lastTuning;
    if (
      l &&
      l.normalStrength === t.normalStrength &&
      l.roughnessScale === t.roughnessScale &&
      l.metalnessScale === t.metalnessScale &&
      l.textureScale === t.textureScale &&
      l.wetClearcoat === t.wetClearcoat
    ) {
      return;
    }
    this.lastTuning = { ...t };
    for (const r of this.registry) this.applyReg(r, t);
    for (const set of this.sets.values()) {
      if (set.fixedUv) continue;
      const rep = t.textureScale / set.tile;
      set.map.repeat.set(rep, rep);
      set.normalMap.repeat.set(rep, rep);
      set.orm.repeat.set(rep, rep);
    }
  }

  private applyReg(r: Reg, t: MaterialTuning): void {
    if (r.hasNormal && r.mat.normalScale) {
      const s = r.baseNormal * t.normalStrength;
      r.mat.normalScale.set(s, s);
    }
    r.mat.roughness = Math.min(1, Math.max(0, r.baseRough * t.roughnessScale));
    r.mat.metalness = Math.min(1, Math.max(0, r.baseMetal * t.metalnessScale));
    if (r.physical) {
      const p = r.mat as THREE.MeshPhysicalMaterial;
      p.clearcoat = Math.min(1, Math.max(0, r.wet ? r.baseClear * t.wetClearcoat : r.baseClear));
    }
  }

  /** Sonda para testes: valores efetivos após o tuning ao vivo. */
  probe(): { repeatAsphalt: number; asphaltNormalScale: number; asphaltClearcoat: number; windowRepeat: number } {
    const reg = this.registry.find((r) => r.mat.name === 'pbr:asphalt');
    const win = this.sets.get('window');
    return {
      repeatAsphalt: this.sets.get('asphalt')?.map.repeat.x ?? 0,
      asphaltNormalScale: reg?.mat.normalScale.x ?? 0,
      asphaltClearcoat: (reg?.mat as THREE.MeshPhysicalMaterial | undefined)?.clearcoat ?? 0,
      windowRepeat: win?.map.repeat.x ?? 0,
    };
  }

  stats(): {
    sets: number;
    textures: number;
    generationMs: number;
    materials: number;
    physical: number;
    withNormalMap: number;
    perSetMs: Array<{ name: string; ms: number }>;
  } {
    let physical = 0;
    let withNormalMap = 0;
    for (const m of this.all) {
      if ((m as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) physical++;
      if (m.normalMap) withNormalMap++;
    }
    return {
      sets: this.sets.size,
      textures: this.sets.size * 3,
      generationMs: Math.round(this.generationMs),
      materials: this.all.length,
      physical,
      withNormalMap,
      perSetMs: this.setTimings.map((s) => ({ name: s.name, ms: Math.round(s.ms) })),
    };
  }

  /* ------------------------------------------------------------------ */
  /* Paleta do cenário                                                   */
  /* ------------------------------------------------------------------ */

  get asphalt() {
    return this.make('asphalt', {
      set: 'asphalt',
      color: 0x5c6272,
      physical: true,
      clearcoat: 0.45,
      clearcoatRoughness: 0.4,
      wet: true,
    });
  }
  get asphaltDark() {
    return this.make('asphaltDark', {
      set: 'asphalt',
      color: 0x444a59,
      physical: true,
      clearcoat: 0.32,
      clearcoatRoughness: 0.44,
      wet: true,
    });
  }
  get sidewalk() {
    return this.make('sidewalk', { set: 'sidewalk', color: 0x7c8496 });
  }
  get curb() {
    return this.make('curb', { set: 'concrete', color: 0x8f95a6, roughness: 0.95 });
  }
  get roadLine() {
    return this.make('roadLine', { set: 'concrete', color: 0xb6bdcb, roughness: 0.9, metalness: 0 });
  }
  get facadeBase() {
    return this.make('facadeBase', { set: 'concrete', color: 0x4a5060 });
  }
  get concrete() {
    return this.make('concrete', { set: 'concrete', color: 0x7e8494 });
  }
  get concreteDark() {
    return this.make('concreteDark', { set: 'concrete', color: 0x5c6272 });
  }
  get barrier() {
    return this.make('barrier', { set: 'concrete', color: 0x8a8f9e });
  }
  get debris() {
    return this.make('debris', { set: 'concrete', color: 0x6c7282 });
  }
  get metal() {
    return this.make('metal', { set: 'metal', color: 0xc2cad8, roughness: 1, metalness: 1 });
  }
  get metalDark() {
    return this.make('metalDark', { set: 'metal', color: 0x7b8494, roughness: 1, metalness: 1 });
  }
  get tire() {
    return this.make('tire', { set: 'asphalt', color: 0x30333b });
  }
  get carGlass() {
    return this.make('carGlass', {
      set: 'glass',
      color: 0x223146,
      physical: true,
      clearcoat: 1,
      clearcoatRoughness: 0.06,
      metalness: 0,
    });
  }
  get carGrey() {
    return this.make('carGrey', {
      set: 'carpaint',
      color: 0x49505f,
      physical: true,
      clearcoat: 0.9,
      clearcoatRoughness: 0.12,
      metalness: 1,
    });
  }
  get carRed() {
    return this.make('carRed', {
      set: 'carpaint',
      color: 0x6a2e38,
      physical: true,
      clearcoat: 0.9,
      clearcoatRoughness: 0.12,
      metalness: 1,
    });
  }
  get carBlue() {
    return this.make('carBlue', {
      set: 'carpaint',
      color: 0x2f4258,
      physical: true,
      clearcoat: 0.9,
      clearcoatRoughness: 0.12,
      metalness: 1,
    });
  }
  get windowDark() {
    return this.make('windowDark', {
      set: 'glass',
      color: 0x121b2a,
      physical: true,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
      metalness: 0,
      normalScale: 0.5,
    });
  }
  get windowLit() {
    return this.make('windowLit', {
      set: 'window',
      color: 0x18222e,
      roughness: 1,
      metalness: 0,
      emissive: 0xbfe6ff,
      emissiveIntensity: 1.75,
      emissiveMap: true,
      normalScale: 0.3,
    });
  }
  get windowWarm() {
    return this.make('windowWarm', {
      set: 'window',
      color: 0x241c16,
      roughness: 1,
      metalness: 0,
      emissive: 0xffc48c,
      emissiveIntensity: 1.45,
      emissiveMap: true,
      normalScale: 0.3,
    });
  }
  get buildingA() {
    return this.make('buildingA', { set: 'brick', color: 0x7c8294 });
  }
  get buildingB() {
    return this.make('buildingB', { set: 'concrete', color: 0x858b9c });
  }
  get buildingC() {
    return this.make('buildingC', { set: 'plaster', color: 0x827e8c });
  }
  get buildingD() {
    return this.make('buildingD', { set: 'brick', color: 0x6d7386 });
  }
  get buildingE() {
    return this.make('buildingE', { set: 'concrete', color: 0x7a8093 });
  }
  get lampPole() {
    return this.make('lampPole', { set: 'metal', color: 0x6f7888, roughness: 0.9, metalness: 1 });
  }
  get lampHead() {
    return this.make('lampHead', {
      set: 'metal',
      color: 0x4a5262,
      roughness: 0.8,
      metalness: 1,
      // FASE 5.1 — aceso azul-frio em vez de branco (não clipa no bloom).
      emissive: 0xb4d0ff,
      emissiveIntensity: 1.5,
    });
  }
  get signCyan() {
    return this.make('signCyan', {
      set: 'metal',
      color: 0x2a3a44,
      roughness: 0.8,
      metalness: 1,
      emissive: 0x6fe6ff,
      emissiveIntensity: 1.6,
    });
  }
  get alleySign() {
    return this.make('alleySign', {
      set: 'metal',
      color: 0x40323c,
      roughness: 0.8,
      metalness: 1,
      emissive: 0xff4fd8,
      emissiveIntensity: 1.6,
    });
  }
  get portalStone() {
    return this.make('portalStone', { set: 'stone', color: 0x7c7e96 });
  }
  get portalRing() {
    return this.make('portalRing', {
      set: 'metal',
      color: 0x32414f,
      roughness: 0.7,
      metalness: 0.9,
      emissive: 0x4fe9ff,
      emissiveIntensity: 3.0,
    });
  }
  get portalRune() {
    return this.make('portalRune', {
      set: 'metal',
      color: 0x3e2a3c,
      roughness: 0.7,
      metalness: 0.9,
      emissive: 0xff58da,
      emissiveIntensity: 2.2,
    });
  }
  get arenaFloor() {
    return this.make('arenaFloor', {
      set: 'arenaFloor',
      color: 0x666484,
      physical: true,
      clearcoat: 0.3,
      clearcoatRoughness: 0.52,
      wet: true,
    });
  }
  get arenaFloorTrim() {
    return this.make('arenaFloorTrim', { set: 'stone', color: 0x6a6884 });
  }
  get arenaStone() {
    return this.make('arenaStone', { set: 'stone', color: 0x77759a });
  }
  get arenaRune() {
    return this.make('arenaRune', {
      set: 'stone',
      color: 0x2a2740,
      roughness: 0.8,
      emissive: 0x8d5cff,
      emissiveIntensity: 1.5,
    });
  }
  /** Variante mais discreta para anéis e raias do piso (não compete com o obelisco). */
  get arenaRuneDim() {
    return this.make('arenaRuneDim', {
      set: 'stone',
      color: 0x2a2740,
      roughness: 0.8,
      emissive: 0x7a4fe6,
      emissiveIntensity: 0.8,
    });
  }
  get obelisk() {
    return this.make('obelisk', { set: 'stone', color: 0x55536e, roughness: 0.85 });
  }
  get obeliskCore() {
    return this.make('obeliskCore', {
      set: 'stone',
      color: 0x3c2a40,
      roughness: 0.8,
      emissive: 0xff4fd8,
      emissiveIntensity: 2.8,
    });
  }
  get crimson() {
    return this.make('crimson', {
      set: 'cloth',
      color: 0xb23a4e,
      sss: { color: 0xff5a48, strength: 1.5, power: 2.0, rim: 0.4 },
    });
  }

  /** Material básico aditivo (FX/energia — continua sem PBR de propósito). */
  additive(color: number, opacity: number): THREE.MeshBasicMaterial {
    return new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      // FX aditivos não entram na neblina (senão o fog "soma" cor e lava o brilho).
      fog: false,
    });
  }
}

/**
 * Singleton: as texturas são geradas uma única vez no carregamento do módulo.
 * O painel (H) ajusta os parâmetros via `applyTuning` a cada frame.
 */
export const materials = new ProceduralMaterials(8);
