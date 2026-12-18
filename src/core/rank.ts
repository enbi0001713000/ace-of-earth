import type { Rank } from './types';

export interface RankInput {
  score: number;
  targetScore: number;
  hpRatio: number;
  protectedHpRatio?: number;
  time: number;
  parTime: number;
  retries: number;
}

export interface RankBreakdown {
  scorePts: number;
  hpPts: number;
  timePts: number;
  retryPenalty: number;
  total: number;
  rank: Rank;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Rank thresholds from design doc 6.10. */
export function rankFromTotal(total: number): Rank {
  if (total >= 90) return 'S';
  if (total >= 75) return 'A';
  if (total >= 60) return 'B';
  if (total >= 40) return 'C';
  return 'D';
}

const ORDER: Record<Rank, number> = { S: 4, A: 3, B: 2, C: 1, D: 0 };
export function rankOrder(r: Rank): number {
  return ORDER[r];
}

/** 100-point rank formula from design doc 6.10. */
export function computeRank(i: RankInput): RankBreakdown {
  const scorePts = 50 * clamp01(i.score / i.targetScore);
  const hpRatio = i.protectedHpRatio === undefined ? i.hpRatio : (i.hpRatio + i.protectedHpRatio) / 2;
  const hpPts = 25 * clamp01(hpRatio);
  const timePts = 25 * clamp01((2 * i.parTime - i.time) / i.parTime);
  const retryPenalty = 10 * i.retries;
  const total = Math.max(0, scorePts + hpPts + timePts - retryPenalty);
  return { scorePts, hpPts, timePts, retryPenalty, total, rank: rankFromTotal(total) };
}
