import { describe, expect, test } from 'vitest';
import { offscreenArrow } from '../../src/ui/hud/offscreen';

describe('offscreenArrow', () => {
  test('a point inside the view is on screen', () => {
    const a = offscreenArrow({ x: 0.2, y: 0.1, z: 0.5 }, 0.08);
    expect(a.onScreen).toBe(true);
    expect(a.x).toBeCloseTo(0.2);
    expect(a.y).toBeCloseTo(0.1);
  });

  test('a point off the right edge is pinned inside the margin and points right', () => {
    const a = offscreenArrow({ x: 3, y: 0, z: 0.5 }, 0.08);
    expect(a.onScreen).toBe(false);
    expect(a.x).toBeCloseTo(1 - 0.08);
    expect(a.y).toBeCloseTo(0);
    expect(a.angle).toBeCloseTo(0);
  });

  test('a point behind the camera is mirrored, so slightly right-behind points to the left edge', () => {
    const a = offscreenArrow({ x: 0.2, y: 0, z: 1.5 }, 0.08);
    expect(a.onScreen).toBe(false);
    expect(a.x).toBeCloseTo(-(1 - 0.08));
    expect(Math.abs(a.angle)).toBeCloseTo(Math.PI);
  });

  test('a point straight behind points down', () => {
    const a = offscreenArrow({ x: 0, y: 0, z: 1.5 }, 0.08);
    expect(a.onScreen).toBe(false);
    expect(a.y).toBeCloseTo(-(1 - 0.08));
  });
});
