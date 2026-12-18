import { describe, expect, test } from 'vitest';
import { QUALITY, QualityController, type QualityLevel } from '../../src/render/quality';

/** Feeds `seconds` worth of `frameMs` frames, advancing time by frameMs each, and returns non-null results. */
function feed(q: QualityController, clock: { t: number }, frameMs: number, seconds: number): QualityLevel[] {
  const out: QualityLevel[] = [];
  const n = Math.round((seconds * 1000) / frameMs);
  for (let i = 0; i < n; i++) {
    clock.t += frameMs / 1000;
    const r = q.sample(frameMs, clock.t);
    if (r !== null) out.push(r);
  }
  return out;
}

describe('QualityController', () => {
  test('drops one level after 2 s of slow frames, waits out the cooldown, then recovers after 10 s of fast frames', () => {
    const q = new QualityController('high', true);
    const clock = { t: 0 };
    expect(feed(q, clock, 25, 3)).toEqual(['medium']);
    expect(feed(q, clock, 25, 4)).toEqual([]);
    expect(feed(q, clock, 10, 12)).toEqual(['high']);
  });

  test('keeps dropping to low under sustained load but never below', () => {
    const q = new QualityController('high', true);
    const clock = { t: 0 };
    expect(feed(q, clock, 40, 30)).toEqual(['medium', 'low']);
  });

  test('never changes when auto is off', () => {
    const q = new QualityController('medium', false);
    const clock = { t: 0 };
    expect(feed(q, clock, 40, 10)).toEqual([]);
    expect(feed(q, clock, 8, 20)).toEqual([]);
  });

  test('profiles match the design values', () => {
    expect(QUALITY.high).toEqual({ pixelRatioCap: 2, particles: 1.0, drawDistance: 1.0, outlines: true });
    expect(QUALITY.medium).toEqual({ pixelRatioCap: 1.5, particles: 0.6, drawDistance: 0.8, outlines: true });
    expect(QUALITY.low).toEqual({ pixelRatioCap: 1.0, particles: 0.3, drawDistance: 0.6, outlines: false });
  });
});
