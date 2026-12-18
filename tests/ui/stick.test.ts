import { describe, expect, test } from 'vitest';
import { stickVector } from '../../src/ui/input/stick';

describe('stickVector', () => {
  const o = { x: 200, y: 300 };
  test('scales by the radius and flips y so up is positive', () => {
    expect(stickVector(o, { x: 250, y: 300 }, 100)).toEqual({ x: 0.5, y: 0 });
    expect(stickVector(o, { x: 200, y: 200 }, 100)).toEqual({ x: 0, y: 1 });
  });

  test('clamps to the unit circle', () => {
    const v = stickVector(o, { x: 400, y: 300 }, 100);
    expect(v.x).toBeLessThanOrEqual(1);
    expect(v.x).toBeCloseTo(1);
    const d = stickVector(o, { x: 400, y: 100 }, 100);
    expect(Math.hypot(d.x, d.y)).toBeCloseTo(1);
  });

  test('ignores movement inside the 0.12 dead zone', () => {
    expect(stickVector(o, { x: 205, y: 300 }, 100)).toEqual({ x: 0, y: 0 });
    expect(stickVector(o, { x: 200, y: 289 }, 100)).toEqual({ x: 0, y: 0 });
  });
});
