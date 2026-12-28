declare module 'n8ao' {
  import type * as THREE from 'three';
  import { Pass } from 'three/addons/postprocessing/Pass.js';

  export const DepthType: { Default: 1; Log: 2; Reverse: 3 };

  export class N8AOPass extends Pass {
    constructor(scene: THREE.Scene, camera: THREE.Camera, width?: number, height?: number);
    configuration: {
      aoSamples: number;
      aoRadius: number;
      aoTones: number;
      denoiseSamples: number;
      denoiseRadius: number;
      distanceFalloff: number;
      intensity: number;
      denoiseIterations: number;
      renderMode: number;
      biasOffset: number;
      biasMultiplier: number;
      color: THREE.Color;
      gammaCorrection: boolean;
      depthBufferType: number;
      screenSpaceRadius: boolean;
      halfRes: boolean;
      depthAwareUpsampling: boolean;
      autoRenderBeauty: boolean;
      colorMultiply: boolean;
      transparencyAware: boolean;
      stencil: boolean;
      accumulate: boolean;
      neuralDenoise: boolean;
      depthMips: boolean;
    };
    setSize(width: number, height: number): void;
    setDisplayMode(mode: string): void;
    setQualityMode(mode: string): void;
    dispose(): void;
  }
}
