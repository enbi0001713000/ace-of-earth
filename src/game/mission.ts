import type { MissionType } from '../core/types';

export type MissionStatus = 'running' | 'won' | 'lost';

export interface MissionSnapshot {
  allWavesCleared: boolean;
  protectedHp: number | null;
  escortProgress: number | null;
}

/** Design doc 6.2. Losing the protected target always wins over any victory condition. */
export function evaluateMission(type: MissionType, s: MissionSnapshot): MissionStatus {
  if (s.protectedHp !== null && s.protectedHp <= 0) return 'lost';
  if (type === 'escort') return (s.escortProgress ?? 0) >= 1 ? 'won' : 'running';
  return s.allWavesCleared ? 'won' : 'running';
}
