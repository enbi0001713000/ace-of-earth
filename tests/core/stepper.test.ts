import { expect, test } from 'vitest';
import { FixedStepper } from '../../src/core/stepper';

test('one 60Hz frame advances one step', () => {
  expect(new FixedStepper().advance(16.67)).toBe(1);
});

test('a huge frame after the tab returns is capped (Review Focus 1)', () => {
  const n = new FixedStepper().advance(5000);
  expect(n).toBeGreaterThanOrEqual(14);
  expect(n).toBeLessThanOrEqual(15);
});

test('leftover time accumulates into alpha', () => {
  const s = new FixedStepper();
  expect(s.advance(10)).toBe(0);
  expect(s.alpha).toBeCloseTo(0.6);
  expect(s.advance(10)).toBe(1);
  expect(s.alpha).toBeCloseTo(0.2);
});
