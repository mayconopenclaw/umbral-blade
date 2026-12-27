import * as THREE from 'three';
import { damp } from '../utils/math';
import type { CollisionWorld } from './CollisionWorld';

/**
 * Motor cinemático simples para personagens: velocidade horizontal com
 * aceleração/desaceleração exponencial, integração e resolução contra o mundo.
 */
export class CharacterMotor {
  readonly position = new THREE.Vector3();
  readonly velocity = new THREE.Vector3();
  radius = 0.42;

  constructor(private readonly collision: CollisionWorld) {}

  setPosition(x: number, y: number, z: number): void {
    this.position.set(x, y, z);
    this.velocity.set(0, 0, 0);
  }

  setVelocity(vx: number, vz: number): void {
    this.velocity.x = vx;
    this.velocity.z = vz;
  }

  /** Aproxima a velocidade atual da desejada (XZ) e integra. */
  approach(targetVx: number, targetVz: number, lambda: number, dt: number): void {
    this.velocity.x = damp(this.velocity.x, targetVx, lambda, dt);
    this.velocity.z = damp(this.velocity.z, targetVz, lambda, dt);
  }

  /** Integra a velocidade atual, resolve colisões e retorna a velocidade final. */
  integrate(dt: number): number {
    this.position.x += this.velocity.x * dt;
    this.position.z += this.velocity.z * dt;
    this.collision.resolveCircle(this.position, this.radius);
    return this.speed;
  }

  get speed(): number {
    return Math.hypot(this.velocity.x, this.velocity.z);
  }
}
