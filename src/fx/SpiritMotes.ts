/**
 * FASE 4 — partículas espirituais flutuantes (Points na GPU).
 *
 * Pontos aditivos que derivam lentamente para cima, com cores ciano/violeta/
 * magenta. Reagem ao jogador no vertex shader: são empurradas para longe e
 * deixam uma esteira no sentido da velocidade — sem nenhum cálculo por
 * partícula na CPU. A densidade é maior na dimensão espiritual (uAmount).
 */
import * as THREE from 'three';
import { FX_LAYER } from './Puddles';

const VERT = /* glsl */ `
attribute vec3 aSeed;
uniform float uTime;
uniform vec3 uCenter;
uniform vec3 uPlayer;
uniform vec3 uPlayerVel;
uniform float uAmount;
uniform float uPointScale;

varying vec3 vColor;
varying float vAlpha;

void main() {
  const float R = 24.0;
  const float H = 8.5;
  vec3 p;
  p.x = uCenter.x + (mod(aSeed.x * R + sin(uTime * 0.12 + aSeed.y * 21.0) * 1.6 - uCenter.x, R) - R * 0.5);
  p.z = uCenter.z + (mod(aSeed.z * R + cos(uTime * 0.1 + aSeed.x * 17.0) * 1.6 - uCenter.z, R) - R * 0.5);
  p.y = 0.35 + mod(aSeed.y * H + uTime * (0.14 + 0.22 * aSeed.x), H);

  // Reação ao jogador: empurra as partículas próximas e deixa uma esteira
  // no sentido da velocidade (uPlayerVel em m/s).
  vec3 d = p - uPlayer;
  d.y *= 0.55;
  float dl = length(d.xz);
  float infl = 1.0 - smoothstep(0.25, 2.6, dl);
  vec3 n = normalize(vec3(d.x, 0.35 * (aSeed.y - 0.5), d.z) + 1e-4);
  p += n * infl * 0.95 + uPlayerVel * infl * 0.16;
  p.y += infl * 0.35;

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float dist = max(-mv.z, 0.1);
  gl_PointSize = clamp(uPointScale * (0.55 + aSeed.z) / dist, 1.5, 46.0);
  gl_Position = projectionMatrix * mv;

  vec3 cyan = vec3(0.25, 0.85, 1.1);
  vec3 magenta = vec3(1.0, 0.24, 0.8);
  vec3 violet = vec3(0.5, 0.4, 1.2);
  float k = smoothstep(0.3, 0.7, aSeed.z + 0.18 * sin(uTime * 0.6 + aSeed.x * 30.0));
  vColor = mix(mix(cyan, violet, 0.45), magenta, k);
  float tw = 0.55 + 0.45 * sin(uTime * (0.9 + aSeed.x * 1.8) + aSeed.y * 40.0);
  vAlpha = tw * smoothstep(0.35, 1.2, dist) * (1.0 - smoothstep(17.0, 23.0, dist)) * (0.5 + 0.5 * uAmount);
}
`;

const FRAG = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;

void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c) * 2.0;
  float a = pow(smoothstep(1.0, 0.0, d), 2.4);
  float core = smoothstep(0.35, 0.0, d);
  if (a * vAlpha < 0.004) discard;
  gl_FragColor = vec4(vColor * (0.6 + 1.4 * core), a * vAlpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export class SpiritMotes {
  readonly points: THREE.Points;
  readonly uniforms: {
    uTime: { value: number };
    uCenter: { value: THREE.Vector3 };
    uPlayer: { value: THREE.Vector3 };
    uPlayerVel: { value: THREE.Vector3 };
    uAmount: { value: number };
    uPointScale: { value: number };
  };

  constructor(readonly count: number) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    const seed = new Float32Array(count * 3);
    for (let i = 0; i < count * 3; i++) seed[i] = Math.random();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);

    this.uniforms = {
      uTime: { value: 0 },
      uCenter: { value: new THREE.Vector3() },
      uPlayer: { value: new THREE.Vector3() },
      uPlayerVel: { value: new THREE.Vector3() },
      uAmount: { value: 1 },
      uPointScale: { value: 40 },
    };
    const mat = new THREE.ShaderMaterial({
      name: 'spirit-motes',
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      fog: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.name = 'spirit-motes';
    this.points.frustumCulled = false;
    this.points.layers.set(FX_LAYER);
    this.points.renderOrder = 8;
  }

  update(
    time: number,
    center: THREE.Vector3,
    player: THREE.Vector3,
    playerVel: THREE.Vector3,
    amount: number,
    pointScale: number,
  ): void {
    this.uniforms.uTime.value = time;
    this.uniforms.uCenter.value.copy(center);
    this.uniforms.uPlayer.value.copy(player);
    this.uniforms.uPlayerVel.value.copy(playerVel);
    this.uniforms.uAmount.value = amount;
    this.uniforms.uPointScale.value = pointScale;
  }
}
