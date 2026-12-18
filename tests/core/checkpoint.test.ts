import { expect, test } from 'vitest';
import { restoreState } from '../../src/core/checkpoint';
import { AIRCRAFT } from '../../src/data';

test('restoring refills HP but keeps the checkpoint missiles and protected HP', () => {
  const ef02 = AIRCRAFT.find((a) => a.id === 'EF-02')!;
  expect(restoreState({ waveIndex: 1, missiles: 12, protectedHp: 430, escortProgress: 0.4 }, ef02)).toEqual({
    playerHp: 82,
    missiles: 12,
    protectedHp: 430,
    escortProgress: 0.4,
  });
});
