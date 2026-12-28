import * as THREE from 'three';
import { settings } from '../config/settings';
import { createContactShadow } from '../fx/ContactShadows';
import {
  HEAVY_ATTACK,
  LIGHT_CHAIN,
  SPIRIT_BURST,
  attackByIndex,
  type AttackDef,
} from '../config/combat';
import type { Input } from '../core/Input';
import { CharacterMotor } from '../physics/CharacterMotor';
import type { CollisionWorld } from '../physics/CollisionWorld';
import type { ZoneDef } from '../world/World';
import { clamp, damp, dampAngle, smoothstep, yawForward, yawRight } from '../utils/math';
import { PlayerRig, type RigFrame } from './PlayerRig';
import type { PlayerSnapshot, PlayerState } from './types';
import type { ThirdPersonCamera } from '../camera/ThirdPersonCamera';
import type { CombatSystem } from '../combat/CombatSystem';

type AttackMode = 'light' | 'heavy';

/**
 * Jogador: máquina de estados (idle/move/dodge/attack/skill/hit/dead),
 * motor cinemático, recursos (vida/espírito/stamina), combo de 3 cortes,
 * talho pesado, esquiva com i-frames e corte espiritual.
 * O rig é apenas visual; toda a lógica usa posição + yaw lógicos.
 */
export class Player {
  readonly motor: CharacterMotor;
  readonly rig = new PlayerRig();

  state: PlayerState = 'idle';
  stateTime = 0;
  yaw: number;

  hp: number;
  maxHp: number;
  spirit = 80;
  maxSpirit = 100;
  stamina = 100;
  maxStamina = 100;

  comboIndex = 0;
  attackDef: AttackDef | null = null;
  attackId: string | null = null;
  queuedAttack: AttackMode | null = null;
  skillCooldown = 0;

  frozen = false;
  zone: ZoneDef;

  private attackHitResolved = false;
  private skillBurstDone = false;
  private dodging = false;
  private dodgeIframe = false;
  private dodgeDir = new THREE.Vector3(0, 0, -1);
  private invuln = 0;
  private staminaDelay = 0;

  private wishX = 0;
  private wishZ = 0;
  private wishMag = 0;
  private hasWish = false;
  private sprinting = false;

  private combat: CombatSystem | null = null;
  private readonly camera: ThirdPersonCamera;

  private readonly tmpF = new THREE.Vector3();
  private readonly tmpR = new THREE.Vector3();
  private readonly rigFrame: RigFrame = { state: 'idle', speed: 0, stateTime: 0 };
  private readonly barPos = new THREE.Vector3();

  constructor(scene: THREE.Scene, collision: CollisionWorld, zone: ZoneDef, camera: ThirdPersonCamera) {
    this.zone = zone;
    this.camera = camera;
    this.motor = new CharacterMotor(collision);
    this.maxHp = settings.player.maxHp;
    this.hp = this.maxHp;
    this.yaw = zone.spawnYaw;

    const spawn = zone.spawn;
    this.motor.setPosition(spawn.x, zone.groundAt(spawn.x, spawn.z), spawn.z);
    this.rig.place(spawn.x, spawn.y, spawn.z, this.yaw);
    scene.add(this.rig.root);
    // FASE 5.1 — sombra de contato (blob) para assentar os pés no chão.
    this.rig.root.add(createContactShadow(1.6, 0.62));
  }

  bindCombat(combat: CombatSystem): void {
    this.combat = combat;
  }

  get position(): THREE.Vector3 {
    return this.motor.position;
  }

  get isDead(): boolean {
    return this.state === 'dead';
  }

  get invulnerable(): boolean {
    return this.invuln > 0 || (this.dodging && this.dodgeIframe) || this.skillInvulnerable;
  }

  /** O corte espiritual tem "poise": invulnerável até o instante da explosão. */
  private get skillInvulnerable(): boolean {
    return this.state === 'skill' && this.stateTime <= SPIRIT_BURST.burstAt + 0.1;
  }

  /** Coloca o jogador em outro ponto/zona (spawn, portal, testes). */
  placeAt(x: number, y: number, z: number, yaw: number): void {
    this.motor.setPosition(x, y, z);
    this.yaw = yaw;
    this.state = 'idle';
    this.stateTime = 0;
    this.attackDef = null;
    this.attackId = null;
    this.queuedAttack = null;
    this.comboIndex = 0;
    this.dodging = false;
    this.dodgeIframe = false;
    this.queuedAttack = null;
    this.invuln = 0.4;
    this.sprinting = false;
    this.hasWish = false;
    this.rig.place(x, y, z, yaw);
  }

  setZone(zone: ZoneDef): void {
    this.zone = zone;
  }

  addSpirit(amount: number): void {
    this.spirit = clamp(this.spirit + amount, 0, this.maxSpirit);
  }

  /** Dano recebido de inimigos. Retorna true se o dano foi aplicado. */
  takeDamage(amount: number, fromX: number, fromZ: number): boolean {
    if (this.state === 'dead' || this.frozen) return false;
    if (settings.debug.invincible) return false;
    if (this.dodging && this.dodgeIframe) return false;
    if (this.invuln > 0 || this.skillInvulnerable) return false;

    this.hp = Math.max(0, this.hp - amount);
    this.invuln = settings.player.invulnAfterHit;
    this.staminaDelay = 0.5;
    this.combat?.onPlayerDamaged(amount, this.barPos.set(this.motor.position.x, this.motor.position.y + 1.95, this.motor.position.z));

    const dx = this.motor.position.x - fromX;
    const dz = this.motor.position.z - fromZ;
    const len = Math.hypot(dx, dz) || 1;
    this.motor.setVelocity((dx / len) * 6.2, (dz / len) * 6.2);
    this.camera.addTrauma(0.5);

    if (this.hp <= 0) {
      this.enterDead();
      return true;
    }
    this.state = 'hit';
    this.stateTime = 0;
    this.attackDef = null;
    this.attackId = null;
    this.queuedAttack = null;
    this.dodging = false;
    this.dodgeIframe = false;
    return true;
  }

  respawn(): void {
    this.hp = this.maxHp;
    this.spirit = Math.max(this.spirit, 80);
    this.stamina = this.maxStamina;
    this.skillCooldown = 0;
    const spawn = this.zone.spawn;
    this.placeAt(spawn.x, this.zone.groundAt(spawn.x, spawn.z), spawn.z, this.zone.spawnYaw);
    this.invuln = 1.2;
    this.combat?.onPlayerRespawn();
  }

  private enterDead(): void {
    this.state = 'dead';
    this.stateTime = 0;
    this.attackDef = null;
    this.attackId = null;
    this.queuedAttack = null;
    this.dodging = false;
    this.dodgeIframe = false;
    this.motor.setVelocity(0, 0);
    this.combat?.onPlayerDied();
  }

  update(dt: number, input: Input, cameraYaw: number, time: number): void {
    const p = settings.player;
    this.stateTime += dt;
    this.invuln = Math.max(0, this.invuln - dt);
    this.skillCooldown = Math.max(0, this.skillCooldown - dt);
    this.staminaDelay = Math.max(0, this.staminaDelay - dt);
    this.dodgeIframe = false;

    const pos = this.motor.position;

    if (this.frozen) {
      this.motor.setVelocity(0, 0);
      this.updateRig(dt, time);
      return;
    }

    if (this.state === 'dead') {
      this.motor.approach(0, 0, 10, dt);
      this.motor.integrate(dt);
      this.zone.clamp(pos);
      pos.y = damp(pos.y, this.zone.groundAt(pos.x, pos.z), 22, dt);
      this.updateRig(dt, time);
      if (input.wasPressed('KeyR')) this.respawn();
      return;
    }

    // ── Direção desejada relativa à câmera ───────────────
    const axis = input.getMoveAxis();
    yawForward(cameraYaw, this.tmpF);
    yawRight(cameraYaw, this.tmpR);
    let wx = this.tmpR.x * axis.x + this.tmpF.x * axis.y;
    let wz = this.tmpR.z * axis.x + this.tmpF.z * axis.y;
    const wl = Math.hypot(wx, wz);
    this.hasWish = wl > 1e-4;
    if (this.hasWish) {
      wx /= wl;
      wz /= wl;
    }
    this.wishX = wx;
    this.wishZ = wz;
    this.wishMag = Math.min(1, Math.hypot(axis.x, axis.y));

    const shift = input.isDown('ShiftLeft') || input.isDown('ShiftRight');
    this.sprinting = shift && this.hasWish && this.stamina > 0.5;

    // ── Gatilhos a partir de idle/move ───────────────────
    if (this.state === 'idle' || this.state === 'move') {
      if (input.wasPressed('Space') && this.stamina >= p.dodgeCost) {
        this.startDodge();
      } else if (input.wasMousePressed(0)) {
        this.beginAttack('light', 0);
      } else if (input.wasMousePressed(2)) {
        this.beginAttack('heavy', 0);
      } else if (input.wasPressed('KeyQ')) {
        this.tryStartSkill();
      }
    }

    switch (this.state) {
      case 'idle':
      case 'move':
        this.updateLocomotion(dt);
        break;
      case 'dodge':
        this.updateDodge(dt, input);
        break;
      case 'attack':
        this.updateAttack(dt, input);
        break;
      case 'skill':
        this.updateSkill(dt);
        break;
      case 'hit':
        this.updateHit(dt);
        break;
      default:
        break;
    }

    // Regeneração
    if (this.staminaDelay <= 0 && this.state !== 'dodge' && this.state !== 'attack' && this.state !== 'skill') {
      this.stamina = Math.min(this.maxStamina, this.stamina + p.staminaRegen * dt);
    }
    if (this.state !== 'skill') {
      this.spirit = Math.min(this.maxSpirit, this.spirit + p.spiritRegen * dt);
    }

    this.zone.clamp(pos);
    pos.y = damp(pos.y, this.zone.groundAt(pos.x, pos.z), 22, dt);

    this.updateRig(dt, time);
  }

  // ── Estados ────────────────────────────────────────────

  private updateLocomotion(dt: number): void {
    const p = settings.player;
    if (this.sprinting) {
      this.stamina = Math.max(0, this.stamina - p.sprintCost * dt);
      this.staminaDelay = 0.45;
      if (this.stamina <= 0) this.sprinting = false;
    }
    const speed = this.sprinting ? p.sprintSpeed : p.moveSpeed;
    const tvx = this.wishX * speed * this.wishMag;
    const tvz = this.wishZ * speed * this.wishMag;
    this.motor.approach(tvx, tvz, this.hasWish ? p.accel : p.decel, dt);
    this.motor.integrate(dt);

    if (this.hasWish) {
      const targetYaw = Math.atan2(this.wishX, this.wishZ);
      this.yaw = dampAngle(this.yaw, targetYaw, 15, dt);
    }

    const next: PlayerState = this.hasWish || this.motor.speed > 0.45 ? 'move' : 'idle';
    if (next !== this.state) {
      this.state = next;
      this.stateTime = 0;
    }
  }

  private startDodge(): void {
    const p = settings.player;
    if (this.stamina < p.dodgeCost) return;
    let dx = this.wishX;
    let dz = this.wishZ;
    if (!this.hasWish) {
      // Esquiva para trás em relação ao olhar do personagem
      dx = -Math.sin(this.yaw);
      dz = -Math.cos(this.yaw);
    }
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    this.dodgeDir.set(dx, 0, dz);
    this.yaw = Math.atan2(dx, dz);
    this.state = 'dodge';
    this.stateTime = 0;
    this.dodging = true;
    this.stamina = Math.max(0, this.stamina - p.dodgeCost);
    this.staminaDelay = 0.6;
    this.attackDef = null;
    this.attackId = null;
    this.queuedAttack = null;
    this.comboIndex = 0;
    this.motor.setVelocity(dx * p.dodgeSpeed, dz * p.dodgeSpeed);
    this.camera.addTrauma(0.1);
    this.camera.pulseZoom(0.24);
  }

  private updateDodge(dt: number, input: Input): void {
    const p = settings.player;
    const t = clamp(this.stateTime / p.dodgeDuration, 0, 1);
    this.dodgeIframe = this.stateTime >= p.dodgeIframeStart && this.stateTime <= p.dodgeIframeEnd;
    const sp = p.dodgeSpeed * (1 - 0.84 * smoothstep(0.12, 1, t));
    this.motor.setVelocity(this.dodgeDir.x * sp, this.dodgeDir.z * sp);
    this.motor.integrate(dt);

    // Buffer de ataque no fim da esquiva (cancelamento suave)
    if (this.stateTime > p.dodgeDuration * 0.72) {
      if (input.wasMousePressed(0)) this.queuedAttack = 'light';
      else if (input.wasMousePressed(2)) this.queuedAttack = 'heavy';
    }

    if (this.stateTime >= p.dodgeDuration) {
      this.dodging = false;
      this.dodgeIframe = false;
      const q = this.queuedAttack;
      this.queuedAttack = null;
      if (q) this.beginAttack(q, 0);
      else {
        this.state = 'idle';
        this.stateTime = 0;
      }
    }
  }

  private updateHit(dt: number): void {
    this.motor.approach(0, 0, 9, dt);
    this.motor.integrate(dt);
    if (this.stateTime >= 0.3) {
      this.state = 'idle';
      this.stateTime = 0;
    }
  }

  /** Inicia um golpe. kind/index definem o corte ou o talho pesado. */
  beginAttack(kind: AttackMode, index: number): void {
    const def = attackByIndex(index, kind);
    this.state = 'attack';
    this.stateTime = 0;
    this.attackDef = def;
    this.attackId = def.id;
    this.comboIndex = kind === 'light' ? index : 0;
    this.attackHitResolved = false;
    this.queuedAttack = null;
    this.dodging = false;
    this.dodgeIframe = false;
    this.staminaDelay = 0.5;

    // Soft-lock: encara o inimigo mais próximo no cone frontal; senão o input.
    let dx = Math.sin(this.yaw);
    let dz = Math.cos(this.yaw);
    const target = this.combat?.findSoftTarget(this.motor.position, this.yaw, 5.0, 1.25) ?? null;
    if (target) {
      dx = target.x;
      dz = target.z;
    } else if (this.hasWish) {
      dx = this.wishX;
      dz = this.wishZ;
    }
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    this.yaw = Math.atan2(dx, dz);
    this.motor.setVelocity(dx * 2.0, dz * 2.0);
    this.camera.pulseZoom(def.zoom * 0.6);
  }

  private updateAttack(dt: number, input: Input): void {
    const def = this.attackDef;
    if (!def) {
      this.state = 'idle';
      return;
    }
    const p = settings.player;
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);

    // Impulso para frente durante o golpe
    if (this.stateTime < def.hitEnd + 0.03) {
      const lungeSpeed = def.lunge * (1 - smoothstep(def.hitStart, def.hitEnd + 0.03, this.stateTime));
      this.motor.setVelocity(fx * lungeSpeed, fz * lungeSpeed);
    } else {
      this.motor.approach(0, 0, 18, dt);
    }
    this.motor.integrate(dt);

    // Buffer do próximo golpe
    if (input.wasMousePressed(0)) this.queuedAttack = 'light';
    else if (input.wasMousePressed(2)) this.queuedAttack = 'heavy';

    // Cancelamento por esquiva depois da janela ativa
    if (this.stateTime >= def.hitEnd && input.wasPressed('Space') && this.stamina >= p.dodgeCost) {
      const q = this.queuedAttack;
      this.queuedAttack = null;
      this.startDodge();
      if (q) this.queuedAttack = q;
      return;
    }

    if (!this.attackHitResolved && this.stateTime >= def.hitStart) {
      this.attackHitResolved = true;
      this.combat?.resolvePlayerAttack(this, def, this.comboIndex);
    }

    if (this.stateTime >= def.duration) {
      const q = this.queuedAttack;
      this.queuedAttack = null;
      if (q === 'light') {
        const wasLight = def.kind === 'light';
        const nextIndex = wasLight && this.comboIndex < LIGHT_CHAIN.length - 1 ? this.comboIndex + 1 : 0;
        this.beginAttack('light', nextIndex);
      } else if (q === 'heavy') {
        this.beginAttack('heavy', 0);
      } else {
        this.state = 'idle';
        this.stateTime = 0;
        this.attackDef = null;
        this.attackId = null;
        this.comboIndex = 0;
      }
    }
  }

  private tryStartSkill(): void {
    const p = settings.player;
    if (this.spirit < p.spiritCost || this.skillCooldown > 0) return;
    this.spirit -= p.spiritCost;
    this.skillCooldown = 1.15;
    this.state = 'skill';
    this.stateTime = 0;
    this.attackDef = null;
    this.attackId = 'skill';
    this.queuedAttack = null;
    this.comboIndex = 0;
    this.skillBurstDone = false;
    this.staminaDelay = 0.6;
    this.camera.pulseZoom(1.0);
    this.combat?.onSkillStart(this);
  }

  private updateSkill(dt: number): void {
    this.motor.approach(0, 0, 20, dt);
    this.motor.integrate(dt);
    if (!this.skillBurstDone && this.stateTime >= SPIRIT_BURST.burstAt) {
      this.skillBurstDone = true;
      this.combat?.resolveSpiritBurst(this, SPIRIT_BURST);
    }
    if (this.stateTime >= SPIRIT_BURST.duration) {
      this.state = 'idle';
      this.stateTime = 0;
      this.attackId = null;
    }
  }

  // ── Rig / debug ────────────────────────────────────────

  private updateRig(dt: number, time: number): void {
    const f = this.rigFrame;
    f.state = this.state;
    f.speed = this.motor.speed;
    f.stateTime = this.stateTime;
    f.attackId = undefined;
    f.attackHitStart = undefined;
    f.attackHitEnd = undefined;
    f.attackDuration = undefined;
    f.dodgeT = undefined;
    f.deadT = undefined;

    if (this.state === 'attack' && this.attackDef) {
      f.attackId = this.attackDef.id;
      f.attackHitStart = this.attackDef.hitStart;
      f.attackHitEnd = this.attackDef.hitEnd;
      f.attackDuration = this.attackDef.duration;
    } else if (this.state === 'skill') {
      f.attackId = 'skill';
      f.attackHitStart = SPIRIT_BURST.burstAt;
      f.attackHitEnd = SPIRIT_BURST.burstAt + 0.04;
      f.attackDuration = SPIRIT_BURST.duration;
    } else if (this.state === 'dodge') {
      f.dodgeT = clamp(this.stateTime / settings.player.dodgeDuration, 0, 1);
    } else if (this.state === 'dead') {
      f.deadT = clamp(this.stateTime / 0.6, 0, 1);
    }

    this.rig.update(dt, time, f);
    this.rig.place(this.motor.position.x, this.motor.position.y, this.motor.position.z, this.yaw);
  }

  snapshot(): PlayerSnapshot {
    return {
      x: this.motor.position.x,
      y: this.motor.position.y,
      z: this.motor.position.z,
      yaw: this.yaw,
      state: this.state,
      hp: this.hp,
      maxHp: this.maxHp,
      spirit: this.spirit,
      stamina: this.stamina,
      speed: this.motor.speed,
      comboIndex: this.comboIndex,
      attackId: this.attackId,
      invulnerable: this.invulnerable,
      dead: this.isDead,
      dodgeT: this.state === 'dodge' ? clamp(this.stateTime / settings.player.dodgeDuration, 0, 1) : 0,
      stateTime: this.stateTime,
    };
  }

  /** Constantes úteis para a HUD/testes. */
  static readonly ATTACKS = { LIGHT_CHAIN, HEAVY_ATTACK, SPIRIT_BURST };
}
