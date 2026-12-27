/**
 * Entrada unificada: teclado, mouse (pointer lock) e botões.
 * Coleta eventos do DOM e expõe consultas por frame (pressed/held).
 */
export class Input {
  private readonly keys = new Set<string>();
  private readonly pressedKeys = new Set<string>();
  private readonly mouseButtons = new Set<number>();
  private readonly mousePressed = new Set<number>();

  mouseDX = 0;
  mouseDY = 0;
  locked = false;
  /** Quando a GUI está aberta, o mouse do jogo é ignorado. */
  uiBlocking = false;
  /** Modo toque (mobile/tablet): sem pointer lock; controles virtuais injetam aqui. */
  touchMode = false;
  private suppressMouseUntil = 0;
  private touchMoveX = 0;
  private touchMoveY = 0;
  private readonly virtualKeys = new Set<string>();

  /** Callback opcional para teclas de sistema (ex.: H). */
  onSystemKey: ((code: string) => void) | null = null;

  constructor(private readonly canvas: HTMLCanvasElement) {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    window.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('mousemove', this.handleMouseMove);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    canvas.addEventListener('contextmenu', this.handleContextMenu);
  }

  isDown(code: string): boolean {
    return this.keys.has(code) || this.virtualKeys.has(code);
  }

  /** Eixo do joystick virtual (x = direita, y = frente), em [-1, 1]. */
  setTouchAxis(x: number, y: number): void {
    this.touchMoveX = x;
    this.touchMoveY = y;
  }

  /** Delta de câmera vindo do arrasto de toque. */
  injectLook(dx: number, dy: number): void {
    this.mouseDX += dx;
    this.mouseDY += dy;
  }

  /** Simula um toque em botão de ação (dispara no próximo frame). */
  pressVirtualMouse(button: number): void {
    this.mousePressed.add(button);
  }

  /** Simula um toque em tecla de ação única. */
  pressVirtualKey(code: string): void {
    this.pressedKeys.add(code);
  }

  /** Tecla virtual mantida (ex.: ShiftLeft enquanto "CORRER" está ativo). */
  setVirtualKey(code: string, on: boolean): void {
    if (on) this.virtualKeys.add(code);
    else this.virtualKeys.delete(code);
  }

  wasPressed(code: string): boolean {
    return this.pressedKeys.has(code);
  }

  wasMousePressed(button: number): boolean {
    return this.mousePressed.has(button);
  }

  isMouseDown(button: number): boolean {
    return this.mouseButtons.has(button);
  }

  /** Move axes: x = direita(+)/esquerda(-), y = frente(+)/trás(-). */
  getMoveAxis(): { x: number; y: number } {
    let x = 0;
    let y = 0;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) y += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) y -= 1;
    x += this.touchMoveX;
    y += this.touchMoveY;
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return { x, y };
  }

  /** Consome o delta de mouse acumulado desde o último frame. */
  consumeMouseDelta(): { dx: number; dy: number } {
    const dx = this.mouseDX;
    const dy = this.mouseDY;
    this.mouseDX = 0;
    this.mouseDY = 0;
    return { dx, dy };
  }

  requestPointerLock(): void {
    if (this.touchMode || document.pointerLockElement === this.canvas) return;
    try {
      const result = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      if (result && typeof result.catch === 'function') result.catch(() => undefined);
    } catch {
      /* pointer lock indisponível (ex.: headless) — o jogo segue sem mouse-look */
    }
  }

  exitPointerLock(): void {
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
  }

  /** Ignora cliques de mouse por um curto período (fechar GUI sem atacar). */
  suppressMouseFor(ms: number): void {
    this.suppressMouseUntil = performance.now() + ms;
    this.mouseButtons.clear();
    this.mousePressed.clear();
  }

  /** Limpa entradas pressionadas (usado ao iniciar/teleportar para evitar ações fantasma). */
  flush(): void {
    this.pressedKeys.clear();
    this.mousePressed.clear();
    this.mouseDX = 0;
    this.mouseDY = 0;
  }

  endFrame(): void {
    this.pressedKeys.clear();
    this.mousePressed.clear();
    this.mouseDX = 0;
    this.mouseDY = 0;
  }

  private isTextTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
  }

  private isGuiTarget(target: EventTarget | null): boolean {
    return target instanceof Element && target.closest('.lil-gui') !== null;
  }

  private handleKeyDown = (event: KeyboardEvent): void => {
    if (this.isTextTarget(event.target)) return;
    if (event.code === 'Space' || event.code === 'Tab' || event.code.startsWith('Arrow')) {
      event.preventDefault();
    }
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (!event.repeat) this.pressedKeys.add(event.code);
    this.keys.add(event.code);
    this.onSystemKey?.(event.code);
  };

  private handleKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.code);
  };

  private handleBlur = (): void => {
    this.keys.clear();
    this.mouseButtons.clear();
    this.pressedKeys.clear();
    this.mousePressed.clear();
  };

  private handleMouseDown = (event: MouseEvent): void => {
    // No modo toque, ignora mouse (inclusive os eventos de compatibilidade
    // que o navegador sintetiza depois de um tap em botão).
    if (this.touchMode) return;
    if (this.uiBlocking || this.isGuiTarget(event.target)) return;
    if (performance.now() < this.suppressMouseUntil) return;
    if (event.target !== this.canvas && (event.target as HTMLElement)?.closest?.('#btn-start')) return;
    if (event.button === 0 || event.button === 2) {
      this.mouseButtons.add(event.button);
      this.mousePressed.add(event.button);
    }
  };

  private handleMouseUp = (event: MouseEvent): void => {
    this.mouseButtons.delete(event.button);
  };

  private handleMouseMove = (event: MouseEvent): void => {
    if (!this.locked || this.uiBlocking) return;
    // Evita saltos gigantes quando o browser reporta movimento anômalo.
    this.mouseDX += Math.max(-140, Math.min(140, event.movementX));
    this.mouseDY += Math.max(-140, Math.min(140, event.movementY));
  };

  private handlePointerLockChange = (): void => {
    this.locked = document.pointerLockElement === this.canvas;
  };

  private handleContextMenu = (event: Event): void => {
    event.preventDefault();
  };
}
