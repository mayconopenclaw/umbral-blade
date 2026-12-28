/**
 * FASE 3 — céu procedural noturno (dome com shader GLSL).
 *
 * Noite carregada depois de uma batalha: nuvens pesadas em FBM animado, brilho
 * de cidade no horizonte (lobos ciano/magenta), estrelas nas brechas, clarões
 * de relâmpago distantes e o horizonte inferior afundando no vazio (a arena
 * espiritual continua flutuando sobre o abismo).
 *
 * O MESMO material é usado para gerar o IBL (PMREMGenerator.fromScene) em
 * `Lighting`, então o reflexo do ambiente e o céu visível são coerentes.
 * O shader inclui os chunks de tonemapping/colorspace do Three: no canvas
 * principal ele recebe ACES + exposição; ao renderizar para o PMREM (render
 * target linear) o Three desliga o tone mapping automaticamente.
 */
import * as THREE from 'three';

export interface SkySettings {
  cloudCover: number;
  cloudSpeed: number;
  horizonGlow: number;
  starIntensity: number;
  lightning: number;
}

const VERT = /* glsl */ `
varying vec3 vWorld;

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const FRAG = /* glsl */ `
uniform float uTime;
uniform float uCover;
uniform float uGlow;
uniform float uStars;
uniform float uFlash;
uniform float uTears;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uGlowCyan;
uniform vec3 uGlowMagenta;

varying vec3 vWorld;

float h21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = h21(i);
  float b = h21(i + vec2(1.0, 0.0));
  float c = h21(i + vec2(0.0, 1.0));
  float d = h21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) {
    s += a * vnoise(p);
    p = mat2(0.8, -0.6, 0.6, 0.8) * p * 2.03 + vec2(1.7, 9.2);
    a *= 0.5;
  }
  return s;
}

// FASE 4 — rasgo luminoso no espaço: fenda afilada e ondulada com núcleo
// brilhante e halo suave, orientada por um eixo no céu.
vec3 tear(vec3 d, vec3 axis, vec3 color, float len, float width, float t, float phase) {
  float facing = dot(d, axis);
  if (facing < 0.3) return vec3(0.0);
  vec3 rt = normalize(cross(vec3(0.0, 1.0, 0.0), axis));
  vec3 up = cross(axis, rt);
  vec2 q = vec2(dot(d, rt), dot(d, up));
  float ca = cos(0.55);
  float sa = sin(0.55);
  q = vec2(ca * q.x - sa * q.y, sa * q.x + ca * q.y);
  q.y += 0.018 * sin(q.x * 26.0 + t * 0.9 + phase) + 0.008 * sin(q.x * 63.0 - t * 1.7 + phase);
  float along = 1.0 - smoothstep(0.0, len, abs(q.x));
  if (along <= 0.0) return vec3(0.0);
  float w = width * (0.35 + 0.65 * along) * (0.8 + 0.2 * sin(q.x * 40.0 + t * 2.0 + phase));
  float core = exp(-pow(abs(q.y) / w, 2.0));
  float halo = exp(-pow(abs(q.y) / (w * 5.0), 2.0)) * 0.28;
  float flick = 0.82 + 0.18 * sin(t * 2.1 + phase * 3.0);
  return color * (core * 1.5 + halo) * along * flick;
}

void main() {
  vec3 d = normalize(vWorld - cameraPosition);
  float h = d.y;
  float up = clamp(h, 0.0, 1.0);

  // Gradiente base: zênite índigo profundo → horizonte azul-violeta.
  vec3 col = mix(uHorizon, uZenith, smoothstep(0.0, 0.55, up));
  col = mix(col, uZenith * 0.45, smoothstep(0.45, 1.0, up));

  // Poluição luminosa no horizonte: ciano de um lado, magenta discreto do outro.
  float az = atan(d.z, d.x);
  float lobeC = pow(0.5 + 0.5 * cos(az - 2.2), 6.0);
  float lobeM = pow(0.5 + 0.5 * cos(az + 0.7), 6.0);
  float band = exp(-max(h, 0.0) * 7.0);
  col += (uGlowCyan * lobeC + uGlowMagenta * lobeM * 0.55) * band * uGlow * 0.28;

  // Nuvens de tempestade: camada principal + detalhe, com deriva lenta.
  float hy = max(h, 0.02);
  vec2 cuv = d.xz / (hy + 0.26) * 0.8;
  cuv += vec2(uTime * 0.011, uTime * 0.004) * (0.35 + uCover);
  // Domain warping: quebra a malha do value noise (sem isso, o threshold
  // quase duro do FBM de baixa frequência virava cunhas retas/geométricas).
  vec2 warp = vec2(fbm(cuv * 0.62 + 3.1), fbm(cuv * 0.62 + 9.7)) - 0.5;
  vec2 wuv = cuv + warp * 0.62;
  float n = fbm(wuv * 1.15);
  float n2 = fbm(wuv * 2.7 + 11.3);
  float density = n * 0.72 + n2 * 0.28;
  // Expande o contraste do FBM (a distribuição crua é estreita demais).
  density = clamp((density - 0.48) * 2.5 + 0.5, 0.0, 1.0);
  float thresh = mix(0.6, 0.28, uCover);
  float cloud = smoothstep(thresh - 0.02, thresh + 0.075, density);
  cloud *= smoothstep(-0.04, 0.05, h);
  // 0 na borda recém-formada → 1 no núcleo: o miolo é escuro e só a borda
  // fina pega luz (rim light), em vez de a nuvem inteira virar pluma clara.
  float inside = smoothstep(thresh + 0.02, thresh + 0.22, density);
  float haze = exp(-max(h, 0.0) * 6.0);

  vec3 cloudBody = vec3(0.014, 0.019, 0.042) + uHorizon * (0.22 * haze);
  cloudBody *= 0.8 + 0.4 * fbm(wuv * 2.9 + 5.0);
  float moon = pow(max(0.0, dot(d, normalize(vec3(0.35, 0.3, -0.9)))), 9.0);
  vec3 cloudEdge = mix(vec3(0.075, 0.1, 0.23), uHorizon * 1.7, 0.3 + 0.7 * haze);
  cloudEdge += vec3(0.28, 0.36, 0.6) * moon * 1.2;
  float rim = cloud * (1.0 - inside);
  vec3 cloudCol = mix(cloudBody, cloudEdge, clamp(rim * 1.15, 0.0, 1.0));
  cloudCol += vec3(0.32, 0.42, 0.75) * uFlash * (0.35 + 0.9 * cloud);
  col = mix(col, cloudCol, cloud * 0.96);

  // Estrelas esparsas só nas brechas abertas do céu.
  float starMask = (1.0 - cloud) * smoothstep(0.08, 0.4, h);
  vec2 suv = d.xz / (hy + 0.4) * 70.0;
  vec2 sid = floor(suv);
  float sh = h21(sid);
  float star = smoothstep(0.16, 0.0, length(fract(suv) - 0.5)) * step(0.988, sh);
  float twinkle = 0.6 + 0.4 * sin(uTime * (1.2 + sh * 2.6) + sh * 41.0);
  col += vec3(0.55, 0.68, 1.0) * star * twinkle * uStars * starMask * 1.8;

  // Rasgos luminosos no espaço (FASE 4): fendas ciano e magenta.
  vec3 tears = vec3(0.0);
  tears += tear(d, normalize(vec3(-0.18, 0.62, -0.76)), vec3(0.22, 1.15, 1.85), 0.34, 0.014, uTime, 0.0);
  tears += tear(d, normalize(vec3(0.62, 0.5, -0.6)), vec3(1.6, 0.22, 1.15), 0.27, 0.011, uTime, 2.1);
  tears += tear(d, normalize(vec3(-0.8, 0.4, 0.45)), vec3(0.25, 1.0, 1.6), 0.22, 0.009, uTime, 4.3) * 0.7;
  col += tears * uTears;

  // Névoa azul-violeta colada no horizonte.
  col += uHorizon * haze * 0.28 * uGlow;

  // Abaixo do horizonte: o vazio da dimensão espiritual.
  if (h < 0.0) {
    col = mix(col, vec3(0.006, 0.007, 0.014), smoothstep(0.0, -0.2, h));
  }

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export class SkyDome {
  readonly geometry: THREE.SphereGeometry;
  readonly material: THREE.ShaderMaterial;
  readonly mesh: THREE.Mesh;

  /** Uniforms compartilhados (o mesmo material gera o IBL no PMREM). */
  readonly uniforms: {
    uTime: { value: number };
    uCover: { value: number };
    uGlow: { value: number };
    uStars: { value: number };
    uFlash: { value: number };
    uTears: { value: number };
    uZenith: { value: THREE.Color };
    uHorizon: { value: THREE.Color };
    uGlowCyan: { value: THREE.Color };
    uGlowMagenta: { value: THREE.Color };
  };

  private time = 0;
  private nextStrike = 4.5;
  private flashLeft = 0;
  private flashSeed = 0;
  private flashValue = 0;

  constructor(radius = 170) {
    this.uniforms = {
      uTime: { value: 0 },
      uCover: { value: 0.66 },
      uGlow: { value: 1 },
      uStars: { value: 0.35 },
      uFlash: { value: 0 },
      uTears: { value: 1 },
      uZenith: { value: new THREE.Color(0x070b20) },
      uHorizon: { value: new THREE.Color(0x1c2a55) },
      uGlowCyan: { value: new THREE.Color(0x2bb7ff) },
      uGlowMagenta: { value: new THREE.Color(0xff3fd0) },
    };
    this.geometry = new THREE.SphereGeometry(radius, 48, 24);
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: this.uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
      toneMapped: true,
    });
    this.material.name = 'sky-dome';
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.name = 'sky-dome';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1000;
  }

  /** Relâmpago distante: clarão duplo curto, sem som — só atmosfera. */
  private updateFlash(dt: number, lightning: number): void {
    this.nextStrike -= dt;
    if (this.nextStrike <= 0) {
      this.nextStrike = 6.5 + Math.random() * 9;
      this.flashLeft = 0.62;
      this.flashSeed = Math.random() * 10;
    }
    if (this.flashLeft > 0) {
      this.flashLeft -= dt;
      const t = 1 - this.flashLeft / 0.62; // 0..1
      const pulse1 = Math.exp(-Math.pow((t - 0.06) / 0.035, 2));
      const pulse2 = 0.6 * Math.exp(-Math.pow((t - 0.22) / 0.05, 2));
      const tail = Math.exp(-t * 5) * 0.12;
      this.flashValue = (pulse1 + pulse2 + tail) * (0.65 + 0.35 * Math.sin(this.flashSeed + t * 30));
    } else {
      this.flashValue = 0;
    }
    this.uniforms.uFlash.value = Math.max(0, this.flashValue) * lightning;
  }

  update(dt: number, cameraPos: THREE.Vector3, s: SkySettings, tears = 1): void {
    this.mesh.position.copy(cameraPos);
    this.time += dt * s.cloudSpeed;
    this.uniforms.uTime.value = this.time;
    this.uniforms.uCover.value = s.cloudCover;
    this.uniforms.uGlow.value = s.horizonGlow;
    this.uniforms.uStars.value = s.starIntensity;
    this.uniforms.uTears.value = tears;
    this.updateFlash(dt, s.lightning);
  }
}
