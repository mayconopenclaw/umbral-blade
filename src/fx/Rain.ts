/**
 * FASE 4 — chuva GPU (1 draw call) e respingos no chão (1 draw call).
 *
 * Chuva: InstancedBufferGeometry de quads finos, animados inteiramente no
 * vertex shader (queda + wrap em uma caixa ao redor da câmera + inclinação do
 * vento + billboard em torno da direção da queda). Nenhum loop por partícula
 * na CPU; só uniforms (tempo, centro, vento, opacidade).
 *
 * Respingos: quads horizontais no chão (y ≈ 0,03) que ciclicamente "nascem"
 * em células aleatórias ao redor da câmera e desenham um anel que expande e
 * some — o loop de vida é só fract() do tempo no shader.
 */
import * as THREE from 'three';
import { FX_LAYER } from './Puddles';

const RAIN_VERT = /* glsl */ `
attribute vec3 aSeed;
attribute vec2 aParams;
uniform float uTime;
uniform vec3 uCenter;
uniform vec2 uWind;
uniform float uSize;

varying float vAlong;
varying float vFade;
varying float vBright;

void main() {
  const float R = 26.0;
  const float H = 17.0;
  float speed = 12.0 + aParams.x * 10.0;
  float fall = mod(aSeed.y * H + uTime * speed, H);
  vec3 w;
  w.x = uCenter.x + (mod(aSeed.x * R + uTime * uWind.x * 7.0 - uCenter.x, R) - R * 0.5);
  w.z = uCenter.z + (mod(aSeed.z * R + uTime * uWind.y * 7.0 - uCenter.z, R) - R * 0.5);
  w.y = uCenter.y + 10.5 - fall;

  float len = (0.2 + aParams.y * 0.65) * uSize;
  vec3 dir = normalize(vec3(uWind.x * 0.9, -1.0, uWind.y * 0.9));
  vec3 toCam = normalize(cameraPosition - w);
  vec3 side = normalize(cross(dir, toCam));
  float width = 0.006 + 0.006 * aParams.y;
  vec3 p = w + side * ((uv.x - 0.5) * width) + dir * (uv.y * len);

  vAlong = uv.y;
  vBright = 0.45 + 0.55 * aParams.x;
  float dist = distance(w, cameraPosition);
  vFade = smoothstep(0.0, 0.35, w.y) * smoothstep(0.35, 1.6, dist) * (1.0 - smoothstep(16.0, 24.0, dist));
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

const RAIN_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
varying float vAlong;
varying float vFade;
varying float vBright;

void main() {
  float a = 1.0 - vAlong;
  a = a * a * 0.75 + a * 0.25;
  float al = uOpacity * vFade * a * vBright;
  if (al < 0.003) discard;
  gl_FragColor = vec4(uColor, al);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const SPLASH_VERT = /* glsl */ `
attribute vec2 aSeed;
uniform float uTime;
uniform vec3 uCenter;

varying vec2 vUv;
varying float vLife;
varying float vFade;

void main() {
  const float R = 22.0;
  float cyc = uTime * (1.9 + aSeed.x * 0.8) + aSeed.x * 13.0;
  float life = fract(cyc);
  vec2 cell = vec2(floor(cyc), aSeed.y * 97.0);
  vec2 h = vec2(
    fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453),
    fract(sin(dot(cell, vec2(39.346, 11.135))) * 43758.5453)
  );
  vec3 w;
  w.x = uCenter.x + (mod(h.x * R - uCenter.x, R) - R * 0.5);
  w.z = uCenter.z + (mod(h.y * R - uCenter.z, R) - R * 0.5);
  w.y = 0.03;
  float size = (0.1 + 0.36 * life) * (0.65 + 0.55 * aSeed.y);
  vec3 p = w + vec3((uv.x - 0.5) * 2.0 * size, 0.0, (uv.y - 0.5) * 2.0 * size);
  vUv = uv;
  vLife = life;
  float dcam = distance(w, cameraPosition);
  vFade = smoothstep(0.5, 1.8, dcam) * (1.0 - smoothstep(13.0, 20.0, dcam));
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

const SPLASH_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uAmount;
varying vec2 vUv;
varying float vLife;
varying float vFade;

void main() {
  float l = length(vUv - 0.5) * 2.0;
  float rad = 0.18 + 0.7 * vLife;
  float ang = atan(vUv.y - 0.5, vUv.x - 0.5);
  // anel quebrado (não é um círculo perfeito)
  float broken = 0.55 + 0.45 * sin(ang * 5.0 + vLife * 9.0);
  float ring = smoothstep(0.12, 0.0, abs(l - rad)) * (1.0 - vLife) * broken;
  float drop = smoothstep(0.16, 0.0, l) * (1.0 - smoothstep(0.0, 0.22, vLife)) * 0.7;
  float a = (ring + drop) * vFade * uAmount;
  if (a < 0.003) discard;
  gl_FragColor = vec4(uColor, a * 0.64);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

function instancedQuadGeometry(count: number, attrs: Record<string, THREE.InstancedBufferAttribute>): THREE.InstancedBufferGeometry {
  const plane = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = plane.index;
  geo.setAttribute('position', plane.attributes.position);
  geo.setAttribute('uv', plane.attributes.uv);
  for (const [name, attr] of Object.entries(attrs)) geo.setAttribute(name, attr);
  geo.instanceCount = count;
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
  return geo;
}

function seeded<T>(count: number, size: number, fill: (i: number, arr: Float32Array, base: number) => void): Float32Array {
  const arr = new Float32Array(count * size);
  for (let i = 0; i < count; i++) fill(i, arr, i * size);
  return arr;
}

/** Chuva em streak — GPU pura, segue a câmera. */
export class RainSystem {
  readonly mesh: THREE.Mesh;
  readonly uniforms: {
    uTime: { value: number };
    uCenter: { value: THREE.Vector3 };
    uWind: { value: THREE.Vector2 };
    uOpacity: { value: number };
    uSize: { value: number };
    uColor: { value: THREE.Color };
  };

  constructor(readonly count: number) {
    const seed = seeded(count, 3, (_i, a, b) => {
      a[b] = Math.random();
      a[b + 1] = Math.random();
      a[b + 2] = Math.random();
    });
    const params = seeded(count, 2, (_i, a, b) => {
      a[b] = Math.random();
      a[b + 1] = Math.random();
    });
    const geo = instancedQuadGeometry(count, {
      aSeed: new THREE.InstancedBufferAttribute(seed, 3),
      aParams: new THREE.InstancedBufferAttribute(params, 2),
    });
    this.uniforms = {
      uTime: { value: 0 },
      uCenter: { value: new THREE.Vector3() },
      uWind: { value: new THREE.Vector2(0.16, 0.05) },
      uOpacity: { value: 0.26 },
      uSize: { value: 1 },
      uColor: { value: new THREE.Color(0x9fb9e8) },
    };
    const mat = new THREE.ShaderMaterial({
      name: 'rain',
      vertexShader: RAIN_VERT,
      fragmentShader: RAIN_FRAG,
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      fog: false,
      blending: THREE.NormalBlending,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.name = 'rain';
    this.mesh.frustumCulled = false;
    this.mesh.layers.set(FX_LAYER);
    this.mesh.renderOrder = 10;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
  }

  update(time: number, center: THREE.Vector3, amount: number, windX: number, windZ: number, size = 1): void {
    this.uniforms.uTime.value = time;
    this.uniforms.uCenter.value.copy(center);
    this.uniforms.uWind.value.set(windX, windZ);
    this.uniforms.uOpacity.value = 0.26 * amount;
    this.uniforms.uSize.value = size;
  }
}

/** Respingos de chuva no chão — GPU pura. */
export class SplashSystem {
  readonly mesh: THREE.Mesh;
  readonly uniforms: {
    uTime: { value: number };
    uCenter: { value: THREE.Vector3 };
    uAmount: { value: number };
    uColor: { value: THREE.Color };
  };

  constructor(readonly count: number) {
    const seed = seeded(count, 2, (_i, a, b) => {
      a[b] = Math.random();
      a[b + 1] = Math.random();
    });
    const geo = instancedQuadGeometry(count, {
      aSeed: new THREE.InstancedBufferAttribute(seed, 2),
    });
    this.uniforms = {
      uTime: { value: 0 },
      uCenter: { value: new THREE.Vector3() },
      uAmount: { value: 1 },
      uColor: { value: new THREE.Color(0x9fb9e8) },
    };
    const mat = new THREE.ShaderMaterial({
      name: 'rain-splashes',
      vertexShader: SPLASH_VERT,
      fragmentShader: SPLASH_FRAG,
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      fog: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.name = 'rain-splashes';
    this.mesh.frustumCulled = false;
    this.mesh.layers.set(FX_LAYER);
    this.mesh.renderOrder = 9;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
  }

  update(time: number, center: THREE.Vector3, amount: number): void {
    this.uniforms.uTime.value = time;
    this.uniforms.uCenter.value.copy(center);
    this.uniforms.uAmount.value = amount;
  }
}
