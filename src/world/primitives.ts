import * as THREE from 'three';

/** Geometrias unitárias compartilhadas por InstancedMesh (UVs 0..1). */
export const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
export const UNIT_CYL = new THREE.CylinderGeometry(1, 1, 1, 12);

/**
 * BoxGeometry com UVs em METROS por face (u/v = tamanho real da face).
 * Ordem das faces do BoxGeometry: +X, -X, +Y, -Y, +Z, -Z (4 vértices cada).
 * Combinada com `texture.repeat = 1/tile`, dá densidade de texel uniforme em
 * qualquer caixa, por maior que seja.
 */
export function boxGeometryMeterUV(sx: number, sy: number, sz: number): THREE.BoxGeometry {
  const geo = new THREE.BoxGeometry(sx, sy, sz);
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const dims: Array<[number, number]> = [
    [sz, sy],
    [sz, sy],
    [sx, sz],
    [sx, sz],
    [sx, sy],
    [sx, sy],
  ];
  for (let f = 0; f < 6; f++) {
    const du = dims[f][0];
    const dv = dims[f][1];
    for (let i = 0; i < 4; i++) {
      const idx = f * 4 + i;
      uv.setXY(idx, uv.getX(idx) * du, uv.getY(idx) * dv);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

const boxCache = new Map<string, THREE.BufferGeometry>();

/** Versão com cache (muitas caixas repetem as mesmas dimensões). */
export function cachedBoxGeometry(sx: number, sy: number, sz: number): THREE.BoxGeometry {
  const key = `${Math.round(sx * 1000)}|${Math.round(sy * 1000)}|${Math.round(sz * 1000)}`;
  let geo = boxCache.get(key);
  if (!geo) {
    geo = boxGeometryMeterUV(sx, sy, sz);
    boxCache.set(key, geo);
  }
  return geo as THREE.BoxGeometry;
}

/**
 * CylinderGeometry com UVs em metros: lateral em (circunferência, altura) e
 * tampas em coordenadas planas. Os vértices laterais vêm primeiro na geração
 * do Three (2 * (radialSegments + 1) com heightSegments = 1).
 */
export function cachedCylinderGeometry(
  radiusTop: number,
  radiusBottom: number,
  height: number,
  radialSegments = 12,
  heightSegments = 1,
  openEnded = false,
): THREE.CylinderGeometry {
  const key = `cyl|${radiusTop}|${radiusBottom}|${height}|${radialSegments}|${heightSegments}|${openEnded}`;
  const hit = boxCache.get(key) as THREE.CylinderGeometry | undefined;
  if (hit) return hit;
  const geo = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, radialSegments, heightSegments, openEnded);
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const sideVerts = (radialSegments + 1) * (heightSegments + 1);
  const avgR = (radiusTop + radiusBottom) * 0.5;
  const circ = 2 * Math.PI * avgR;
  for (let i = 0; i < uv.count; i++) {
    if (i < sideVerts) {
      uv.setXY(i, uv.getX(i) * circ, uv.getY(i) * height);
    } else {
      uv.setXY(i, (uv.getX(i) - 0.5) * 2 * avgR + 0.5, (uv.getY(i) - 0.5) * 2 * avgR + 0.5);
    }
  }
  uv.needsUpdate = true;
  geo.computeBoundingSphere();
  boxCache.set(key, geo);
  return geo;
}

export interface BoxOpts {
  cast?: boolean;
  receive?: boolean;
  rx?: number;
  ry?: number;
  rz?: number;
  /** Desloca as UVs (em metros) para variar o recorte da textura entre peças iguais. */
  uvShift?: [number, number];
}

/** Adiciona uma caixa com UVs em metros (densidade de textura correta). */
export function addBox(
  parent: THREE.Object3D,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
  sx: number,
  sy: number,
  sz: number,
  opts: BoxOpts = {},
): THREE.Mesh {
  let geo = cachedBoxGeometry(sx, sy, sz);
  if (opts.uvShift) {
    geo = geo.clone();
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    const du = opts.uvShift[0];
    const dv = opts.uvShift[1];
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + du, uv.getY(i) + dv);
    uv.needsUpdate = true;
  }
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(x, y, z);
  if (opts.rx) mesh.rotation.x = opts.rx;
  if (opts.ry) mesh.rotation.y = opts.ry;
  if (opts.rz) mesh.rotation.z = opts.rz;
  mesh.castShadow = opts.cast ?? true;
  mesh.receiveShadow = opts.receive ?? true;
  parent.add(mesh);
  return mesh;
}

export interface InstanceXf {
  x: number;
  y: number;
  z: number;
  sx?: number;
  sy?: number;
  sz?: number;
  rx?: number;
  ry?: number;
  rz?: number;
}

/** Cria um InstancedMesh a partir de uma lista de transforms (UVs 0..1). */
export function instanced(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  items: InstanceXf[],
  opts: { cast?: boolean; receive?: boolean } = {},
): THREE.InstancedMesh | null {
  if (items.length === 0) return null;
  const mesh = new THREE.InstancedMesh(geometry, material, items.length);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    dummy.position.set(it.x, it.y, it.z);
    dummy.scale.set(it.sx ?? 1, it.sy ?? 1, it.sz ?? 1);
    dummy.rotation.set(it.rx ?? 0, it.ry ?? 0, it.rz ?? 0);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = opts.cast ?? true;
  mesh.receiveShadow = opts.receive ?? true;
  mesh.computeBoundingSphere();
  parent.add(mesh);
  return mesh;
}
