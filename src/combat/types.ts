export type EnemyState =
  | 'idle'
  | 'chase'
  | 'windup'
  | 'attack'
  | 'recover'
  | 'stagger'
  | 'return'
  | 'dead';

export interface EnemySnapshot {
  id: number;
  name: string;
  state: EnemyState;
  hp: number;
  maxHp: number;
  alive: boolean;
  x: number;
  y: number;
  z: number;
  zone: string;
  aggro: boolean;
}
