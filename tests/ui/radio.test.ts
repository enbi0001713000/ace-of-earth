import { describe, expect, test } from 'vitest';
import { RadioPanel, lineDuration } from '../../src/ui/hud/radio';
import type { Line } from '../../src/core/script';

const a: Line = { speaker: 'mio', text: '左だ、ファルコン。' };
const b: Line = { speaker: 'hikari', text: '敵編隊、方位二七〇。数は四。迎撃してください。高度は三千です。' };

describe('RadioPanel', () => {
  test('each line shows for max(2.5 s, 0.09 s per character)', () => {
    expect(lineDuration(a)).toBe(2.5);
    expect(lineDuration(b)).toBeCloseTo(b.text.length * 0.09);
  });

  test('shows pushed lines in order and empties afterwards', () => {
    const r = new RadioPanel(null);
    r.push([a, b]);
    expect(r.current).toEqual(a);
    r.update(2.4);
    expect(r.current).toEqual(a);
    r.update(0.2);
    expect(r.current).toEqual(b);
    r.update(lineDuration(b) + 0.01);
    expect(r.current).toBeNull();
  });

  test('lines pushed while one is showing wait their turn', () => {
    const r = new RadioPanel(null);
    r.push([a]);
    r.update(1);
    r.push([b]);
    expect(r.current).toEqual(a);
    r.update(1.6);
    expect(r.current).toEqual(b);
  });
});
