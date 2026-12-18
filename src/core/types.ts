export const DIFFICULTIES = ['easy', 'normal', 'hard'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export const MISSION_TYPES = ['intercept', 'defense', 'escort'] as const;
export type MissionType = (typeof MISSION_TYPES)[number];

export type Rank = 'S' | 'A' | 'B' | 'C' | 'D';
export type AircraftId = 'EF-01' | 'EF-02' | 'EF-03' | 'EF-04' | 'EF-05';

export const CHARACTER_IDS = ['hayato', 'mio', 'shota', 'tachibana', 'hikari', 'weiss'] as const;
export type CharacterId = (typeof CHARACTER_IDS)[number];

export const ENEMY_KINDS = ['fighter', 'bomber', 'leader', 'heavyBomber'] as const;
export type EnemyKind = (typeof ENEMY_KINDS)[number];

export const THEME_IDS = ['ocean-day', 'harbor-dusk', 'storm-ocean'] as const;
export type ThemeId = (typeof THEME_IDS)[number];

export type Vec3 = [number, number, number];

export interface DifficultyMul {
  enemyHp: number;
  enemyDamage: number;
  fireInterval: number;
  missileFreq: number;
}

export interface AircraftDef {
  id: AircraftId;
  name: string;
  hp: number;
  missiles: number;
  gunPower: number;
  speedMul: number;
  turnMul: number;
  unlockStage: number | null;
  description: string;
}

export interface CharacterDef {
  id: CharacterId;
  name: string;
  callsign: string;
  role: string;
  alias: string;
}

export interface EnemyDef {
  kind: EnemyKind;
  hp: number;
  points: number;
  speed: number;
  turnRate: number;
  gunDamage: number;
  missileDamage: number;
  bombDamage: number;
  firesMissiles: boolean;
  radius: number;
}

export const FORMATIONS = ['line', 'vee', 'scatter'] as const;

export interface SpawnGroup {
  kind: EnemyKind;
  count: number;
  position: Vec3;
  formation: (typeof FORMATIONS)[number];
  delay?: number;
  target?: 'player' | 'protected';
}

export interface WaveDef {
  groups: SpawnGroup[];
  boss?: boolean;
  startsAfter?: number;
}

export interface StageDef {
  no: number;
  title: string;
  mission: MissionType;
  theme: ThemeId;
  wingmen: CharacterId[];
  waves: WaveDef[];
  parTime: number;
  targetScore: number;
  enemyFireInterval: number;
  enemyStatMul: number;
  protectedHp?: number;
  facility?: { position: Vec3; radius: number };
  escortPath?: Vec3[];
  escortSpeed?: number;
}
