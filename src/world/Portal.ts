import * as THREE from 'three';
import { materials as M } from '../materials/ProceduralMaterials';
import { addBox } from './primitives';
import type { PortalAnim, PortalDiscAnim, WorldCtx } from './World';

export interface PortalVisualConfig {
  x: number;
  z: number;
  /** Cor da luz local do portal. */
  lightColor?: number;
  lightIntensity?: number;
}

/**
 * Portal da Fase 1: arco de pedra + anel toroidal emissivo + camadas
 * aditivas de energia (disco externo, arcos espirais e núcleo).
 * A interação (tecla E) é resolvida pelo Game; o vão é bloqueado por colisão.
 */
export function buildPortal(ctx: WorldCtx, cfg: PortalVisualConfig): THREE.Group {
  const group = new THREE.Group();
  group.name = 'portal';
  group.position.set(cfg.x, 0, cfg.z);
  ctx.group.add(group);

  // Pilares e lintel
  addBox(group, M.portalStone, -2.35, 2.3, 0, 0.95, 4.6, 1.05);
  addBox(group, M.portalStone, 2.35, 2.3, 0, 0.95, 4.6, 1.05);
  addBox(group, M.portalStone, 0, 4.98, 0, 6.05, 0.78, 1.15);
  // Base dos pilares
  addBox(group, M.concreteDark, -2.35, 0.2, 0, 1.35, 0.4, 1.45);
  addBox(group, M.concreteDark, 2.35, 0.2, 0, 1.35, 0.4, 1.45);

  // Runas nos pilares
  for (const side of [-1, 1]) {
    for (const y of [1.35, 2.2, 3.05, 3.9]) {
      addBox(group, M.portalRune, side * 2.35, y, 0.53, 0.26, 0.34, 0.06, { cast: false });
    }
  }
  // Runa central no lintel
  addBox(group, M.portalRing, 0, 4.98, 0.6, 1.6, 0.22, 0.06, { cast: false });

  // Anel do portal (torus no plano XY, de frente para +Z)
  const ringMat = (M.portalRing as THREE.MeshStandardMaterial).clone();
  ringMat.name = 'portal-ring-instance';
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.9, 0.14, 14, 56), ringMat);
  ring.position.set(0, 2.45, 0.12);
  ring.castShadow = false;
  ring.receiveShadow = false;
  group.add(ring);

  // Camadas de energia (aditivas, baratas — placeholder até a FASE 4)
  const discSpecs: Array<{
    geo: THREE.BufferGeometry;
    color: number;
    opacity: number;
    z: number;
    speed: number;
    pulse: number;
    phase: number;
  }> = [
    {
      geo: new THREE.CircleGeometry(1.78, 48),
      color: 0x2e9fd8,
      opacity: 0.24,
      z: 0.03,
      speed: 0.25,
      pulse: 0.22,
      phase: 0,
    },
    {
      geo: new THREE.RingGeometry(0.42, 1.52, 40, 1, 0.4, 4.4),
      color: 0xff4fd8,
      opacity: 0.32,
      z: 0.05,
      speed: -0.9,
      pulse: 0.3,
      phase: 1.3,
    },
    {
      geo: new THREE.RingGeometry(0.62, 1.3, 36, 1, 2.2, 2.6),
      color: 0x8ff2ff,
      opacity: 0.3,
      z: 0.055,
      speed: 0.6,
      pulse: 0.25,
      phase: 3.1,
    },
    {
      geo: new THREE.CircleGeometry(0.46, 32),
      color: 0xcff9ff,
      opacity: 0.4,
      z: 0.07,
      speed: 0.15,
      pulse: 0.3,
      phase: 0.8,
    },
  ];

  const discs: PortalDiscAnim[] = [];
  for (const spec of discSpecs) {
    const mat = M.additive(spec.color, spec.opacity);
    const mesh = new THREE.Mesh(spec.geo, mat);
    mesh.position.set(0, 2.45, spec.z);
    mesh.renderOrder = 2;
    group.add(mesh);
    discs.push({
      mesh,
      mat,
      baseOpacity: spec.opacity,
      speed: spec.speed,
      pulse: spec.pulse,
      phase: spec.phase,
    });
  }

  // Anel interno decorativo
  const inner = new THREE.Mesh(
    new THREE.TorusGeometry(1.48, 0.032, 8, 48),
    M.additive(0xff5ad9, 0.5),
  );
  inner.position.set(0, 2.45, 0.17);
  group.add(inner);

  // Luz local (barata: 1 point light por portal)
  const light = new THREE.PointLight(cfg.lightColor ?? 0x52e8ff, cfg.lightIntensity ?? 26, 17, 2);
  light.position.set(0, 2.5, 1.1);
  light.castShadow = false;
  group.add(light);

  // Bloqueia o vão do portal (não atravessa a pé; interage com E)
  ctx.collision.addBox(cfg.x, cfg.z - 0.4, 5.6, 0.7, 6.0, 'portal');

  const anim: PortalAnim = {
    ring,
    inner,
    ringMat,
    discs,
    light,
    baseIntensity: cfg.lightIntensity ?? 26,
    phase: ctx.portalAnims.length * 1.7,
  };
  ctx.portalAnims.push(anim);

  return group;
}
