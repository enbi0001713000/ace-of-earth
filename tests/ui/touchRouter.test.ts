import { describe, expect, test } from 'vitest';
import { TouchRouter, type Control } from '../../src/ui/input/touchRouter';

// 1000×500 screen; gun button at (900, 400), missile at (800, 400).
const W = 1000;
const H = 500;
function hit(x: number, y: number): Control | null {
  if (Math.hypot(x - 900, y - 400) < 40) return 'gun';
  if (Math.hypot(x - 800, y - 400) < 40) return 'missile';
  return null;
}
const make = () => new TouchRouter(hit, () => W, () => H);

describe('TouchRouter (multi-touch)', () => {
  test('three fingers drive the left stick, the look stick and the gun at once', () => {
    const r = make();
    r.down(1, 200, 300);
    r.down(2, 700, 150);
    r.down(3, 900, 400);
    r.move(1, 230, 300);
    r.move(2, 700, 120);
    const s = r.state();
    expect(s.left).not.toBeNull();
    expect(s.left!.x).toBeGreaterThan(0);
    expect(s.look).not.toBeNull();
    expect(s.look!.y).toBeGreaterThan(0);
    expect(s.held.has('gun')).toBe(true);
  });

  test('lifting the gun finger keeps both sticks', () => {
    const r = make();
    r.down(1, 200, 300);
    r.down(2, 700, 150);
    r.down(3, 900, 400);
    r.up(3);
    const s = r.state();
    expect(s.held.has('gun')).toBe(false);
    expect(s.left).not.toBeNull();
    expect(s.look).not.toBeNull();
  });

  test('a left-stick finger that slides into the right half stays the left stick', () => {
    const r = make();
    r.down(1, 200, 300);
    r.move(1, 700, 300);
    const s = r.state();
    expect(s.left).not.toBeNull();
    expect(s.left!.x).toBeCloseTo(1);
    expect(s.look).toBeNull();
  });

  test('a finger sliding onto a button does not press it', () => {
    const r = make();
    r.down(2, 600, 300);
    r.move(2, 900, 400);
    expect(r.state().held.has('gun')).toBe(false);
  });

  test('pointercancel releases only that finger', () => {
    const r = make();
    r.down(1, 200, 300);
    r.down(2, 700, 150);
    r.down(3, 900, 400);
    r.cancel(2);
    const s = r.state();
    expect(s.look).toBeNull();
    expect(s.left).not.toBeNull();
    expect(s.held.has('gun')).toBe(true);
  });

  test('a button press is reported once in pressed', () => {
    const r = make();
    r.down(4, 800, 400);
    expect([...r.state().pressed]).toEqual(['missile']);
    expect(r.state().pressed.size).toBe(0);
    expect(r.state().held.has('missile')).toBe(true);
  });

  test('stick radius follows 0.12 × screen height', () => {
    const r = make();
    r.down(1, 200, 300);
    r.move(1, 200 + 0.12 * H * 0.5, 300);
    expect(r.state().left!.x).toBeCloseTo(0.5);
  });
});
