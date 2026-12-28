/**
 * FASE 4 — reflexão planar (plano y = 0) usada pelas poças.
 *
 * Renderiza a cena a partir de uma câmera espelhada em um render target de
 * meia resolução (HDR em half-float quando disponível) e expõe a textura + a
 * matriz de projeção (mundo → UV do reflexo) para o shader das poças.
 *
 * - Câmera espelhada e matriz seguem a matemática do Reflector do Three
 *   (plano oblíquo de Lengyel corta tudo abaixo de y = 0, sem clipping global
 *   e sem duplicar variantes de shader).
 * - A câmera do reflexo enxerga só a layer 0: poças, chuva, respingos e
 *   partículas ficam na layer 2 (FX_LAYER), visíveis apenas na câmera principal.
 * - Atualiza a cada `interval` frames (1 no desktop, 2 no mobile) e não
 *   recomputa shadow maps nesse passe.
 */
import * as THREE from 'three';

export class PlanarReflection {
  readonly target: THREE.WebGLRenderTarget;
  readonly textureMatrix = new THREE.Matrix4();
  readonly camera = new THREE.PerspectiveCamera();
  /** Última contagem de draw calls do passe de reflexão. */
  calls = 0;
  /** Escala do render target em relação ao buffer de desenho. */
  scale: number;
  /** 1 = todo frame; 2 = a cada 2 frames. */
  interval: number;

  private readonly clipBias = 0.003;
  private frames = 0;
  private w = -1;
  private h = -1;
  private readonly _size = new THREE.Vector2();
  private readonly _camPos = new THREE.Vector3();
  private readonly _view = new THREE.Vector3();
  private readonly _rot = new THREE.Matrix4();
  private readonly _look = new THREE.Vector3();
  private readonly _target = new THREE.Vector3();
  private readonly _n = new THREE.Vector3(0, 1, 0);
  private readonly _zero = new THREE.Vector3(0, 0, 0);
  private readonly _plane = new THREE.Plane();
  private readonly _clip = new THREE.Vector4();
  private readonly _q = new THREE.Vector4();

  constructor(renderer: THREE.WebGLRenderer, opts: { scale?: number; interval?: number } = {}) {
    this.scale = opts.scale ?? 0.5;
    this.interval = opts.interval ?? 1;
    const halfFloat =
      renderer.extensions.has('EXT_color_buffer_float') ||
      renderer.extensions.has('EXT_color_buffer_half_float');
    this.target = new THREE.WebGLRenderTarget(512, 256, {
      type: halfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
      generateMipmaps: false,
    });
    this.target.texture.colorSpace = THREE.NoColorSpace;
    this.target.texture.name = 'planar-reflection';
    this.camera.name = 'planar-reflection-camera';
    this.camera.layers.set(0);
  }

  get width(): number {
    return this.w;
  }
  get height(): number {
    return this.h;
  }

  /** Renderiza o passe de reflexão (chamar antes do render principal). */
  update(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
    this.frames++;
    if (this.interval > 1 && this.frames % this.interval !== 0) return;

    renderer.getDrawingBufferSize(this._size);
    const w = Math.max(192, Math.min(640, Math.round(this._size.x * this.scale)));
    const h = Math.max(120, Math.round((w * this._size.y) / Math.max(this._size.x, 1)));
    if (w !== this.w || h !== this.h) {
      this.w = w;
      this.h = h;
      this.target.setSize(w, h);
    }

    camera.getWorldPosition(this._camPos);
    if (this._camPos.y <= 0.01) return; // câmera abaixo do plano: nada a refletir

    const mirror = this.camera;
    this._view.set(this._camPos.x, -this._camPos.y, this._camPos.z);

    this._rot.extractRotation(camera.matrixWorld);
    this._look.set(0, 0, -1).applyMatrix4(this._rot).add(this._camPos);
    this._target.set(this._look.x, -this._look.y, this._look.z);

    mirror.position.copy(this._view);
    mirror.up.set(0, 1, 0).applyMatrix4(this._rot);
    mirror.up.y = -mirror.up.y;
    mirror.lookAt(this._target);
    mirror.near = camera.near;
    mirror.far = camera.far;
    mirror.updateMatrixWorld();

    mirror.projectionMatrix.copy(camera.projectionMatrix);
    // O espelho inverte o X da imagem; a projeção acompanha (como no Reflector).
    mirror.projectionMatrix.elements[8] *= -1;
    mirror.projectionMatrix.elements[12] *= -1;

    this.textureMatrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    this.textureMatrix.multiply(mirror.projectionMatrix);
    this.textureMatrix.multiply(mirror.matrixWorldInverse);

    // Plano oblíquo (Lengyel): corta a geometria abaixo de y = 0.
    this._plane.setFromNormalAndCoplanarPoint(this._n, this._zero);
    this._plane.applyMatrix4(mirror.matrixWorldInverse);
    const pl = this._plane;
    this._clip.set(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant);
    const p = mirror.projectionMatrix;
    const q = this._q;
    q.x = (Math.sign(this._clip.x) + p.elements[8]) / p.elements[0];
    q.y = (Math.sign(this._clip.y) + p.elements[9]) / p.elements[5];
    q.z = -1;
    q.w = (1 + p.elements[10]) / p.elements[14];
    this._clip.multiplyScalar(2 / this._clip.dot(q));
    p.elements[2] = this._clip.x;
    p.elements[6] = this._clip.y;
    p.elements[10] = this._clip.z + 1 - this.clipBias;
    p.elements[14] = this._clip.w;

    const prevRT = renderer.getRenderTarget();
    const prevXr = renderer.xr.enabled;
    const prevShadowAuto = renderer.shadowMap.autoUpdate;
    renderer.xr.enabled = false;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.target);
    renderer.state.buffers.depth.setMask(true);
    if (renderer.autoClear === false) renderer.clear();
    renderer.render(scene, mirror);
    renderer.setRenderTarget(prevRT);
    renderer.xr.enabled = prevXr;
    renderer.shadowMap.autoUpdate = prevShadowAuto;
    this.calls = renderer.info.render.calls;
  }

  dispose(): void {
    this.target.dispose();
  }
}
