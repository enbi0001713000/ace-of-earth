import { describe, expect, test } from 'vitest';
import { evaluateMission } from '../../src/game/mission';

describe('evaluateMission', () => {
  test('intercept is won once every wave is cleared', () => {
    expect(evaluateMission('intercept', { allWavesCleared: true, protectedHp: null, escortProgress: null })).toBe('won');
    expect(evaluateMission('intercept', { allWavesCleared: false, protectedHp: null, escortProgress: null })).toBe('running');
  });

  test('defense is lost when the facility falls, even after the last wave', () => {
    expect(evaluateMission('defense', { allWavesCleared: true, protectedHp: 0, escortProgress: null })).toBe('lost');
    expect(evaluateMission('defense', { allWavesCleared: true, protectedHp: 120, escortProgress: null })).toBe('won');
    expect(evaluateMission('defense', { allWavesCleared: false, protectedHp: 120, escortProgress: null })).toBe('running');
  });

  test('escort is won on arrival regardless of waves and lost when the transport falls', () => {
    expect(evaluateMission('escort', { allWavesCleared: false, protectedHp: 50, escortProgress: 1 })).toBe('won');
    expect(evaluateMission('escort', { allWavesCleared: true, protectedHp: 50, escortProgress: 0.6 })).toBe('running');
    expect(evaluateMission('escort', { allWavesCleared: false, protectedHp: 0, escortProgress: 0.5 })).toBe('lost');
    expect(evaluateMission('escort', { allWavesCleared: false, protectedHp: 0, escortProgress: 1 })).toBe('lost');
  });
});
