import { describe, expect, test } from 'vitest';
import { computeRank, rankFromTotal, rankOrder } from '../../src/core/rank';

const perfect = { score: 1800, targetScore: 1800, hpRatio: 1, time: 200, parTime: 200, retries: 0 };

describe('computeRank', () => {
  test('a perfect run totals 100 and ranks S', () => {
    const r = computeRank(perfect);
    expect(r).toEqual({ scorePts: 50, hpPts: 25, timePts: 25, retryPenalty: 0, total: 100, rank: 'S' });
  });

  test('score above target is capped at 50 points', () => {
    expect(computeRank({ ...perfect, score: 5000 }).scorePts).toBe(50);
    expect(computeRank({ ...perfect, score: 900 }).scorePts).toBe(25);
  });

  test('exactly 90 total ranks S; just below ranks A', () => {
    const at90 = computeRank({ ...perfect, time: 280 });
    expect(at90.timePts).toBeCloseTo(15);
    expect(at90.rank).toBe('S');
    expect(computeRank({ ...perfect, time: 282 }).rank).toBe('A');
  });

  test('time points fall linearly from par to twice par', () => {
    expect(computeRank({ ...perfect, time: 400 }).timePts).toBe(0);
    expect(computeRank({ ...perfect, time: 900 }).timePts).toBe(0);
    expect(computeRank({ ...perfect, time: 300 }).timePts).toBeCloseTo(12.5);
    expect(computeRank({ ...perfect, time: 50 }).timePts).toBe(25);
  });

  test('protected HP is averaged with player HP', () => {
    expect(computeRank({ ...perfect, hpRatio: 1, protectedHpRatio: 0.5 }).hpPts).toBeCloseTo(18.75);
  });

  test('each retry costs 10 points and the total never goes negative', () => {
    expect(computeRank({ ...perfect, retries: 2 }).retryPenalty).toBe(20);
    expect(computeRank({ ...perfect, retries: 2 }).total).toBe(80);
    const worst = computeRank({ score: 0, targetScore: 1800, hpRatio: 0, time: 999, parTime: 200, retries: 20 });
    expect(worst.total).toBe(0);
    expect(worst.rank).toBe('D');
  });
});

describe('rankFromTotal', () => {
  test.each([
    [100, 'S'], [90, 'S'], [89.99, 'A'], [75, 'A'], [74.99, 'B'], [60, 'B'], [59.9, 'C'], [40, 'C'], [39.9, 'D'], [0, 'D'],
  ] as const)('%d → %s', (total, rank) => {
    expect(rankFromTotal(total)).toBe(rank);
  });
});

test('rankOrder orders S above D', () => {
  expect(['D', 'S', 'B', 'A', 'C'].sort((a, b) => rankOrder(b as never) - rankOrder(a as never))).toEqual(['S', 'A', 'B', 'C', 'D']);
});
