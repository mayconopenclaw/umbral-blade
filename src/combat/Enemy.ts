import * as THREE from 'three';
import { ENEMY_ATTACK } from '../config/combat';
import type { CollisionWorld } from '../physics/CollisionWorld';
import type { Player } from '../player/Player';
import type { ZoneDef } from '../world/World';
import { clamp, damp, dampAngle } from '../utils/math';
import { EnemyRig } from './EnemyRig';
import { createContactShadow } from '../fx/ContactShadows';
import type { EnemySnapshot, EnemyState } from './types';
import type { CombatSystem } from './CombatSystem';

export interface EnemyConfig {
  id: number;
  name: string;
  spawn: THREE.Vector3;
  zone: ZoneDef;
  elite?: boolean;
}

/**
 * Guerreiro Sombrio: IA simples de corpo a corpo (idle → chase → windup →
 * attack → recover), com retorno ao spawn, separação entre pares, stagger
 * e morte com afundamento no chão.
 */
export class Enemy {
  readonly id: number;
  readonly name: string;
  readonly zone: ZoneDef;
  readonly rig: EnemyRig;
  readonly radius = 0.46;
  readonly headHeight: number;

  hp: number;
  maxHp: number;
  alive = true;
  state: EnemyState = 'idle';
  stateTime = 0;
  aggro = false;
  yaw = 0;

  private readonly pos = new THREE.Vector3();
  private readonly home = new THREE.Vector3();
  private readonly vel = new THREE.Vector3();
  private attackCooldown = 0;
  private strikeDone = false;
  private hitCount = 0;
  private hidden = false;
  private deadT = 0;
  private flinch = 0;

  constructor(
    scene: THREE.Scene,
    private readonly collision: CollisionWorld,
    cfg: EnemyConfig,
  ) {
    this.id = cfg.id;
    this.name = cfg.name;
    this.zone = cfg.zone;
    const scale = cfg.elite ? 1.1 : 1;
    this.headHeight = 2.45 * scale;
    this.maxHp = cfg.elite ? 74 : 58;
    this.hp = this.maxHp;
    this.home.copy(cfg.spawn);
    this.pos.copy(cfg.spawn);
    this.pos.y = cfg.zone.groundAt(cfg.spawn.x, cfg.spawn.z);
    this.rig = new EnemyRig(scale);
    this.rig.place(this.pos.x, this.pos.y, this.pos.z, this.yaw);
    scene.add(this.rig.root);
    // FASE 5.1 — sombra de contato (blob), um pouco maior para os inimigos.
    this.rig.root.add(createContactShadow(1.85, 0.6));
  }

  get x(): number {
    return this.pos.x;
  }
  get y(): number {
    return this.pos.y;
  }
  get z(): number {
    return this.pos.z;
  }
  get position(): THREE.Vector3 {
    return this.pos;
  }
  get visible(): boolean {
    return !this.hidden;
  }

  /** Deve exibir barra de vida? (agro ou danificado) */
  get showBar(): boolean {
    if (!this.alive) return false;
    if (this.hp < this.maxHp - 0.5) return true;
    return (
      this.state === 'chase' ||
      this.state === 'windup' ||
      this.state === 'attack' ||
      this.state === 'recover' ||
      this.state === 'stagger'
    );
  }

  getBarPosition(out: THREE.Vector3): THREE.Vector3 {
    return out.set(this.pos.x, this.pos.y + this.headHeight, this.pos.z);
  }

  private setState(state: EnemyState): void {
    this.state = state;
    this.stateTime = 0;
  }

  /** Aplica dano. Retorna true se o inimigo morreu com este golpe. */
  takeDamage(amount: number, dirX: number, dirZ: number, knockback: number, heavy: boolean): boolean {
    if (!this.alive) return false;
    this.hp = Math.max(0, this.hp - amount);
    this.aggro = true;
    this.rig.flashHit();
    this.flinch = 1;
    this.hitCount++;

    if (this.state === 'idle' || this.state === 'return') this.setState('chase');

    this.vel.x += dirX * knockback;
    this.vel.z += dirZ * knockback;

    if (this.hp <= 0) {
      this.alive = false;
      this.state = 'dead';
      this.stateTime = 0;
      this.deadT = 0;
      this.aggro = false;
      this.vel.multiplyScalar(0.55);
      return true;
    }

    if (heavy || this.hitCount % 3 === 0) this.setState('stagger');
    return false;
  }

  update(dt: number, time: number, player: Player, peers: Enemy[], combat: CombatSystem): void {
    if (this.hidden) return;
    this.stateTime += dt;
    const pos = this.pos;
    const ground = this.zone.groundAt(pos.x, pos.z);

    // ── Morto: queda + afundamento ───────────────────────
    if (!this.alive) {
      this.deadT = clamp(this.stateTime / 1.05, 0, 1);
      const decay = Math.exp(-6 * dt);
      this.vel.x *= decay;
      this.vel.z *= decay;
      pos.x += this.vel.x * dt;
      pos.z += this.vel.z * dt;
      this.collision.resolveCircle(pos, this.radius);
      this.zone.clamp(pos);
      this.rig.update(dt, time, {
        state: 'dead',
        stateTime: this.stateTime,
        speed: 0,
        deadT: clamp(this.deadT / 0.62, 0, 1),
      });
      const sink = this.deadT > 0.62 ? (this.deadT - 0.62) * 1.5 : 0;
      this.rig.place(pos.x, ground - sink, pos.z, this.yaw);
      if (this.deadT >= 1) {
        this.hidden = true;
        this.rig.setVisible(false);
      }
      return;
    }

    // ── IA ───────────────────────────────────────────────
    this.attackCooldown = Math.max(0, this.attackCooldown - dt);

    const dx = player.position.x - pos.x;
    const dz = player.position.z - pos.z;
    const dist = Math.hypot(dx, dz) || 0.001;
    const dirX = dx / dist;
    const dirZ = dz / dist;
    const playerDead = player.isDead;
    const spawnDist = Math.hypot(pos.x - this.home.x, pos.z - this.home.z);

    let desiredVx = 0;
    let desiredVz = 0;
    let faceYaw = this.yaw;
    let facePlayer = false;

    switch (this.state) {
      case 'idle': {
        if (!playerDead && dist < 11) {
          this.aggro = true;
          this.setState('chase');
        }
        break;
      }
      case 'chase': {
        this.aggro = true;
        if (playerDead || spawnDist > 30) {
          this.setState('return');
          break;
        }
        facePlayer = true;
        if (dist > 2.2) {
          const sp = dist > 5.5 ? 4.15 : 3.5;
          desiredVx = dirX * sp;
          desiredVz = dirZ * sp;
        } else if (this.attackCooldown <= 0) {
          this.setState('windup');
        }
        break;
      }
      case 'windup': {
        facePlayer = true;
        if (this.stateTime >= ENEMY_ATTACK.windup) {
          this.setState('attack');
          this.strikeDone = false;
        }
        break;
      }
      case 'attack': {
        if (!this.strikeDone) {
          this.strikeDone = true;
          const fx = Math.sin(this.yaw);
          const fz = Math.cos(this.yaw);
          combat.spawnEnemySlash(this, fx, fz);
          const facingDot = (dx * fx + dz * fz) / dist;
          const inCone =
            dist <= ENEMY_ATTACK.range + 0.2 && facingDot >= Math.cos(ENEMY_ATTACK.halfAngle);
          if (inCone && !playerDead) {
            const wasInvuln = player.invulnerable;
            const applied = player.takeDamage(ENEMY_ATTACK.damage, pos.x, pos.z);
            if (!applied && wasInvuln) combat.showDodgeText(player.position);
          }
        }
        if (this.stateTime >= ENEMY_ATTACK.strike) this.setState('recover');
        break;
      }
      case 'recover': {
        if (this.stateTime >= ENEMY_ATTACK.recover) {
          this.attackCooldown = ENEMY_ATTACK.cooldown + Math.random() * 0.55;
          this.setState('chase');
        }
        break;
      }
      case 'stagger': {
        if (this.stateTime >= 0.32) this.setState('chase');
        break;
      }
      case 'return': {
        if (spawnDist > 0.8) {
          faceYaw = Math.atan2(this.home.x - pos.x, this.home.z - pos.z);
          desiredVx = ((this.home.x - pos.x) / spawnDist) * 3.6;
          desiredVz = ((this.home.z - pos.z) / spawnDist) * 3.6;
        } else {
          this.hp = Math.min(this.maxHp, this.hp + 28 * dt);
          if (!playerDead && dist < 6.5) {
            this.setState('chase');
          } else if (this.hp >= this.maxHp - 0.01) {
            this.aggro = false;
            this.setState('idle');
          }
        }
        if (!playerDead && dist < 6.5) this.setState('chase');
        break;
      }
      case 'dead':
        break;
    }

    if (facePlayer) faceYaw = Math.atan2(dirX, dirZ);

    // ── Movimento + separação ────────────────────────────
    const lambda = this.state === 'stagger' ? 4 : desiredVx !== 0 || desiredVz !== 0 ? 8 : 7;
    this.vel.x = damp(this.vel.x, desiredVx, lambda, dt);
    this.vel.z = damp(this.vel.z, desiredVz, lambda, dt);
    pos.x += this.vel.x * dt;
    pos.z += this.vel.z * dt;

    for (let i = 0; i < peers.length; i++) {
      const other = peers[i];
      if (other === this || !other.alive || other.hidden) continue;
      const sx = pos.x - other.pos.x;
      const sz = pos.z - other.pos.z;
      const d = Math.hypot(sx, sz);
      const minD = this.radius + other.radius + 0.08;
      if (d > 0.0001 && d < minD) {
        const push = (minD - d) * 0.5;
        pos.x += (sx / d) * push;
        pos.z += (sz / d) * push;
      }
    }

    this.collision.resolveCircle(pos, this.radius);
    this.zone.clamp(pos);

    const faceLambda = this.state === 'windup' ? 10 : 7;
    if (this.state === 'chase' || this.state === 'windup' || facePlayer || this.state === 'return') {
      this.yaw = dampAngle(this.yaw, faceYaw, faceLambda, dt);
    }

    pos.y = damp(pos.y, ground, 18, dt);

    this.flinch = Math.max(0, this.flinch - dt * 5.5);
    this.rig.update(dt, time, {
      state: this.state,
      stateTime: this.stateTime,
      speed: Math.hypot(this.vel.x, this.vel.z),
      flinch: this.flinch,
    });
    this.rig.place(pos.x, pos.y, pos.z, this.yaw);
  }

  /** Empurra suavemente o jogador para fora do corpo do inimigo. */
  pushPlayer(player: Player): void {
    if (!this.alive || this.hidden) return;
    const p = player.position;
    const dx = p.x - this.pos.x;
    const dz = p.z - this.pos.z;
    const minD = this.radius + 0.44;
    const d = Math.hypot(dx, dz);
    if (d > 0.0001 && d < minD) {
      const push = minD - d;
      p.x += (dx / d) * push;
      p.z += (dz / d) * push;
      this.collision.resolveCircle(p, 0.42);
      this.zone.clamp(p);
    }
  }

  snapshot(): EnemySnapshot {
    return {
      id: this.id,
      name: this.name,
      state: this.state,
      hp: this.hp,
      maxHp: this.maxHp,
      alive: this.alive,
      x: this.pos.x,
      y: this.pos.y,
      z: this.pos.z,
      zone: this.zone.id,
      aggro: this.aggro,
    };
  }
}
