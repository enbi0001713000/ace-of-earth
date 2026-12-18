import type { AircraftDef } from './types';

export interface Checkpoint {
  waveIndex: number;
  missiles: number;
  protectedHp: number | null;
  escortProgress: number | null;
}

/** Design doc 6.14: HP is refilled; missiles and protected HP return to their checkpoint values. */
export function restoreState(cp: Checkpoint, ac: AircraftDef) {
  return {
    playerHp: ac.hp,
    missiles: cp.missiles,
    protectedHp: cp.protectedHp,
    escortProgress: cp.escortProgress,
  };
}
