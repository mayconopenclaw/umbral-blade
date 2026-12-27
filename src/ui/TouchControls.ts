import type { Input } from '../core/Input';

export interface TouchStatus {
  skillReady: boolean;
  portalAvailable: boolean;
  dead: boolean;
}

const TEMPLATE = /* html */ `
  <div id="touch-look" aria-hidden="true"></div>
  <div id="joy-zone" aria-hidden="true"></div>
  <div id="joy-hint" aria-hidden="true"><span>MOVER</span></div>
  <div id="joy-base" aria-hidden="true"><div id="joy-knob"></div></div>
  <div id="touch-buttons">
    <button class="tbtn t-attack" data-act="attack" type="button" aria-label="Corte"><b>CORTE</b></button>
    <button class="tbtn t-heavy" data-act="heavy" type="button" aria-label="Talho pesado"><b>TALHO</b></button>
    <button class="tbtn t-dodge" data-act="dodge" type="button" aria-label="Esquivar"><b>ESQUIVA</b></button>
    <button class="tbtn t-skill" data-act="skill" type="button" aria-label="Corte espiritual"><b>ESPÍRITO</b><i></i></button>
    <button class="tbtn t-portal" data-act="portal" type="button" aria-label="Portal"><b>PORTAL</b></button>
    <button class="tbtn t-sprint" data-act="sprint" type="button" aria-label="Correr"><b>CORRER</b></button>
  </div>
`;

/**
 * Controles de toque para celular/tablet:
 * - joystick dinâmico na metade esquerda inferior;
 * - arrastar em qualquer outra área = olhar/câmera;
 * - botões de ação (corte, talho, esquiva, espiritual, portal, corrida).
 * Tudo injeta no mesmo Input usado por teclado/mouse, então a lógica de
 * gameplay/câmera não muda.
 */
export class TouchControls {
  readonly root: HTMLElement;

  private readonly lookLayer: HTMLElement;
  private readonly joyZone: HTMLElement;
  private readonly joyBase: HTMLElement;
  private readonly joyKnob: HTMLElement;
  private readonly skillBtn: HTMLButtonElement;
  private readonly portalBtn: HTMLButtonElement;
  private readonly sprintBtn: HTMLButtonElement;

  private joyPointer = -1;
  private lookPointer = -1;
  private joyOriginX = 0;
  private joyOriginY = 0;
  private lastLookX = 0;
  private lastLookY = 0;
  private sprintOn = false;
  private lastStatusKey = '';

  private readonly maxRadius = 52;
  private readonly lookSensitivity = 1.3;

  constructor(container: HTMLElement, private readonly input: Input) {
    const root = document.createElement('div');
    root.id = 'touch-ui';
    root.innerHTML = TEMPLATE;
    container.appendChild(root);
    this.root = root;

    const q = <T extends HTMLElement>(sel: string): T => {
      const el = root.querySelector<T>(sel);
      if (!el) throw new Error(`TouchControls: ${sel} não encontrado`);
      return el;
    };
    this.lookLayer = q('#touch-look');
    this.joyZone = q('#joy-zone');
    this.joyBase = q('#joy-base');
    this.joyKnob = q('#joy-knob');
    this.skillBtn = q<HTMLButtonElement>('.t-skill');
    this.portalBtn = q<HTMLButtonElement>('.t-portal');
    this.sprintBtn = q<HTMLButtonElement>('.t-sprint');

    // Joystick
    this.joyZone.addEventListener('pointerdown', this.onJoyDown);
    this.joyZone.addEventListener('lostpointercapture', this.onJoyUp);

    // Câmera
    this.lookLayer.addEventListener('pointerdown', this.onLookDown);
    this.lookLayer.addEventListener('lostpointercapture', this.onLookUp);

    // Movimento/soltura no window: garante que um toque que termina fora do
    // elemento (ou com múltiplos dedos) sempre zere eixo/câmera.
    window.addEventListener('pointermove', this.onWindowPointerMove);
    window.addEventListener('pointerup', this.onWindowPointerUp);
    window.addEventListener('pointercancel', this.onWindowPointerUp);
    window.addEventListener('blur', this.resetAll);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.resetAll();
    });
    root.addEventListener('contextmenu', (e) => e.preventDefault());

    // Botões
    root.querySelectorAll<HTMLButtonElement>('.tbtn').forEach((btn) => {
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.onButton(btn);
      });
      btn.addEventListener('contextmenu', (e) => e.preventDefault());
    });
  }

  // ── Joystick ───────────────────────────────────────────

  private onJoyDown = (e: PointerEvent): void => {
    if (this.joyPointer !== -1) return;
    e.preventDefault();
    this.joyPointer = e.pointerId;
    this.joyOriginX = e.clientX;
    this.joyOriginY = e.clientY;
    try {
      this.joyZone.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    this.joyBase.style.display = 'block';
    this.joyBase.style.left = `${e.clientX}px`;
    this.joyBase.style.top = `${e.clientY}px`;
    this.joyKnob.style.transform = 'translate(-50%, -50%)';
    this.root.classList.add('is-joy');
  };

  private updateJoystick(clientX: number, clientY: number): void {
    let dx = clientX - this.joyOriginX;
    let dy = clientY - this.joyOriginY;
    const len = Math.hypot(dx, dy);
    if (len > this.maxRadius) {
      dx = (dx / len) * this.maxRadius;
      dy = (dy / len) * this.maxRadius;
    }
    this.joyKnob.style.transform = `translate(calc(-50% + ${dx.toFixed(1)}px), calc(-50% + ${dy.toFixed(1)}px))`;

    let ax = dx / this.maxRadius;
    let ay = -dy / this.maxRadius;
    const mag = Math.hypot(ax, ay);
    // Zona morta + reescala para o gameplay não tremer com o dedo parado
    if (mag < 0.14) {
      ax = 0;
      ay = 0;
    } else {
      const scaled = Math.min(1, (mag - 0.14) / 0.86 + 0.14);
      ax = (ax / mag) * scaled;
      ay = (ay / mag) * scaled;
    }
    this.input.setTouchAxis(ax, ay);
  }

  private onJoyUp = (e: PointerEvent): void => {
    if (e.pointerId !== this.joyPointer) return;
    this.joyPointer = -1;
    this.joyBase.style.display = 'none';
    this.root.classList.remove('is-joy');
    this.input.setTouchAxis(0, 0);
  };

  private onWindowPointerMove = (e: PointerEvent): void => {
    if (e.pointerId === this.joyPointer) {
      this.updateJoystick(e.clientX, e.clientY);
    } else if (e.pointerId === this.lookPointer) {
      this.updateLook(e.clientX, e.clientY);
    }
  };

  private onWindowPointerUp = (e: PointerEvent): void => {
    if (e.pointerId === this.joyPointer) {
      this.joyPointer = -1;
      this.joyBase.style.display = 'none';
      this.root.classList.remove('is-joy');
      this.input.setTouchAxis(0, 0);
    }
    if (e.pointerId === this.lookPointer) this.lookPointer = -1;
  };

  private resetAll = (): void => {
    this.joyPointer = -1;
    this.lookPointer = -1;
    this.joyBase.style.display = 'none';
    this.root.classList.remove('is-joy');
    this.input.setTouchAxis(0, 0);
  };

  // ── Câmera (arrastar) ─────────────────────────────────

  private onLookDown = (e: PointerEvent): void => {
    if (this.lookPointer !== -1) return;
    e.preventDefault();
    this.lookPointer = e.pointerId;
    this.lastLookX = e.clientX;
    this.lastLookY = e.clientY;
    try {
      this.lookLayer.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  private updateLook(clientX: number, clientY: number): void {
    const dx = clientX - this.lastLookX;
    const dy = clientY - this.lastLookY;
    this.lastLookX = clientX;
    this.lastLookY = clientY;
    if (dx === 0 && dy === 0) return;
    this.input.injectLook(dx * this.lookSensitivity, dy * this.lookSensitivity);
  }

  private onLookUp = (e: PointerEvent): void => {
    if (e.pointerId === this.lookPointer) this.lookPointer = -1;
  };

  // ── Botões ─────────────────────────────────────────────

  private onButton(btn: HTMLButtonElement): void {
    const act = btn.dataset.act;
    switch (act) {
      case 'attack':
        this.input.pressVirtualMouse(0);
        break;
      case 'heavy':
        this.input.pressVirtualMouse(2);
        break;
      case 'dodge':
        this.input.pressVirtualKey('Space');
        break;
      case 'skill':
        this.input.pressVirtualKey('KeyQ');
        break;
      case 'portal':
        this.input.pressVirtualKey('KeyE');
        break;
      case 'sprint':
        this.sprintOn = !this.sprintOn;
        this.input.setVirtualKey('ShiftLeft', this.sprintOn);
        this.sprintBtn.classList.toggle('on', this.sprintOn);
        break;
      default:
        break;
    }
    btn.classList.add('pressed');
    window.setTimeout(() => btn.classList.remove('pressed'), 110);
  }

  /** Atualiza estados visuais dos botões (cooldown, portal disponível, morte). */
  update(status: TouchStatus): void {
    const key = `${status.skillReady}|${status.portalAvailable}|${status.dead}`;
    if (key === this.lastStatusKey) return;
    this.lastStatusKey = key;
    this.skillBtn.classList.toggle('is-off', !status.skillReady);
    this.portalBtn.classList.toggle('is-ready', status.portalAvailable && !status.dead);
    this.root.classList.toggle('is-dead', status.dead);
    if (status.dead && this.sprintOn) {
      this.sprintOn = false;
      this.input.setVirtualKey('ShiftLeft', false);
      this.sprintBtn.classList.remove('on');
    }
  }

  setHudVisible(visible: boolean): void {
    this.root.classList.toggle('is-hidden', !visible);
  }
}
