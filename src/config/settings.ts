/**
 * Parâmetros globais ajustáveis em tempo real (lil-gui / tecla H).
 * FASE 2: materiais PBR procedurais. FASE 3: tone mapping ACES + exposição,
 * céu procedural, IBL (PMREM), sombras suaves e neblina (FogExp2).
 * Fases 4–5 acrescentam partículas, reflexos, bloom etc. a este objeto.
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
    arena: 88,
    shadowRadius: 21,
    shadowBias: -0.0004,
    shadowNormalBias: 0.05,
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
