/**
 * FASE 4 — aproximação de Subsurface Scattering (translucidez fina) via
 * onBeforeCompile em MeshStandardMaterial / MeshPhysicalMaterial.
 *
 * Não é SSS de verdade (sem blur de espessura nem render target): adiciona
 *  - luz atravessando a superfície (backlight): quando a luz vem de trás do
 *    objeto em direção à câmera, o material "acende" com a cor de translucidez;
 *  - um leve wrap/rim nas silhuetas para tecido/cristal parecerem finos.
 * Barato e funciona com as luzes direcionais existentes (sol frio + rim magenta).
 * Usado no cachecol/capa do herói, tecidos dos inimigos e cristais do obelisco.
 */
import * as THREE from 'three';

export interface SssOptions {
  /** Cor da luz transmitida (sRGB). */
  color: number;
  /** Intensidade do backlight (1 = padrão). */
  strength: number;
  /** Expoente do backlight (maior = mais concentrado). */
  power?: number;
  /** Peso do brilho de silhueta (wrap). */
  rim?: number;
}

export interface SssHandle {
  uniform: { value: number };
  base: number;
}

export function applyThinTranslucency(mat: THREE.MeshStandardMaterial, opts: SssOptions): SssHandle {
  const strength = { value: opts.strength };
  const color = new THREE.Color(opts.color);
  const power = opts.power ?? 2.4;
  const rim = opts.rim ?? 0.35;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSssColor = { value: color };
    shader.uniforms.uSssStrength = strength;
    shader.uniforms.uSssPower = { value: power };
    shader.uniforms.uSssRim = { value: rim };
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec3 uSssColor;
uniform float uSssStrength;
uniform float uSssPower;
uniform float uSssRim;`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
  {
    // Backlight: luz que atravessa a superfície em direção à câmera.
    vec3 sssLight = vec3( 0.0 );
    for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {
      float sssBack = saturate( dot( geometryViewDir, - directionalLights[ i ].direction ) );
      sssLight += directionalLights[ i ].color * pow( sssBack, uSssPower );
    }
    reflectedLight.directDiffuse += uSssColor * diffuseColor.rgb * sssLight * uSssStrength * RECIPROCAL_PI;
  }
#endif
  {
    // Wrap de silhueta: dá volume translúcido mesmo sem contraluz forte.
    float sssRim = pow( 1.0 - saturate( dot( geometryNormal, geometryViewDir ) ), 3.0 );
    reflectedLight.indirectDiffuse += uSssColor * sssRim * uSssStrength * uSssRim * diffuseColor.rgb;
  }`,
      );
  };
  mat.customProgramCacheKey = () => `sss:${opts.color}:${power}:${rim}`;
  mat.needsUpdate = true;
  return { uniform: strength, base: opts.strength };
}
