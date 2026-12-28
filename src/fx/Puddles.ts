/**
 * FASE 4 — poças d'água com reflexo planar + Fresnel + distorção por gotas.
 *
 * Não há textura de poça: a máscara é uma SDF irregular calculada no shader a
 * partir do UV local (elipse deformada por ruído no ângulo) — cada poça é um
 * plano compartilhando o mesmo material. O shader:
 *  - projeta a posição do mundo (y = 0) pela matriz do PlanarReflection;
 *  - distorce a amostra com ondulação lenta + anéis de gotas de chuva;
 *  - mistura a cor da água com o reflexo por Fresnel (F0 ≈ 0,04);
 *  - aplica ACES/sRGB (chunks do Three) para casar com o resto da cena.
 */
import * as THREE from 'three';
import type { PlanarReflection } from './PlanarReflection';

/** Layer só da câmera principal (a câmera de reflexão enxerga apenas a 0). */
export const FX_LAYER = 2;

const VERT = /* glsl */ `
uniform mat4 uReflMatrix;
varying vec3 vWorld;
varying vec2 vLocal;
varying vec4 vRefl;

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vLocal = uv * 2.0 - 1.0;
  // A poça está no plano y ≈ 0: projeta o ponto espelhado na textura do reflexo.
  vRefl = uReflMatrix * vec4(wp.x, 0.0, wp.z, 1.0);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const FRAG = /* glsl */ `
uniform sampler2D tRefl;
uniform float uTime;
uniform float uReflection;
uniform float uRipple;
uniform float uDebug;

varying vec3 vWorld;
varying vec2 vLocal;
varying vec4 vRefl;

float h21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vn(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = h21(i);
  float b = h21(i + vec2(1.0, 0.0));
  float c = h21(i + vec2(0.0, 1.0));
  float d = h21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

void main() {
  // Modo diagnóstico: mostra cru o render target do reflexo (teste).
  if (uDebug > 0.5) {
    vec2 duv = vRefl.xy / max(vRefl.w, 1e-4);
    gl_FragColor = vec4(texture2D(tRefl, duv).rgb, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    return;
  }

  // Contorno irregular da poça (elipse deformada por ruído no ângulo).
  float seed = h21(floor(vWorld.xz * 0.37));
  float ang = atan(vLocal.y, vLocal.x);
  float edgeR =
    0.72 +
    0.17 * vn(vec2(ang * 1.7 + seed * 9.0, seed * 5.0)) +
    0.07 * vn(vec2(ang * 4.1 + seed * 3.0, 2.0));
  float r = length(vLocal);
  float mask = 1.0 - smoothstep(edgeR - 0.1, edgeR, r);
  if (mask < 0.004) discard;

  // Ondulação: ruído lento + anéis de gotas de chuva batendo na água.
  vec2 p = vWorld.xz;
  float n1 = vn(p * 2.6 + vec2(uTime * 0.35, uTime * 0.22));
  float n2 = vn(p * 5.3 - vec2(uTime * 0.3, uTime * 0.45));
  vec2 dist = vec2(n1, n2) - 0.5;

  float ringW = 0.0;
  for (int k = 0; k < 2; k++) {
    float sc = 1.55 + float(k) * 1.2;
    vec2 g = p * sc + vec2(float(k) * 13.7, float(k) * 7.3);
    vec2 id = floor(g);
    vec2 f = fract(g) - 0.5;
    float h = h21(id);
    float life = fract(uTime * (0.7 + 0.5 * h) + h * 3.0);
    float rad = life * 0.44;
    float fl = length(f);
    float ring = exp(-pow((fl - rad) * 26.0, 2.0)) * (1.0 - life) * step(0.42, h);
    ringW += ring;
    dist += (f / max(fl, 1e-4)) * ring * 0.35;
  }

  // Fresnel estilizado de "espelho molhado": mesmo ângulos médios refletem
  // (água rasa sobre asfalto escuro reflete bem mais que água profunda).
  vec3 viewDir = normalize(cameraPosition - vWorld);
  float ndv = clamp(viewDir.y, 0.0, 1.0);
  float fres = mix(0.4, 1.0, pow(1.0 - ndv, 3.0));

  vec2 ruv = vRefl.xy / max(vRefl.w, 1e-4);
  ruv += dist * uRipple + vec2(0.0, ringW * uRipple * 0.6);

  // Três amostras verticais = leve desfoque de rugosidade da água.
  vec3 refl = texture2D(tRefl, ruv).rgb * 0.6;
  refl += texture2D(tRefl, ruv + vec2(0.0, 0.0011)).rgb * 0.2;
  refl += texture2D(tRefl, ruv - vec2(0.0, 0.0011)).rgb * 0.2;

  // Curva de contraste no reflexo: escurece o céu/nuvens de médio tom (que
  // deixavam a poça "leitosa") e preserva neons/lâmpadas/portal bem vivos.
  refl = refl * refl * 2.6 + refl * 0.18;
  refl *= uReflection;
  vec3 water = vec3(0.006, 0.009, 0.018);
  vec3 col = mix(water, refl, fres);
  col += vec3(0.55, 0.7, 0.95) * ringW * 0.06; // cintilar das gotas

  // Borda molhada: aro escuro onde a água encontra o asfalto.
  float rim = smoothstep(edgeR - 0.16, edgeR - 0.02, r) * (1.0 - smoothstep(edgeR, edgeR + 0.05, r));
  col *= 1.0 - rim * 0.22;

  float alpha = mask * (0.78 + 0.22 * mask);
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function createPuddleMaterial(reflection: PlanarReflection): THREE.ShaderMaterial {
  const uniforms = {
    tRefl: { value: reflection.target.texture },
    uReflMatrix: { value: reflection.textureMatrix },
    uTime: { value: 0 },
    uReflection: { value: 1.55 },
    uRipple: { value: 0.006 },
    uDebug: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    name: 'puddles',
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    fog: false,
    toneMapped: true,
    side: THREE.FrontSide,
  });
  return mat;
}

export interface PuddleSpot {
  x: number;
  z: number;
  sx: number;
  sz: number;
  ry?: number;
}

/** Cria as malhas das poças (layer FX) com um único material compartilhado. */
export function buildPuddles(
  parent: THREE.Object3D,
  material: THREE.Material,
  spots: PuddleSpot[],
  y = 0.022,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'puddles';
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI / 2);
  for (const s of spots) {
    const mesh = new THREE.Mesh(geo, material);
    mesh.name = 'puddle';
    mesh.position.set(s.x, y, s.z);
    mesh.scale.set(s.sx, 1, s.sz);
    mesh.rotation.y = s.ry ?? 0;
    mesh.layers.set(FX_LAYER);
    mesh.renderOrder = 4;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    group.add(mesh);
  }
  parent.add(group);
  return group;
}
