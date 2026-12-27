import * as THREE from 'three';

export interface BoxCollider {
  box: THREE.Box3;
  tag: string;
}

/**
 * Colisão da Fase 1: caixas AABB para o mundo (paredes, prédios, props)
 * e um corpo cilíndrico (círculo em XZ) para personagens.
 */
export class CollisionWorld {
  readonly colliders: BoxCollider[] = [];
  private readonly ray = new THREE.Ray();
  private readonly hitPoint = new THREE.Vector3();

  addBox(
    cx: number,
    cz: number,
    sizeX: number,
    sizeZ: number,
    height: number,
    tag = 'bloco',
    baseY = 0,
  ): BoxCollider {
    const box = new THREE.Box3(
      new THREE.Vector3(cx - sizeX / 2, baseY, cz - sizeZ / 2),
      new THREE.Vector3(cx + sizeX / 2, baseY + height, cz + sizeZ / 2),
    );
    const collider: BoxCollider = { box, tag };
    this.colliders.push(collider);
    return collider;
  }

  /** Empurra um círculo em XZ para fora de todas as caixas. */
  resolveCircle(pos: THREE.Vector3, radius: number): boolean {
    let collided = false;
    for (let i = 0; i < this.colliders.length; i++) {
      const b = this.colliders[i].box;
      // Descarta caixas muito acima do corpo (sem relevância na Fase 1).
      if (b.min.y > 2.2) continue;

      const nx = Math.max(b.min.x, Math.min(pos.x, b.max.x));
      const nz = Math.max(b.min.z, Math.min(pos.z, b.max.z));
      let dx = pos.x - nx;
      let dz = pos.z - nz;
      const d2 = dx * dx + dz * dz;

      if (d2 >= radius * radius) continue;
      collided = true;

      if (d2 > 1e-8) {
        const d = Math.sqrt(d2);
        const push = radius - d;
        pos.x += (dx / d) * push;
        pos.z += (dz / d) * push;
      } else {
        // Centro dentro da caixa: sai pelo eixo de menor penetração.
        const left = pos.x - b.min.x;
        const right = b.max.x - pos.x;
        const back = pos.z - b.min.z;
        const front = b.max.z - pos.z;
        const m = Math.min(left, right, back, front);
        if (m === left) pos.x = b.min.x - radius;
        else if (m === right) pos.x = b.max.x + radius;
        else if (m === back) pos.z = b.min.z - radius;
        else pos.z = b.max.z + radius;
      }
    }
    return collided;
  }

  /** Raycast (câmera) contra as caixas. Retorna a distância do primeiro impacto. */
  raycast(origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number): number | null {
    this.ray.origin.copy(origin);
    this.ray.direction.copy(dir);
    let nearest: number | null = null;
    for (let i = 0; i < this.colliders.length; i++) {
      const hit = this.ray.intersectBox(this.colliders[i].box, this.hitPoint);
      if (!hit) continue;
      const dist = hit.distanceTo(origin);
      if (dist <= maxDist && (nearest === null || dist < nearest)) nearest = dist;
    }
    return nearest;
  }

  /** Grupo de wireframes para depuração (toggle no painel). */
  buildDebugGroup(): THREE.Group {
    const group = new THREE.Group();
    group.name = 'collider-debug';
    const material = new THREE.LineBasicMaterial({
      color: 0x53e7ff,
      transparent: true,
      opacity: 0.55,
      depthTest: false,
    });
    for (const { box } of this.colliders) {
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const geometry = new THREE.EdgesGeometry(new THREE.BoxGeometry(size.x, size.y, size.z));
      const lines = new THREE.LineSegments(geometry, material);
      lines.position.copy(center);
      lines.renderOrder = 999;
      group.add(lines);
    }
    return group;
  }
}
