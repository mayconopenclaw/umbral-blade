export type PlayerState = 'idle' | 'move' | 'dodge' | 'attack' | 'skill' | 'hit' | 'dead';

export interface PlayerSnapshot {
  x: number;
  y: number;
  z: number;
  yaw: number;
  state: PlayerState;
  hp: number;
  maxHp: number;
  spirit: number;
  stamina: number;
  speed: number;
  comboIndex: number;
  attackId: string | null;
  invulnerable: boolean;
  dead: boolean;
  dodgeT: number;
  stateTime: number;
}
