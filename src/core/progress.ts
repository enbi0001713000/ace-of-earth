import { rankOrder } from './rank';
import type { SaveData, StageRecord } from './save';
import type { AircraftDef, AircraftId, Difficulty, Rank } from './types';

export interface StageResult {
  stageNo: number;
  difficulty: Difficulty;
  rank: Rank;
  score: number;
  time: number;
}

function isCleared(save: SaveData, stageNo: number): boolean {
  const rec = save.records[String(stageNo)];
  return !!rec && Object.values(rec).some(Boolean);
}

/** Stage 1 is always open; stage n opens once stage n-1 is cleared on any difficulty. */
export function isStageAvailable(save: SaveData, stageNo: number): boolean {
  return stageNo <= 1 || isCleared(save, stageNo - 1);
}

export function applyStageResult(
  save: SaveData,
  r: StageResult,
  aircraft: AircraftDef[],
): { save: SaveData; newlyUnlocked: AircraftId[] } {
  const next = structuredClone(save);
  const key = String(r.stageNo);
  const prev = next.records[key]?.[r.difficulty];
  const rec: StageRecord = prev
    ? {
        bestRank: rankOrder(r.rank) > rankOrder(prev.bestRank) ? r.rank : prev.bestRank,
        bestScore: Math.max(prev.bestScore, r.score),
        bestTime: Math.min(prev.bestTime, r.time),
      }
    : { bestRank: r.rank, bestScore: r.score, bestTime: r.time };
  next.records[key] = { ...next.records[key], [r.difficulty]: rec };

  const newlyUnlocked = aircraft
    .filter((a) => a.unlockStage === r.stageNo && !next.unlockedAircraft.includes(a.id))
    .map((a) => a.id);
  next.unlockedAircraft.push(...newlyUnlocked);
  return { save: next, newlyUnlocked };
}
