/**
 * FASE 4 — luz volumétrica leve (cones/feixes aditivos com Fresnel e gradiente).
 *
 * Não é volumetria real: um cone aberto com shader aditivo que fica mais
 * denso no centro (|N·V|) e some conforme se afasta da fonte, com um leve
 * cintilar de chuva. Usado nos postes da rua (luz fria) e nos portais/obelisco
 * (ciano/magenta). Fica na layer 0 para aparecer também no reflexo das poças.
 */
import * as THREE from 'three';

export interface ShaftSpec {
  kind: 'cone' | 'beam';
  x: number;
  y: number;
  z: number;
  height: number;
  radius: number;
  color: number;
  strength: number;
  seed?: number;
}

const VERT = /* glsl */ `
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec2 vUv2;

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vUv2 = uv;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const FRAG = /* glsl */ `
uniform float uTime;
uniform vec3 uColor;
uniform float uStrength;
uniform float uSeed;
uniform float uFlip;

varying vec3 vWorld;
varying vec3 vNormalW;
varying vec2 vUv2;

void main() {
  vec3 V = normalize(cameraPosition - vWorld);
  float ndv = abs(dot(normalize(vNormalW), V));
  float body = pow(ndv, 2.1); // mais denso no miolo do feixe, queda suave nas bordas
  float vv = mix(1.0 - vUv2.y, vUv2.y, uFlip);
  float vert = pow(clamp(vv, 0.0, 1.0), 1.25); // 1 na fonte, 0 na ponta
  float shimmer = 0.88 + 0.12 * sin(vUv2.y * 17.0 - uTime * 1.5 + uSeed * 9.0);
  float a = body * vert * shimmer * uStrength * 0.46;
  if (a < 0.002) discard;
  gl_FragColor = vec4(uColor * (0.5 + 0.8 * body * vert), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export class LightShaftSystem {
  readonly group = new THREE.Group();
  private readonly items: Array<{ mat: THREE.ShaderMaterial; base: number }> = [];

  constructor(parent: THREE.Object3D, specs: ShaftSpec[]) {
    this.group.name = 'light-shafts';
    parent.add(this.group);

    for (let i = 0; i < specs.length; i++) {
      const s = specs[i];
      const geo =
        s.kind === 'cone'
          ? new THREE.ConeGeometry(s.radius, s.height, 18, 5, true)
          : new THREE.CylinderGeometry(s.radius * 1.35, s.radius * 0.65, s.height, 18, 5, true);
      const mat = new THREE.ShaderMaterial({
        name: `shaft-${s.kind}`,
        vertexShader: VERT,
        fragmentShader: FRAG,
        uniforms: {
          uTime: { value: 0 },
          uColor: { value: new THREE.Color(s.color) },
          uStrength: { value: s.strength },
          uSeed: { value: s.seed ?? i * 0.37 },
          uFlip: { value: s.kind === 'beam' ? 1 : 0 },
        },
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        fog: false,
        toneMapped: true,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = 'light-shaft';
      if (s.kind === 'cone') {
        // ápice (topo do cone) na posição da luminária
        mesh.position.set(s.x, s.y - s.height / 2, s.z);
      } else {
        // base do feixe na posição informada
        mesh.position.set(s.x, s.y + s.height / 2, s.z);
      }
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.renderOrder = 6;
      this.group.add(mesh);
      this.items.push({ mat, base: s.strength });
    }
  }

  update(time: number, strengthScale: number): void {
    for (const it of this.items) {
      it.mat.uniforms.uTime.value = time;
      it.mat.uniforms.uStrength.value = it.base * strengthScale;
    }
  }
}
