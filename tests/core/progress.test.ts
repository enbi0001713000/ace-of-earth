import { describe, expect, test } from 'vitest';
import { applyStageResult, isStageAvailable } from '../../src/core/progress';
import { createDefaultSave } from '../../src/core/save';
import { AIRCRAFT } from '../../src/data';

const clear = (stageNo: number, over: Partial<{ rank: 'S' | 'A' | 'B' | 'C' | 'D'; score: number; time: number; difficulty: 'easy' | 'normal' | 'hard' }> = {}) => ({
  stageNo, difficulty: 'normal' as const, rank: 'A' as const, score: 1500, time: 200, ...over,
});

describe('stage availability', () => {
  test('stage 1 is always open and stage 2 opens after clearing stage 1', () => {
    const save = createDefaultSave();
    expect(isStageAvailable(save, 1)).toBe(true);
    expect(isStageAvailable(save, 2)).toBe(false);
    const after = applyStageResult(save, clear(1, { difficulty: 'easy' }), AIRCRAFT).save;
    expect(isStageAvailable(after, 2)).toBe(true);
    expect(isStageAvailable(after, 3)).toBe(false);
  });
});

describe('applyStageResult', () => {
  test('clearing stage 3 unlocks EF-02 exactly once', () => {
    const first = applyStageResult(createDefaultSave(), clear(3), AIRCRAFT);
    expect(first.newlyUnlocked).toEqual(['EF-02']);
    expect(first.save.unlockedAircraft).toEqual(['EF-01', 'EF-02']);
    const again = applyStageResult(first.save, clear(3), AIRCRAFT);
    expect(again.newlyUnlocked).toEqual([]);
    expect(again.save.unlockedAircraft).toEqual(['EF-01', 'EF-02']);
  });

  test('keeps the best rank, highest score and fastest time independently', () => {
    const a = applyStageResult(createDefaultSave(), clear(1, { rank: 'A', score: 1500, time: 220 }), AIRCRAFT).save;
    const b = applyStageResult(a, clear(1, { rank: 'B', score: 1700, time: 180 }), AIRCRAFT).save;
    expect(b.records['1'].normal).toEqual({ bestRank: 'A', bestScore: 1700, bestTime: 180 });
  });

  test('records are kept per difficulty', () => {
    const n = applyStageResult(createDefaultSave(), clear(1, { rank: 'C', difficulty: 'normal' }), AIRCRAFT).save;
    const h = applyStageResult(n, clear(1, { rank: 'S', difficulty: 'hard' }), AIRCRAFT).save;
    expect(h.records['1'].normal!.bestRank).toBe('C');
    expect(h.records['1'].hard!.bestRank).toBe('S');
  });

  test('does not mutate the save it was given', () => {
    const save = createDefaultSave();
    const snapshot = structuredClone(save);
    applyStageResult(save, clear(3), AIRCRAFT);
    expect(save).toEqual(snapshot);
  });
});
