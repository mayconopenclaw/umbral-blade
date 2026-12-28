import * as THREE from 'three';
import { settings } from '../config/settings';
import { clamp } from '../utils/math';
import { World, type ZoneId } from '../world/World';
import { Lighting } from '../lighting/Lighting';
import { ThirdPersonCamera } from '../camera/ThirdPersonCamera';
import { Player } from '../player/Player';
import { CombatSystem } from '../combat/CombatSystem';
import { Hud, type HudFrame } from '../ui/Hud';
import { DebugGui } from '../ui/DebugGui';
import { Input } from './Input';
import { Loop } from './Loop';
import { TouchControls } from '../ui/TouchControls';
import { materials } from '../materials/ProceduralMaterials';
import { WeatherFx } from '../fx/WeatherFx';
import { PostFx, type PostStats } from '../post/PostFx';
import type { ProceduralMaterials } from '../materials/ProceduralMaterials';

/** Detecta aparelho prioritariamente de toque (celular/tablet). */
function detectTouch(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  if (window.matchMedia('(pointer: coarse)').matches) return true;
  return navigator.maxTouchPoints > 0 && !window.matchMedia('(any-pointer: fine)').matches;
}

function toneMappingName(v: THREE.ToneMapping): string {
  if (v === THREE.ACESFilmicToneMapping) return 'ACESFilmic';
  if (v === THREE.AgXToneMapping) return 'AgX';
  if (v === THREE.NeutralToneMapping) return 'Neutral';
  if (v === THREE.ReinhardToneMapping) return 'Reinhard';
  if (v === THREE.CineonToneMapping) return 'Cineon';
  return 'None';
}

function shadowTypeName(v: number): string {
  // PCFShadowMap no r188 já é o PCF suave (disco de Vogel ponderado por shadow.radius).
  if (v === THREE.PCFShadowMap) return 'PCF (soft)';
  if (v === THREE.VSMShadowMap) return 'VSM';
  if (v === THREE.BasicShadowMap) return 'Basic';
  return 'Other';
}

export interface GameDebugState {
  started: boolean;
  touch: boolean;
  time: number;
  fps: number;
  frameMs: number;
  zone: ZoneId;
  zoneName: string;
  locked: boolean;
  guiOpen: boolean;
  hitStop: number;
  player: ReturnType<Player['snapshot']>;
  enemies: ReturnType<CombatSystem['snapshots']>;
  aliveEnemies: number;
  totalEnemies: number;
  inCombat: boolean;
  camera: {
    yaw: number;
    pitch: number;
    fov: number;
    dist: number;
    x: number;
    y: number;
    z: number;
  };
  render: {
    calls: number;
    triangles: number;
    geometries: number;
    textures: number;
    /** FASE 3 — tone mapping, exposição e tipo de sombra em uso. */
    toneMapping: string;
    exposure: number;
    shadowType: string;
    shadowRadius: number;
  };
  /** FASE 5 — telemetria do pós-processamento (passes, AA, AO/bloom/grade). */
  post: PostStats;
  /** FASE 4 — telemetria do clima/efeitos (chuva, poças, reflexo, partículas). */
  fx: ReturnType<WeatherFx['stats']>;
  /** FASE 3 — telemetria de céu/IBL/neblina. */
  atmosphere: {
    fogDensity: number;
    fogColor: string;
    envIntensity: number;
    envMs: number;
    cloudCover: number;
    lightning: number;
  };
  colliders: number;
  portalPrompt: string | null;
  /** FASE 2 — telemetria das texturas/materiais procedurais. */
  materials: ReturnType<ProceduralMaterials['stats']>;
}

/**
 * Orquestra o jogo (Fases 1–4): renderer com ACES/PCF, loop, mundo, jogador,
 * combate, câmera, clima/efeitos, HUD, painel e API de debug/telemetria.
 */
export class Game {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly cameraRig: ThirdPersonCamera;
  readonly world: World;
  readonly lighting: Lighting;
  readonly weather: WeatherFx;
  readonly post: PostFx;
  readonly player: Player;
  readonly combat: CombatSystem;
  readonly hud: Hud;
  readonly input: Input;
  readonly gui: DebugGui;
  readonly loop: Loop;
  readonly touch: boolean;
  readonly touchUi: TouchControls | null;

  private started = false;
  private zoneId: ZoneId = 'city';
  private elapsed = 0;
  private hitStopLeft = 0;
  private teleporting = false;
  private teleportCooldown = 0;
  private lastPixelRatio = -1;
  private colliderDebug: THREE.Group | null = null;

  constructor(container: HTMLElement, canvasHost: HTMLElement) {
    // Mobile: presets mais leves (menos pixels, sombra 1024) antes de criar a cena
    this.touch = detectTouch();
    if (this.touch) {
      document.body.classList.add('is-touch');
      settings.render.pixelRatio = Math.min(settings.render.pixelRatio, 1.25);
      settings.render.shadowMapSize = 1024;
      settings.lights.shadowRadius = 17;
      settings.camera.distance = 4.9;
      settings.camera.shoulder = 0.55;
      settings.camera.sensitivity = 0.0025;
      // Fase 5: preset mobile de pós-processamento (FXAA em vez de SMAA;
      // N8AO em meia resolução e bloom 0.5× já são configurados no PostFx).
      settings.post.aa = 'fxaa';
    }

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, settings.render.pixelRatio));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // FASE 3 — pipeline de cor: ACES + exposição; sombras suaves.
    // Nota: no Three r188 o PCFSoftShadowMap foi removido e fundido no
    // PCFShadowMap, que agora usa disco de Vogel + shadow.radius (macio).
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = settings.render.exposure;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // FASE 5: contagem de draw calls por frame (reflexo + cena + passes) sem
    // reset automático — o Game.render() zera no início de cada frame.
    this.renderer.info.autoReset = false;
    this.renderer.domElement.tabIndex = 0;
    canvasHost.appendChild(this.renderer.domElement);

    // O domo de céu procedural cobre o fundo; a cor é só fallback.
    this.scene.background = new THREE.Color(0x05070f);

    this.cameraRig = new ThirdPersonCamera();
    this.world = new World(this.scene);
    this.lighting = new Lighting(this.scene, settings, this.renderer);
    // FASE 4 — clima/efeitos (também cria o passe de reflexão planar e as poças).
    this.weather = new WeatherFx(this.scene, this.renderer, this.cameraRig.camera, settings, {
      touch: this.touch,
      puddles: this.world.puddleSpots,
      shafts: this.world.shaftSpecs,
    });
    // FASE 5 — pós-processamento (cadeia N8AO → bloom → motion → ACES/sRGB →
    // grading/vinheta/grão → SMAA/FXAA).
    this.post = new PostFx(this.renderer, this.scene, this.cameraRig.camera, settings, this.touch);
    this.hud = new Hud(
      container,
      () => this.begin(),
      () => this.player.respawn(),
    );

    this.player = new Player(this.scene, this.world.collision, this.world.city, this.cameraRig);
    this.player.frozen = true;
    this.combat = new CombatSystem(this.scene, this.world, this.player, this.cameraRig, this.hud);
    this.player.bindCombat(this.combat);

    this.input = new Input(this.renderer.domElement);
    this.input.touchMode = this.touch;
    this.input.onSystemKey = (code) => {
      if (code === 'KeyH') this.toggleGui();
    };

    this.gui = new DebugGui({
      onToggleColliders: (on) => this.setCollidersVisible(on),
      onResetPlayer: () => this.player.respawn(),
      onToggle: (open) => {
        this.input.uiBlocking = open;
        if (open) this.input.exitPointerLock();
      },
    });

    this.touchUi = this.touch ? new TouchControls(container, this.input) : null;

    window.addEventListener('resize', this.onResize);
    this.renderer.domElement.addEventListener('mousedown', this.onCanvasMouseDown);

    this.loop = new Loop((dt) => this.update(dt));
    this.installDebugApi();

    // Pré-compila os shaders PBR (inclusive arena/portal, fora do frustum) em
    // segundo plano: evita o engasgo de compilação na primeira entrada na arena.
    void this.renderer.compileAsync(this.scene, this.cameraRig.camera).catch(() => {});
  }

  start(): void {
    this.loop.start();
  }

  /** Sai da tela inicial, captura o mouse e libera o jogador. */
  begin(): void {
    this.input.requestPointerLock();
    if (this.started) return;
    this.started = true;
    this.player.frozen = false;
    this.hud.hideOverlay();
    this.cameraRig.snap(0, settings.camera.pitch);
    this.input.flush();
  }

  private toggleGui(): void {
    if (!this.started) return;
    this.gui.toggle();
  }

  private onResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h);
    this.cameraRig.resize(w, h);
    this.post?.resize(w, h);
  };

  private onCanvasMouseDown = (): void => {
    if (this.touch) return;
    if (!this.started) {
      this.begin();
      return;
    }
    if (this.gui.open) {
      this.gui.setOpen(false);
      this.input.uiBlocking = false;
      this.input.suppressMouseFor(140);
    }
    if (!this.input.locked) this.input.requestPointerLock();
  };

  // ── Portais ────────────────────────────────────────────

  private tryPortal(): void {
    if (this.teleporting || this.teleportCooldown > 0 || this.player.isDead) return;
    const portal = this.world.findPortal(this.player.position, this.zoneId);
    if (!portal) return;

    this.teleporting = true;
    this.teleportCooldown = 2.2;
    this.player.frozen = true;
    this.input.flush();
    this.hud.teleportFade(() => {
      const target = this.world.getZone(portal.targetZone);
      this.zoneId = portal.targetZone;
      this.player.setZone(target);
      this.player.placeAt(
        portal.targetSpawn.x,
        target.groundAt(portal.targetSpawn.x, portal.targetSpawn.z),
        portal.targetSpawn.z,
        portal.targetYaw,
      );
      this.player.frozen = false;
      this.cameraRig.snap(portal.targetYaw + Math.PI, settings.camera.pitch);
      this.input.flush();
    });
    window.setTimeout(() => {
      this.teleporting = false;
    }, 680);
  }

  // ── Loop ───────────────────────────────────────────────

  private update(rawDt: number): void {
    this.elapsed += rawDt * (this.started ? settings.simulation.timeScale : 1);

    if (!this.started) {
      if (this.input.wasPressed('Enter') || this.input.wasPressed('Space')) this.begin();
      this.player.update(rawDt, this.input, this.cameraRig.yaw, this.elapsed);
      this.world.update(rawDt, this.elapsed);
      this.lighting.update(this.player.position, this.cameraRig.camera.position, rawDt);
      this.cameraRig.update(
        rawDt,
        this.player.position,
        { speed: 0, sprinting: false, inCombat: false, time: this.elapsed },
        this.world.collision,
      );
      this.weather.update(rawDt, this.elapsed, this.renderer, this.cameraRig.camera, this.player.position);
      this.input.endFrame();
      this.updateHud(rawDt);
      this.render();
      return;
    }

    // Hitstop (pausa curta do tempo de simulação em impactos)
    const pendingStop = this.combat.consumeHitStop();
    if (pendingStop > 0) this.hitStopLeft = Math.max(this.hitStopLeft, pendingStop);
    let simDt = rawDt * settings.simulation.timeScale;
    if (this.hitStopLeft > 0) {
      this.hitStopLeft = Math.max(0, this.hitStopLeft - rawDt);
      simDt = 0;
    }
    const cameraDt = simDt > 0 ? simDt : rawDt * 0.4;

    this.teleportCooldown = Math.max(0, this.teleportCooldown - rawDt);

    // Mouse look
    const md = this.input.consumeMouseDelta();
    if (!this.gui.open) this.cameraRig.applyLook(md.dx, md.dy);

    // Portal
    if (!this.teleporting && this.input.wasPressed('KeyE')) this.tryPortal();

    // Jogador
    this.player.update(simDt, this.input, this.cameraRig.yaw, this.elapsed);

    // Mundo e combate (inimigos atualizados depois do jogador)
    this.world.update(simDt, this.elapsed);
    this.combat.update(simDt, this.elapsed);

    // O combate pode empurrar o jogador (corpos); re-sincroniza o rig visual
    this.player.rig.place(
      this.player.position.x,
      this.player.position.y,
      this.player.position.z,
      this.player.yaw,
    );

    // Luzes seguem o jogador; céu acompanha a câmera; neblina/IBL ao vivo
    this.lighting.update(this.player.position, this.cameraRig.camera.position, rawDt);

    // Câmera
    const snap = this.player.snapshot();
    const shift = this.input.isDown('ShiftLeft') || this.input.isDown('ShiftRight');
    const sprinting = shift && snap.state === 'move' && snap.speed > settings.player.moveSpeed + 0.4;
    this.cameraRig.update(
      cameraDt,
      this.player.position,
      {
        speed: snap.speed,
        sprinting,
        inCombat: this.combat.isInCombat(this.player.position),
        time: this.elapsed,
      },
      this.world.collision,
    );

    // Clima/efeitos (chuva, partículas, poças, luz volumétrica) após a câmera
    this.weather.update(rawDt, this.elapsed, this.renderer, this.cameraRig.camera, this.player.position);

    // Pixel ratio do painel
    const pr = Math.min(window.devicePixelRatio || 1, settings.render.pixelRatio);
    if (Math.abs(pr - this.lastPixelRatio) > 0.001) {
      this.lastPixelRatio = pr;
      this.renderer.setPixelRatio(pr);
      this.post.resize(window.innerWidth, window.innerHeight);
    }

    this.input.endFrame();
    this.updateHud(rawDt);
    this.render();
  }

  private updateHud(dt: number): void {
    const frame = this.buildHudFrame();
    this.hud.update(dt, frame, this.combat.enemies, this.cameraRig.camera);
    if (this.touchUi) {
      this.touchUi.update({
        skillReady: frame.skillReady,
        portalAvailable: frame.prompt !== null,
        dead: frame.player.dead,
      });
      this.touchUi.setHudVisible(frame.hudVisible);
    }
  }

  private render(): void {
    // Ajustes ao vivo dos materiais PBR (barato quando nada mudou).
    materials.applyTuning(settings.materials);
    materials.setSssScale(settings.fx.sss);
    this.renderer.toneMappingExposure = settings.render.exposure;
    this.renderer.info.reset();
    // FASE 4 — passe de reflexão planar antes do render principal.
    this.weather.renderReflection(this.renderer, this.scene, this.cameraRig.camera);

    // FASE 5 — sincroniza os passes (mesmo com o pós desligado, para o painel
    // refletir o estado real quando for religado) e decide o caminho de render.
    const snap = this.player.snapshot();
    const speedK = clamp(
      (snap.speed - settings.player.moveSpeed) / Math.max(1, settings.player.sprintSpeed - settings.player.moveSpeed),
      0,
      1,
    );
    const motion =
      speedK * 0.7 +
      (snap.attackId ? 0.35 : 0) +
      (this.hitStopLeft > 0 ? 0.4 : 0) +
      (snap.state === 'dodge' ? 0.8 : 0);
    this.post.update(this.elapsed, Math.min(1.4, motion));
    if (settings.post.enabled) {
      this.post.render(1 / 60);
    } else {
      this.renderer.render(this.scene, this.cameraRig.camera);
    }
  }

  private buildHudFrame(): HudFrame {
    const snap = this.player.snapshot();
    const prompt = this.started && !this.teleporting ? (this.world.findPortal(this.player.position, this.zoneId)?.prompt ?? null) : null;
    return {
      fps: this.loop.fps,
      zoneName: this.world.getZone(this.zoneId).name,
      player: snap,
      aliveEnemies: this.combat.aliveCount,
      totalEnemies: this.combat.enemies.length,
      prompt,
      skillReady:
        snap.state !== 'dead' && snap.spirit >= settings.player.spiritCost && this.player.skillCooldown <= 0,
      skillCooldown: this.player.skillCooldown,
      skillCost: settings.player.spiritCost,
      locked: this.input.locked,
      started: this.started,
      guiOpen: this.gui.open,
      hudVisible: settings.debug.showHud,
      inCombat: this.combat.isInCombat(this.player.position),
    };
  }

  private setCollidersVisible(on: boolean): void {
    if (on) {
      if (!this.colliderDebug) {
        this.colliderDebug = this.world.buildDebugGroup();
        this.scene.add(this.colliderDebug);
      }
      this.colliderDebug.visible = true;
    } else if (this.colliderDebug) {
      this.colliderDebug.visible = false;
    }
  }

  // ── API de debug / telemetria ──────────────────────────

  private debugState(): GameDebugState {
    const cam = this.cameraRig.camera;
    return {
      started: this.started,
      touch: this.touch,
      time: this.elapsed,
      fps: this.loop.fps,
      frameMs: this.loop.frameMs,
      zone: this.zoneId,
      zoneName: this.world.getZone(this.zoneId).name,
      locked: this.input.locked,
      guiOpen: this.gui.open,
      hitStop: this.hitStopLeft,
      player: this.player.snapshot(),
      enemies: this.combat.snapshots(),
      aliveEnemies: this.combat.aliveCount,
      totalEnemies: this.combat.enemies.length,
      inCombat: this.combat.isInCombat(this.player.position),
      camera: {
        yaw: this.cameraRig.yaw,
        pitch: this.cameraRig.pitch,
        fov: cam.fov,
        dist: this.cameraRig.actualDistance,
        x: cam.position.x,
        y: cam.position.y,
        z: cam.position.z,
      },
      render: {
        calls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles,
        geometries: this.renderer.info.memory.geometries,
        textures: this.renderer.info.memory.textures,
        toneMapping: toneMappingName(this.renderer.toneMapping),
        exposure: this.renderer.toneMappingExposure,
        shadowType: shadowTypeName(this.renderer.shadowMap.type),
        shadowRadius: this.lighting.sun.shadow.radius,
      },
      post: this.post.stats(),
      fx: this.weather.stats(),
      atmosphere: {
        fogDensity: this.lighting.fogDensity,
        fogColor: this.lighting.fogColor,
        envIntensity: this.scene.environmentIntensity,
        envMs: Math.round(this.lighting.envMs),
        cloudCover: settings.atmosphere.cloudCover,
        lightning: settings.atmosphere.lightning,
      },
      colliders: this.world.collision.colliders.length,
      portalPrompt: this.world.findPortal(this.player.position, this.zoneId)?.prompt ?? null,
      materials: materials.stats(),
    };
  }

  /** Teletransporte de teste (mantém o estado do jogo). */
  warp(x: number, z: number, yaw?: number, zone?: ZoneId): void {
    const zid: ZoneId = zone ?? (x > 60 ? 'spirit' : 'city');
    this.zoneId = zid;
    const def = this.world.getZone(zid);
    this.player.setZone(def);
    const y = yaw ?? this.player.yaw;
    this.player.placeAt(x, def.groundAt(x, z), z, y);
    this.player.frozen = false;
    this.cameraRig.snap(y + Math.PI, settings.camera.pitch);
  }

  private installDebugApi(): void {
    const api = {
      dbg: () => this.debugState(),
      start: () => this.begin(),
      warp: (x: number, z: number, yaw?: number, zone?: ZoneId) => this.warp(x, z, yaw, zone),
      reset: () => this.player.respawn(),
      toggleGui: () => this.toggleGui(),
      attack: (kind: 'light' | 'heavy' = 'light') => {
        if (this.player.state === 'idle' || this.player.state === 'move') this.player.beginAttack(kind, 0);
      },
      setTimeScale: (v: number) => {
        settings.simulation.timeScale = clamp(v, 0.05, 2);
      },
      settings,
      materials,
      renderer: this.renderer,
      lighting: this.lighting,
      weather: this.weather,
      post: this.post,
      world: this.world,
      player: this.player,
      combat: this.combat,
    };
    (window as unknown as { __UMBRAL__: typeof api }).__UMBRAL__ = api;
    (window as unknown as { __UMBRAL_READY__: boolean }).__UMBRAL_READY__ = true;
  }
}
