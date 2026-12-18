import { expect, test } from 'vitest';
import { effectiveEnemy } from '../../src/core/difficulty';
import { ENEMIES, STAGES } from '../../src/data';

test('easy stage 1 fighter is weaker and slower to fire', () => {
  const e = effectiveEnemy(ENEMIES.fighter, STAGES[0], 'easy');
  expect(e.hp).toBeCloseTo(24);
  expect(e.gunDamage).toBeCloseTo(2);
  expect(e.missileDamage).toBeCloseTo(9);
  expect(e.bombDamage).toBe(0);
  expect(e.fireInterval).toBeCloseTo(3.64);
  expect(e.missileInterval).toBeCloseTo(16);
});

test('hard stage 2 fighter combines stage and difficulty multipliers', () => {
  const e = effectiveEnemy(ENEMIES.fighter, STAGES[1], 'hard');
  expect(e.hp).toBeCloseTo(37.44);
  expect(e.gunDamage).toBeCloseTo(4 * 1.04 * 1.4);
  expect(e.fireInterval).toBeCloseTo(2.016);
  expect(e.missileInterval).toBeCloseTo(8 / 1.3);
});

test('normal stage 2 bomber bomb damage includes the stage multiplier', () => {
  expect(effectiveEnemy(ENEMIES.bomber, STAGES[1], 'normal').bombDamage).toBeCloseTo(62.4);
});
