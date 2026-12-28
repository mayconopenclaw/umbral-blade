/**
 * Sombras de contato (blob) — pequenos decalques radiais escuros sob o herói e
 * os inimigos para "assentar" os pés no chão (o SSAO global não resolve isso
 * em personagens muito escuros sobre asfalto escuro).
 *
 * Um único ShaderMaterial compartilhado; o tamanho vem da escala do mesh.
 * Ficam na layer 0 (aparecem também no reflexo planar das poças), com
 * renderOrder 5 — por cima das poças (4) e da chuva.
 */
import * as THREE from 'three';

const GEOMETRY = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

const MATERIAL = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  uniforms: {
    uOpacity: { value: 0.62 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform float uOpacity;
    varying vec2 vUv;
    void main() {
      float d = length(vUv - 0.5) * 2.0;
      // núcleo escuro mais firme sob as botas + penumbra suave nas bordas
      float a = 1.0 - smoothstep(0.08, 1.0, d);
      a = pow(a, 1.35);
      if (a < 0.004) discard;
      // azul-arroxeado escuro (não preto puro): sombra coerente com a noite
      gl_FragColor = vec4(0.012, 0.014, 0.032, a * uOpacity);
    }
  `,
});

/**
 * Cria uma sombra de contato de `size` metros de diâmetro para pendurar na raiz
 * do rig (pés em y = 0).
 */
export function createContactShadow(size: number, opacity = 0.62): THREE.Mesh {
  const mesh = new THREE.Mesh(GEOMETRY, MATERIAL);
  mesh.name = 'contact-shadow';
  mesh.scale.set(size, 1, size);
  mesh.position.y = 0.045;
  mesh.renderOrder = 5;
  mesh.matrixAutoUpdate = true;
  return mesh;
}
