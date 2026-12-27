import * as THREE from 'three';

export interface MatSpec {
  color: number;
  roughness?: number;
  metalness?: number;
  emissive?: number;
  emissiveIntensity?: number;
  flatShading?: boolean;
}

/**
 * FASE 1 — paleta de blockout: materiais lisos (sem texturas) apenas para
 * validar escala, leitura de silhueta e contraste. A FASE 2 substitui estes
 * materiais por PBR procedurais (albedo/normal/roughness/metalness).
 */
export class BlockoutMaterials {
  private readonly cache = new Map<string, THREE.MeshStandardMaterial>();

  make(key: string, spec: MatSpec): THREE.MeshStandardMaterial {
    const existing = this.cache.get(key);
    if (existing) return existing;
    const material = new THREE.MeshStandardMaterial({
      color: spec.color,
      roughness: spec.roughness ?? 0.86,
      metalness: spec.metalness ?? 0.04,
      emissive: spec.emissive ?? 0x000000,
      emissiveIntensity: spec.emissiveIntensity ?? 1,
      flatShading: spec.flatShading ?? false,
    });
    material.name = `blockout:${key}`;
    this.cache.set(key, material);
    return material;
  }

  get asphalt() {
    return this.make('asphalt', { color: 0x232833, roughness: 0.93 });
  }
  get asphaltDark() {
    return this.make('asphaltDark', { color: 0x1c202a, roughness: 0.95 });
  }
  get sidewalk() {
    return this.make('sidewalk', { color: 0x333948, roughness: 0.9 });
  }
  get curb() {
    return this.make('curb', { color: 0x4a5264, roughness: 0.86 });
  }
  get roadLine() {
    return this.make('roadLine', { color: 0x7a8396, roughness: 0.8 });
  }
  get facadeBase() {
    return this.make('facadeBase', { color: 0x191d28, roughness: 0.9 });
  }
  get concrete() {
    return this.make('concrete', { color: 0x3f4450, roughness: 0.92 });
  }
  get concreteDark() {
    return this.make('concreteDark', { color: 0x2b2f3a, roughness: 0.94 });
  }
  get barrier() {
    return this.make('barrier', { color: 0x565c69, roughness: 0.9 });
  }
  get debris() {
    return this.make('debris', { color: 0x2b303b, roughness: 0.95 });
  }
  get metal() {
    return this.make('metal', { color: 0x3b4252, roughness: 0.5, metalness: 0.35 });
  }
  get metalDark() {
    return this.make('metalDark', { color: 0x232836, roughness: 0.55, metalness: 0.3 });
  }
  get tire() {
    return this.make('tire', { color: 0x0d0f14, roughness: 0.95 });
  }
  get carGlass() {
    return this.make('carGlass', { color: 0x121c2c, roughness: 0.28, metalness: 0.25 });
  }
  get carGrey() {
    return this.make('carGrey', { color: 0x454b59, roughness: 0.6, metalness: 0.2 });
  }
  get carRed() {
    return this.make('carRed', { color: 0x5a343b, roughness: 0.62, metalness: 0.18 });
  }
  get carBlue() {
    return this.make('carBlue', { color: 0x34465a, roughness: 0.6, metalness: 0.2 });
  }
  get windowDark() {
    return this.make('windowDark', { color: 0x0b111c, roughness: 0.3, metalness: 0.15 });
  }
  get windowLit() {
    return this.make('windowLit', {
      color: 0x121a26,
      roughness: 0.4,
      emissive: 0x9fd8ff,
      emissiveIntensity: 1.5,
    });
  }
  get windowWarm() {
    return this.make('windowWarm', {
      color: 0x1a1612,
      roughness: 0.4,
      emissive: 0xffb168,
      emissiveIntensity: 1.25,
    });
  }
  get buildingA() {
    return this.make('buildingA', { color: 0x2b3140, roughness: 0.9 });
  }
  get buildingB() {
    return this.make('buildingB', { color: 0x353c4d, roughness: 0.88 });
  }
  get buildingC() {
    return this.make('buildingC', { color: 0x252a36, roughness: 0.92 });
  }
  get buildingD() {
    return this.make('buildingD', { color: 0x3a3f4d, roughness: 0.9 });
  }
  get buildingE() {
    return this.make('buildingE', { color: 0x2e3545, roughness: 0.9 });
  }
  get lampPole() {
    return this.make('lampPole', { color: 0x2a303d, roughness: 0.55, metalness: 0.3 });
  }
  get lampHead() {
    return this.make('lampHead', {
      color: 0x1a202c,
      roughness: 0.4,
      emissive: 0xcfe2ff,
      emissiveIntensity: 2.4,
    });
  }
  get alleySign() {
    return this.make('alleySign', {
      color: 0x1a0f18,
      roughness: 0.5,
      emissive: 0xff4fd8,
      emissiveIntensity: 1.6,
    });
  }
  get portalStone() {
    return this.make('portalStone', { color: 0x2d3142, roughness: 0.85 });
  }
  get portalRing() {
    return this.make('portalRing', {
      color: 0x0c1b24,
      roughness: 0.35,
      emissive: 0x4fe9ff,
      emissiveIntensity: 3.0,
    });
  }
  get portalRune() {
    return this.make('portalRune', {
      color: 0x1d0f1c,
      roughness: 0.4,
      emissive: 0xff58da,
      emissiveIntensity: 2.2,
    });
  }
  get arenaFloor() {
    return this.make('arenaFloor', { color: 0x191b26, roughness: 0.82 });
  }
  get arenaFloorTrim() {
    return this.make('arenaFloorTrim', { color: 0x23273a, roughness: 0.8 });
  }
  get arenaStone() {
    return this.make('arenaStone', { color: 0x30334a, roughness: 0.9 });
  }
  get arenaRune() {
    return this.make('arenaRune', {
      color: 0x120f22,
      roughness: 0.5,
      emissive: 0x8d5cff,
      emissiveIntensity: 1.5,
    });
  }
  /** Variante mais discreta para anéis e raias do piso (não compete com o obelisco). */
  get arenaRuneDim() {
    return this.make('arenaRuneDim', {
      color: 0x120f22,
      roughness: 0.55,
      emissive: 0x7a4fe6,
      emissiveIntensity: 0.8,
    });
  }
  get obelisk() {
    return this.make('obelisk', { color: 0x1d2030, roughness: 0.68, metalness: 0.12 });
  }
  get obeliskCore() {
    return this.make('obeliskCore', {
      color: 0x220f1e,
      roughness: 0.3,
      emissive: 0xff4fd8,
      emissiveIntensity: 2.8,
    });
  }
  get crimson() {
    return this.make('crimson', { color: 0x6a1f2c, roughness: 0.86 });
  }

  /** Cria um material básico aditivo (usado em FX placeholder da Fase 1). */
  additive(color: number, opacity: number): THREE.MeshBasicMaterial {
    return new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  }
}

export const blockout = new BlockoutMaterials();
