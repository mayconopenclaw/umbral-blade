/** Definições de golpes da Fase 1 (tempos em segundos, distâncias em metros). */
export type AttackKind = 'light' | 'heavy';

export interface AttackDef {
  id: string;
  kind: AttackKind;
  label: string;
  /** Duração total do estado de ataque. */
  duration: number;
  /** Janela ativa do golpe (momento em que o dano é resolvido). */
  hitStart: number;
  hitEnd: number;
  damage: number;
  range: number;
  /** Meio ângulo do cone de acerto (radianos). */
  halfAngle: number;
  knockback: number;
  /** Velocidade do impulso para frente durante o golpe. */
  lunge: number;
  /** Multiplicador de tremor de câmera. */
  trauma: number;
  /** Pulso de zoom (0..1). */
  zoom: number;
  /** Hitstop aplicado ao acertar. */
  hitStop: number;
}

export const LIGHT_CHAIN: AttackDef[] = [
  {
    id: 'light-1',
    kind: 'light',
    label: 'Corte I',
    duration: 0.46,
    hitStart: 0.13,
    hitEnd: 0.23,
    damage: 16,
    range: 2.55,
    halfAngle: 1.05,
    knockback: 2.4,
    lunge: 3.4,
    trauma: 0.12,
    zoom: 0.12,
    hitStop: 0.045,
  },
  {
    id: 'light-2',
    kind: 'light',
    label: 'Corte II',
    duration: 0.44,
    hitStart: 0.12,
    hitEnd: 0.22,
    damage: 17,
    range: 2.65,
    halfAngle: 1.1,
    knockback: 2.6,
    lunge: 3.6,
    trauma: 0.14,
    zoom: 0.14,
    hitStop: 0.05,
  },
  {
    id: 'light-3',
    kind: 'light',
    label: 'Corte III',
    duration: 0.62,
    hitStart: 0.18,
    hitEnd: 0.3,
    damage: 30,
    range: 2.85,
    halfAngle: 1.15,
    knockback: 4.6,
    lunge: 4.4,
    trauma: 0.26,
    zoom: 0.22,
    hitStop: 0.07,
  },
];

export const HEAVY_ATTACK: AttackDef = {
  id: 'heavy',
  kind: 'heavy',
  label: 'Talho Pesado',
  duration: 0.86,
  hitStart: 0.33,
  hitEnd: 0.45,
  damage: 42,
  range: 3.05,
  halfAngle: 0.8,
  knockback: 6.2,
  lunge: 3.2,
  trauma: 0.36,
  zoom: 0.34,
  hitStop: 0.085,
};

export interface SpiritBurstDef {
  duration: number;
  burstAt: number;
  radius: number;
  damage: number;
  knockback: number;
  hitStop: number;
}

export const SPIRIT_BURST: SpiritBurstDef = {
  duration: 0.74,
  burstAt: 0.3,
  radius: 5.2,
  damage: 36,
  knockback: 5.5,
  hitStop: 0.09,
};

export const ENEMY_ATTACK = {
  windup: 0.62,
  strike: 0.2,
  recover: 0.55,
  range: 2.45,
  halfAngle: 0.85,
  damage: 12,
  cooldown: 0.95,
};

export function attackByIndex(index: number, kind: AttackKind): AttackDef {
  if (kind === 'heavy') return HEAVY_ATTACK;
  return LIGHT_CHAIN[Math.max(0, Math.min(LIGHT_CHAIN.length - 1, index))];
}
