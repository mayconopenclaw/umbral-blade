/**
 * Parâmetros globais ajustáveis em tempo real (lil-gui / tecla H).
 * FASE 2: materiais PBR. FASE 3: ACES, céu procedural, IBL, sombras e neblina.
 * FASE 4: chuva, respingos, poças com reflexo planar, partículas espirituais,
 * luz volumétrica, rasgos no céu e SSS aproximado.
 * FASE 5: pós-processamento (N8AO, bloom HDR seletivo, motion blur, grading,
 * vinheta, grão e SMAA/FXAA via EffectComposer).
 */
export interface Settings {
  simulation: {
    timeScale: number;
    hitStop: number;
  };
  render: {
    pixelRatio: number;
    shadows: boolean;
    /** Resolução do shadow map (2048 desktop / 1024 mobile). */
    shadowMapSize: number;
    /** Exposição do ACESFilmicToneMapping. */
    exposure: number;
  };
  player: {
    maxHp: number;
    moveSpeed: number;
    sprintSpeed: number;
    accel: number;
    decel: number;
    dodgeSpeed: number;
    dodgeDuration: number;
    dodgeCost: number;
    dodgeIframeStart: number;
    dodgeIframeEnd: number;
    sprintCost: number;
    staminaRegen: number;
    spiritRegen: number;
    spiritCost: number;
    invulnAfterHit: number;
  };
  camera: {
    fov: number;
    distance: number;
    shoulder: number;
    height: number;
    pitch: number;
    sensitivity: number;
    damping: number;
    lookDamping: number;
    sprintFov: number;
    combatFov: number;
    zoomFov: number;
    shake: number;
    minPitch: number;
    maxPitch: number;
  };
  lights: {
    hemi: number;
    dir: number;
    fill: number;
    arena: number;
    shadowRadius: number;
    /** Bias do shadow map (evita shadow acne). */
    shadowBias: number;
    /** Normal bias (afasta a amostra pela normal; evita acne em superfícies curvas). */
    shadowNormalBias: number;
  };
  /** FASE 5 — pós-processamento (EffectComposer). */
  post: {
    enabled: boolean;
    /** Intensidade do SSAO (N8AO). 0 desliga o efeito. */
    ao: number;
    /** Raio do SSAO em metros. */
    aoRadius: number;
    bloom: number;
    /** Threshold HDR: só o que passa daqui floresce (emissores > 1). */
    bloomThreshold: number;
    bloomRadius: number;
    motionBlur: number;
    vignette: number;
    grain: number;
    saturation: number;
    contrast: number;
    /** Sharpening adaptativo (estilo CAS) compensando o haze do pós. */
    sharpen: number;
    /** Balanço tonal: negativo esfria (ciano), positivo puxa magenta. */
    temperature: number;
    /** 'smaa' | 'fxaa' | 'none' */
    aa: string;
  };
  /** FASE 4 — clima e efeitos dinâmicos. */
  fx: {
    /** Intensidade da chuva (0 = seca; 1 = padrão; 2 = tempestade). */
    rain: number;
    /** Vento (inclinação das gotas). */
    wind: number;
    /** Respingos no chão. */
    splashes: number;
    /** Partículas espirituais flutuantes. */
    motes: number;
    /** Força do reflexo planar nas poças. */
    puddles: number;
    /** Distorção/ondulação das poças. */
    ripple: number;
    /** Luz volumétrica (cones dos postes, feixes dos portais). */
    shafts: number;
    /** Rasgos luminosos no céu. */
    tears: number;
    /** Escala global da translucidez (SSS aproximado). */
    sss: number;
    /** Ligar/desligar o passe de reflexão planar. */
    reflections: boolean;
  };
  /** FASE 3 — céu procedural, IBL e neblina. */
  atmosphere: {
    cloudCover: number;
    cloudSpeed: number;
    horizonGlow: number;
    starIntensity: number;
    lightning: number;
    fogDensity: number;
    fogColor: string;
    envIntensity: number;
  };
  /** FASE 2 — ajuste ao vivo dos materiais PBR procedurais. */
  materials: {
    normalStrength: number;
    roughnessScale: number;
    metalnessScale: number;
    textureScale: number;
    wetClearcoat: number;
  };
  debug: {
    showColliders: boolean;
    showHud: boolean;
    invincible: boolean;
  };
}

export const settings: Settings = {
  simulation: {
    timeScale: 1,
    hitStop: 0.055,
  },
  render: {
    pixelRatio: 1.5,
    shadows: true,
    shadowMapSize: 2048,
    exposure: 1.22,
  },
  player: {
    maxHp: 120,
    moveSpeed: 5.4,
    sprintSpeed: 8.2,
    accel: 13,
    decel: 16,
    dodgeSpeed: 12.5,
    dodgeDuration: 0.42,
    dodgeCost: 22,
    dodgeIframeStart: 0.04,
    dodgeIframeEnd: 0.3,
    sprintCost: 12,
    staminaRegen: 26,
    spiritRegen: 3,
    spiritCost: 30,
    invulnAfterHit: 0.55,
  },
  camera: {
    fov: 58,
    distance: 4.6,
    shoulder: 0.62,
    height: 1.5,
    pitch: 0.2,
    sensitivity: 0.0022,
    damping: 16,
    lookDamping: 22,
    sprintFov: 4.5,
    combatFov: 3.5,
    zoomFov: 7,
    shake: 1,
    minPitch: -0.32,
    maxPitch: 0.85,
  },
  lights: {
    hemi: 0.72,
    dir: 2.0,
    fill: 0.18,
    arena: 66,
    shadowRadius: 21,
    shadowBias: -0.0004,
    shadowNormalBias: 0.05,
  },
  post: {
    enabled: true,
    ao: 5.0,
    aoRadius: 2.2,
    bloom: 0.24,
    bloomThreshold: 1.25,
    bloomRadius: 0.32,
    motionBlur: 0.5,
    vignette: 0.18,
    grain: 0.08,
    saturation: 1.05,
    contrast: 1.05,
    sharpen: 0.35,
    temperature: 0,
    aa: 'smaa',
  },
  fx: {
    rain: 1,
    wind: 0.25,
    splashes: 1,
    motes: 1,
    puddles: 1,
    ripple: 0.006,
    shafts: 1,
    tears: 1,
    sss: 1,
    reflections: true,
  },
  atmosphere: {
    cloudCover: 0.66,
    cloudSpeed: 0.4,
    horizonGlow: 1.0,
    starIntensity: 0.35,
    lightning: 0.7,
    fogDensity: 0.011,
    fogColor: '#1c2646',
    envIntensity: 1.1,
  },
  materials: {
    normalStrength: 1,
    roughnessScale: 1,
    metalnessScale: 1,
    textureScale: 1,
    wetClearcoat: 1,
  },
  debug: {
    showColliders: false,
    showHud: true,
    invincible: false,
  },
};
