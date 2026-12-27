import * as THREE from 'three';
import type { AttackDef, SpiritBurstDef } from '../config/combat';
import type { ThirdPersonCamera } from '../camera/ThirdPersonCamera';
import type { Player } from '../player/Player';
import type { Hud } from '../ui/Hud';
import type { World } from '../world/World';
import { clamp, wrapAngle } from '../utils/math';
import { CombatFx } from './CombatFx';
import { Enemy, type EnemyConfig } from './Enemy';
import type { EnemySnapshot } from './types';

/**
 * Sistema de combate: resolve golpes do jogador (cone frontal com soft-lock),
 * o corte espiritual em área, golpes dos inimigos (via Enemy), hitstop,
 * tremor de câmera e números de dano. Também mantém a lista de inimigos.
 */
export class CombatSystem {
  readonly fx = new CombatFx();
  readonly enemies: Enemy[] = [];

  private pendingHitStop = 0;
  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpPos = new THREE.Vector3();

  constructor(
    scene: THREE.Scene,
    private readonly world: World,
    private readonly player: Player,
    private readonly camera: ThirdPersonCamera,
    readonly hud: Hud,
  ) {
    scene.add(this.fx.group);

    for (let i = 0; i < world.enemySpawns.length; i++) {
      const s = world.enemySpawns[i];
      const zone = world.getZone(s.zone);
      const elite = s.name.startsWith('Arauto') || s.name.startsWith('Sentinela');
      const cfg: EnemyConfig = {
        id: i + 1,
        name: s.name,
        spawn: new THREE.Vector3(s.x, 0, s.z),
        zone,
        elite,
      };
      this.enemies.push(new Enemy(scene, world.collision, cfg));
    }
  }

  get aliveCount(): number {
    let n = 0;
    for (const e of this.enemies) if (e.alive) n++;
    return n;
  }

  consumeHitStop(): number {
    const t = this.pendingHitStop;
    this.pendingHitStop = 0;
    return t;
  }

  /** Inimigo mais bem posicionado dentro do cone frontal (direção normalizada). */
  findSoftTarget(pos: THREE.Vector3, yaw: number, range: number, maxAngle: number): THREE.Vector3 | null {
    let best: Enemy | null = null;
    let bestScore = Infinity;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const dx = e.x - pos.x;
      const dz = e.z - pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.001 || dist > range + e.radius) continue;
      const ang = Math.abs(wrapAngle(Math.atan2(dx, dz) - yaw));
      if (ang > maxAngle) continue;
      const score = dist * 0.6 + ang * 1.6;
      if (score < bestScore) {
        bestScore = score;
        best = e;
      }
    }
    if (!best) return null;
    return this.tmpDir.set(best.x - pos.x, 0, best.z - pos.z).normalize();
  }

  /** Golpe corpo a corpo do jogador (corte ou talho). */
  resolvePlayerAttack(player: Player, def: AttackDef, _comboIndex: number): void {
    const x = player.position.x;
    const z = player.position.z;
    const fx = Math.sin(player.yaw);
    const fz = Math.cos(player.yaw);
    this.fx.spawnPlayerSlash(x, z, fx, fz, def);

    const heavy = def.kind === 'heavy' || def.id === 'light-3';
    let hits = 0;

    for (const e of this.enemies) {
      if (!e.alive) continue;
      const dx = e.x - x;
      const dz = e.z - z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.001 || dist > def.range + e.radius) continue;
      const dot = (dx * fx + dz * fz) / dist;
      if (Math.acos(clamp(dot, -1, 1)) > def.halfAngle + 0.12) continue;

      const nx = dx / dist;
      const nz = dz / dist;
      const killed = e.takeDamage(def.damage, nx, nz, def.knockback, heavy);
      hits++;
      this.hud.damageNumber(
        this.tmpPos.set(e.x, e.y + e.headHeight * 0.96, e.z),
        def.damage,
        heavy ? 'heavy' : 'hit',
        this.camera.camera,
      );
      this.fx.spawnHitSpark(e.x - nx * 0.25, e.y + 1.45, e.z - nz * 0.25, heavy ? 0x9befff : 0xe6f8ff);
      if (killed) this.fx.spawnHitSpark(e.x, e.y + 0.5, e.z, 0xff7fe6);
    }

    if (hits > 0) {
      player.addSpirit(5 * hits);
      this.pendingHitStop = Math.max(this.pendingHitStop, def.hitStop);
      this.camera.addTrauma(def.trauma);
      this.camera.pulseZoom(0.18);
    } else {
      this.camera.addTrauma(0.04);
    }
  }

  /** Corte espiritual: explosão radial que atinge todos em volta. */
  resolveSpiritBurst(player: Player, def: SpiritBurstDef): void {
    const x = player.position.x;
    const z = player.position.z;
    this.fx.spawnSpiritBurst(x, z);
    let hits = 0;

    for (const e of this.enemies) {
      if (!e.alive) continue;
      const dx = e.x - x;
      const dz = e.z - z;
      const dist = Math.hypot(dx, dz);
      if (dist > def.radius + e.radius) continue;
      const nx = dist > 0.001 ? dx / dist : 0;
      const nz = dist > 0.001 ? dz / dist : 1;
      const killed = e.takeDamage(def.damage, nx, nz, def.knockback, true);
      hits++;
      this.hud.damageNumber(
        this.tmpPos.set(e.x, e.y + e.headHeight * 0.96, e.z),
        def.damage,
        'spirit',
        this.camera.camera,
      );
      this.fx.spawnHitSpark(e.x, e.y + 1.2, e.z, 0xff9bee);
      if (killed) this.fx.spawnHitSpark(e.x, e.y + 0.5, e.z, 0xff7fe6);
    }

    this.pendingHitStop = Math.max(this.pendingHitStop, def.hitStop);
    this.camera.addTrauma(0.85);
    void hits;
  }

  onSkillStart(_player: Player): void {
    this.camera.addTrauma(0.12);
  }

  onPlayerDamaged(amount: number, worldPos: THREE.Vector3): void {
    this.hud.damageNumber(worldPos, amount, 'player', this.camera.camera);
    this.hud.flashDamage();
  }

  onPlayerDied(): void {
    this.hud.setDeath(true);
  }

  onPlayerRespawn(): void {
    this.hud.setDeath(false);
  }

  spawnEnemySlash(enemy: Enemy, dirX: number, dirZ: number): void {
    this.fx.spawnEnemySlash(enemy.x, enemy.z, dirX, dirZ);
  }

  showDodgeText(pos: THREE.Vector3): void {
    this.hud.damageNumber(this.tmpPos.set(pos.x, pos.y + 2.05, pos.z), 'Esquiva', 'miss', this.camera.camera);
  }

  /** Existe inimigo engajado perto o suficiente para enquadramento de combate? */
  isInCombat(pos: THREE.Vector3): boolean {
    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (e.state === 'idle' || e.state === 'return') continue;
      const dx = e.x - pos.x;
      const dz = e.z - pos.z;
      if (dx * dx + dz * dz < 15 * 15) return true;
    }
    return false;
  }

  update(dt: number, time: number): void {
    for (let i = 0; i < this.enemies.length; i++) {
      this.enemies[i].update(dt, time, this.player, this.enemies, this);
    }

    // Colisão corporal jogador↔inimigos (não durante esquiva, para permitir atravessar)
    if (!this.player.isDead && this.player.state !== 'dodge' && !this.player.frozen) {
      for (const e of this.enemies) e.pushPlayer(this.player);
    }

    this.fx.update(dt);
  }

  snapshots(): EnemySnapshot[] {
    return this.enemies.map((e) => e.snapshot());
  }
}
