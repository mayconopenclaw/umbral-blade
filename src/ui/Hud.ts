import * as THREE from 'three';
import type { Enemy } from '../combat/Enemy';
import type { PlayerSnapshot } from '../player/types';
import { clamp } from '../utils/math';

export interface HudFrame {
  fps: number;
  zoneName: string;
  player: PlayerSnapshot;
  aliveEnemies: number;
  totalEnemies: number;
  prompt: string | null;
  skillReady: boolean;
  skillCooldown: number;
  skillCost: number;
  locked: boolean;
  started: boolean;
  guiOpen: boolean;
  hudVisible: boolean;
  inCombat: boolean;
}

export type DamageKind = 'hit' | 'heavy' | 'spirit' | 'player' | 'miss';

const TEMPLATE = /* html */ `
  <div id="hud">
    <div class="hud-top">
      <div class="brand">
        <span class="brand-kicker">UMBRAL BLADE · FASE 5</span>
        <span class="brand-zone" id="hud-zone">Setor 7 — Rua das Cinzas</span>
      </div>
      <div class="hud-right">
        <div class="chip"><span id="hud-fps">60</span> FPS</div>
        <div class="chip">Ameaças <b id="hud-enemies">0</b></div>
      </div>
    </div>

    <div class="hud-bottom">
      <div class="vitals">
        <div class="bar-row">
          <span class="bar-label">VIDA</span>
          <div class="bar hp"><i id="bar-hp"></i></div>
          <span class="bar-num" id="num-hp">120</span>
        </div>
        <div class="bar-row">
          <span class="bar-label">ESPÍRITO</span>
          <div class="bar spirit" id="row-spirit"><i id="bar-spirit"></i></div>
          <span class="bar-num" id="num-spirit">80</span>
        </div>
        <div class="bar-row">
          <span class="bar-label">STAMINA</span>
          <div class="bar stamina"><i id="bar-stamina"></i></div>
          <span class="bar-num" id="num-stamina">100</span>
        </div>
      </div>
      <div class="skill" id="hud-skill">
        <span class="key">Q</span>
        <div>
          <b>Corte Espiritual</b>
          <small id="hud-skill-sub">30 espírito</small>
        </div>
      </div>
    </div>

    <div class="hud-hint">WASD mover · Shift correr · Espaço esquivar · LMB corte · RMB talho · Q espiritual · E portal · H ajustes</div>

    <div class="prompt" id="hud-prompt"><kbd>E</kbd><span id="prompt-text"></span></div>
    <div class="lock-hint" id="lock-hint">Clique para travar o mouse</div>
    <div id="enemy-bars"></div>
    <div id="damage-layer"></div>
    <div id="hit-flash"></div>
  </div>
  <div id="fade"></div>

  <div class="overlay" id="overlay">
    <div class="overlay-card">
      <p class="eyebrow">RPG de ação · 3ª pessoa · blockout jogável</p>
      <h1>Lâmina do <em>Umbral</em></h1>
      <p class="sub">Uma metrópole em ruínas. Portais para a dimensão espiritual. A noite ainda não acabou.</p>
      <div class="controls-grid desktop-only">
        <div class="ctrl"><kbd>WASD</kbd> Mover</div>
        <div class="ctrl"><kbd>Shift</kbd> Correr</div>
        <div class="ctrl"><kbd>Espaço</kbd> Esquivar</div>
        <div class="ctrl"><kbd>LMB</kbd> Corte (combo ×3)</div>
        <div class="ctrl"><kbd>RMB</kbd> Talho pesado</div>
        <div class="ctrl"><kbd>Q</kbd> Corte espiritual</div>
        <div class="ctrl"><kbd>E</kbd> Portal</div>
        <div class="ctrl"><kbd>H</kbd> Ajustes ao vivo</div>
      </div>
      <div class="controls-grid touch-only">
        <div class="ctrl"><kbd>◐</kbd> Joystick esquerdo move</div>
        <div class="ctrl"><kbd>↔</kbd> Arrastar na tela olha</div>
        <div class="ctrl"><kbd>CORTE</kbd> Combo ×3</div>
        <div class="ctrl"><kbd>TALHO</kbd> Golpe pesado</div>
        <div class="ctrl"><kbd>ESQUIVA</kbd> i-frames</div>
        <div class="ctrl"><kbd>ESPÍRITO</kbd> Área</div>
        <div class="ctrl"><kbd>PORTAL</kbd> Atravessar</div>
        <div class="ctrl"><kbd>CORRER</kbd> Alterna corrida</div>
      </div>
      <button id="btn-start" type="button">Entrar na cidade <span>↵</span></button>
      <p class="overlay-note desktop-only">Fase 5 — pós-processamento completo: SSAO (N8AO), bloom HDR seletivo, motion blur, ACES/sRGB, color grading com vinheta e grão, e SMAA/FXAA. O painel (H) ajusta cada passe, o clima, o céu e os materiais.</p>
      <p class="overlay-note touch-only">Fase 5 — pós-processamento (SSAO, bloom, grading, FXAA). Joystick à esquerda, arraste para olhar, botões à direita. Funciona em retrato e paisagem.</p>
    </div>
  </div>

  <div class="death-screen" id="death">
    <h2>Você caiu</h2>
    <p class="desktop-only">Pressione R para renascer</p>
    <button id="btn-respawn" class="btn-respawn touch-only" type="button">Renascer</button>
  </div>
`;

/**
 * HUD em DOM (fora do canvas): barras de vida/espírito/stamina, prompt de
 * portal, números de dano, barras de inimigos projetadas, overlay inicial,
 * fade de teleporte e tela de morte.
 */
export class Hud {
  readonly root: HTMLElement;
  readonly overlay: HTMLElement;

  private readonly hud: HTMLElement;
  private readonly zoneEl: HTMLElement;
  private readonly fpsEl: HTMLElement;
  private readonly enemiesEl: HTMLElement;
  private readonly barHp: HTMLElement;
  private readonly barSpirit: HTMLElement;
  private readonly barStamina: HTMLElement;
  private readonly numHp: HTMLElement;
  private readonly numSpirit: HTMLElement;
  private readonly numStamina: HTMLElement;
  private readonly rowSpirit: HTMLElement;
  private readonly skillEl: HTMLElement;
  private readonly skillSub: HTMLElement;
  private readonly promptEl: HTMLElement;
  private readonly promptText: HTMLElement;
  private readonly lockHint: HTMLElement;
  private readonly barsLayer: HTMLElement;
  private readonly damageLayer: HTMLElement;
  private readonly hitFlash: HTMLElement;
  private readonly fadeEl: HTMLElement;
  private readonly deathEl: HTMLElement;
  private readonly startBtn: HTMLButtonElement;

  private readonly barEls = new Map<number, { el: HTMLDivElement; fill: HTMLElement }>();
  private readonly tmpV = new THREE.Vector3();
  private flashTimer = 0;

  private lastHp = '';
  private lastSpirit = '';
  private lastStamina = '';
  private lastFps = '';
  private lastEnemies = '';
  private lastSkillText = '';
  private lastSkillState = '';

  private overlayVisible = true;

  constructor(container: HTMLElement, onStart: () => void, onRespawn?: () => void) {
    this.root = container;
    document.body.classList.add('is-title');
    container.innerHTML = TEMPLATE;
    const q = <T extends HTMLElement>(id: string): T => {
      const el = container.querySelector<T>(`#${id}`);
      if (!el) throw new Error(`HUD: elemento #${id} não encontrado`);
      return el;
    };

    this.hud = q('hud');
    this.zoneEl = q('hud-zone');
    this.fpsEl = q('hud-fps');
    this.enemiesEl = q('hud-enemies');
    this.barHp = q('bar-hp');
    this.barSpirit = q('bar-spirit');
    this.barStamina = q('bar-stamina');
    this.numHp = q('num-hp');
    this.numSpirit = q('num-spirit');
    this.numStamina = q('num-stamina');
    this.rowSpirit = q('row-spirit');
    this.skillEl = q('hud-skill');
    this.skillSub = q('hud-skill-sub');
    this.promptEl = q('hud-prompt');
    this.promptText = q('prompt-text');
    this.lockHint = q('lock-hint');
    this.barsLayer = q('enemy-bars');
    this.damageLayer = q('damage-layer');
    this.hitFlash = q('hit-flash');
    this.fadeEl = q('fade');
    this.deathEl = q('death');
    this.overlay = q('overlay');
    this.startBtn = q<HTMLButtonElement>('btn-start');

    this.startBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      onStart();
    });
    if (onRespawn) {
      const respawnBtn = container.querySelector<HTMLButtonElement>('#btn-respawn');
      respawnBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        onRespawn();
      });
    }
  }

  get isOverlayVisible(): boolean {
    return this.overlayVisible;
  }

  hideOverlay(): void {
    this.overlayVisible = false;
    this.overlay.classList.add('hidden');
    document.body.classList.remove('is-title');
  }

  setDeath(on: boolean): void {
    this.deathEl.classList.toggle('on', on);
  }

  flashDamage(): void {
    this.hitFlash.classList.add('on');
    window.clearTimeout(this.flashTimer);
    this.flashTimer = window.setTimeout(() => this.hitFlash.classList.remove('on'), 70);
  }

  /** Fade para preto; executa mid() no meio e clareia em seguida. */
  teleportFade(mid: () => void): void {
    this.fadeEl.classList.add('on');
    window.setTimeout(mid, 250);
    window.setTimeout(() => this.fadeEl.classList.remove('on'), 600);
  }

  update(dt: number, data: HudFrame, enemies: Enemy[], camera: THREE.PerspectiveCamera): void {
    void dt;
    // FPS / zona / contador
    const fpsText = String(Math.round(data.fps));
    if (fpsText !== this.lastFps) {
      this.fpsEl.textContent = fpsText;
      this.lastFps = fpsText;
    }
    if (this.zoneEl.textContent !== data.zoneName) this.zoneEl.textContent = data.zoneName;

    const enemiesText = `${data.aliveEnemies}/${data.totalEnemies}`;
    if (enemiesText !== this.lastEnemies) {
      this.enemiesEl.textContent = enemiesText;
      this.lastEnemies = enemiesText;
    }

    // Barras do jogador
    const p = data.player;
    this.barHp.style.transform = `scaleX(${clamp(p.hp / p.maxHp, 0, 1)})`;
    this.barSpirit.style.transform = `scaleX(${clamp(p.spirit / 100, 0, 1)})`;
    this.barStamina.style.transform = `scaleX(${clamp(p.stamina / 100, 0, 1)})`;

    const hpText = String(Math.ceil(p.hp));
    if (hpText !== this.lastHp) {
      this.numHp.textContent = hpText;
      this.lastHp = hpText;
    }
    const spiritText = String(Math.floor(p.spirit));
    if (spiritText !== this.lastSpirit) {
      this.numSpirit.textContent = spiritText;
      this.lastSpirit = spiritText;
    }
    const staminaText = String(Math.floor(p.stamina));
    if (staminaText !== this.lastStamina) {
      this.numStamina.textContent = staminaText;
      this.lastStamina = staminaText;
    }
    this.rowSpirit.classList.toggle('low', p.spirit < data.skillCost);

    // Habilidade
    const state = data.skillReady ? 'ready' : 'cooling';
    if (state !== this.lastSkillState) {
      this.skillEl.classList.toggle('ready', data.skillReady);
      this.skillEl.classList.toggle('cooling', !data.skillReady);
      this.lastSkillState = state;
    }
    let skillText: string;
    if (data.skillCooldown > 0.01) skillText = `recarga ${data.skillCooldown.toFixed(1)}s`;
    else if (p.spirit < data.skillCost) skillText = 'espírito insuficiente';
    else skillText = `${data.skillCost} espírito · pronto`;
    if (skillText !== this.lastSkillText) {
      this.skillSub.textContent = skillText;
      this.lastSkillText = skillText;
    }

    // Prompt de portal
    if (data.prompt) {
      if (this.promptText.textContent !== data.prompt) this.promptText.textContent = data.prompt;
      this.promptEl.classList.add('on');
    } else {
      this.promptEl.classList.remove('on');
    }

    // Dica de mouse livre
    const showLock = data.started && !data.locked && !data.guiOpen && !this.overlayVisible;
    this.lockHint.classList.toggle('on', showLock);

    // HUD on/off (debug)
    this.hud.classList.toggle('hud-off', !data.hudVisible);
    this.hudVisibleForBars = data.hudVisible;

    // Barras de inimigos
    this.updateEnemyBars(enemies, camera);
  }

  private project(world: THREE.Vector3, camera: THREE.PerspectiveCamera): { x: number; y: number; visible: boolean } {
    this.tmpV.copy(world).project(camera);
    const visible =
      this.tmpV.z > -1 &&
      this.tmpV.z < 1 &&
      Math.abs(this.tmpV.x) < 1.1 &&
      Math.abs(this.tmpV.y) < 1.1;
    return {
      x: (this.tmpV.x * 0.5 + 0.5) * window.innerWidth,
      y: (-this.tmpV.y * 0.5 + 0.5) * window.innerHeight,
      visible,
    };
  }

  private updateEnemyBars(enemies: Enemy[], camera: THREE.PerspectiveCamera): void {
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      let bar = this.barEls.get(e.id);
      if (!bar) {
        const el = document.createElement('div');
        el.className = 'ebar';
        const fill = document.createElement('i');
        const name = document.createElement('span');
        name.textContent = e.name;
        el.appendChild(fill);
        el.appendChild(name);
        el.style.display = 'none';
        this.barsLayer.appendChild(el);
        bar = { el, fill };
        this.barEls.set(e.id, bar);
      }

      const anchor = e.getBarPosition(this.tmpV);
      const scr = this.project(anchor, camera);
      const dist = camera.position.distanceTo(anchor);
      const show = e.showBar && scr.visible && dist < 38 && this.hudVisibleForBars;
      if (!show) {
        if (bar.el.style.display !== 'none') bar.el.style.display = 'none';
        continue;
      }
      bar.el.style.display = 'block';
      bar.el.classList.toggle('aggro', e.aggro);
      bar.el.style.transform = `translate3d(${scr.x.toFixed(1)}px, ${scr.y.toFixed(1)}px, 0)`;
      bar.fill.style.transform = `scaleX(${clamp(e.hp / e.maxHp, 0, 1)})`;
      bar.el.style.opacity = String(clamp(1.35 - dist / 34, 0.35, 1));
    }
  }

  private hudVisibleForBars = true;

  /** Atualiza visibilidade das barras quando a HUD é ocultada via tecla. */
  setBarsEnabled(on: boolean): void {
    this.hudVisibleForBars = on;
  }

  /** Número de dano flutuante projetado na tela (usado no momento do impacto). */
  damageNumber(
    worldPos: THREE.Vector3,
    amount: number | string,
    kind: DamageKind,
    camera: THREE.PerspectiveCamera,
  ): void {
    const p = this.project(worldPos, camera);
    if (!p.visible) return;
    const el = document.createElement('div');
    el.className = kind === 'hit' ? 'dmg' : `dmg ${kind}`;
    el.textContent = typeof amount === 'number' ? String(Math.round(amount)) : amount;
    el.style.left = `${(p.x + (Math.random() - 0.5) * 28).toFixed(1)}px`;
    el.style.top = `${(p.y + (Math.random() - 0.5) * 10).toFixed(1)}px`;
    this.damageLayer.appendChild(el);
    while (this.damageLayer.children.length > 28) {
      this.damageLayer.firstElementChild?.remove();
    }
    window.setTimeout(() => el.remove(), 830);
  }

  getStartButton(): HTMLButtonElement {
    return this.startBtn;
  }
}
