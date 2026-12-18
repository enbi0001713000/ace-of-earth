import { describe, expect, test } from 'vitest';
import { ENEMIES, STAGES } from '../../src/data';
import stage01 from '../../src/data/stages/stage01.json';
import stage02 from '../../src/data/stages/stage02.json';
import stage03 from '../../src/data/stages/stage03.json';
import { validateStage } from '../../src/core/stageSchema';

describe('stage data', () => {
  test('loads stages 1-3 in order', () => {
    expect(STAGES.map((s) => s.no)).toEqual([1, 2, 3]);
  });

  test('protected HP stays within 600-1000', () => {
    const hps = STAGES.filter((s) => s.protectedHp !== undefined).map((s) => s.protectedHp!);
    expect(hps).toEqual([800, 800]);
    for (const hp of hps) {
      expect(hp).toBeGreaterThanOrEqual(600);
      expect(hp).toBeLessThanOrEqual(1000);
    }
  });

  test('enemy fire interval is within 1.5-2.6 and never increases', () => {
    const intervals = STAGES.map((s) => s.enemyFireInterval);
    for (const v of intervals) {
      expect(v).toBeGreaterThanOrEqual(1.5);
      expect(v).toBeLessThanOrEqual(2.6);
    }
    for (let i = 1; i < intervals.length; i++) expect(intervals[i]).toBeLessThanOrEqual(intervals[i - 1]);
  });

  test('target score is 70-90% of all enemy points', () => {
    for (const s of STAGES) {
      const total = s.waves.flatMap((w) => w.groups).reduce((sum, g) => sum + ENEMIES[g.kind].points * g.count, 0);
      const ratio = s.targetScore / total;
      expect(ratio, `stage ${s.no}`).toBeGreaterThanOrEqual(0.7);
      expect(ratio, `stage ${s.no}`).toBeLessThanOrEqual(0.9);
    }
  });
});

describe('validateStage', () => {
  test('accepts the shipped stage files', () => {
    expect(validateStage(stage01).no).toBe(1);
    expect(validateStage(stage02).mission).toBe('defense');
    expect(validateStage(stage03).escortPath!.length).toBeGreaterThanOrEqual(2);
  });

  test('rejects an unknown mission type', () => {
    expect(() => validateStage({ ...stage01, mission: 'bogus' })).toThrow(/mission/);
  });

  test('rejects a defense stage without a facility', () => {
    const { facility: _f, ...rest } = stage02 as Record<string, unknown>;
    expect(() => validateStage(rest)).toThrow(/facility/);
  });

  test('rejects an escort stage whose path has fewer than 2 points', () => {
    expect(() => validateStage({ ...stage03, escortPath: [[0, 500, 0]] })).toThrow(/escortPath/);
  });

  test('rejects a stage with no waves', () => {
    expect(() => validateStage({ ...stage01, waves: [] })).toThrow(/waves/);
  });

  test('rejects protected HP outside 600-1000', () => {
    expect(() => validateStage({ ...stage02, protectedHp: 1200 })).toThrow(/protectedHp/);
  });

  test('rejects an unknown enemy kind in a spawn group', () => {
    const bad = structuredClone(stage01) as { waves: { groups: { kind: string }[] }[] };
    bad.waves[0].groups[0].kind = 'ufo';
    expect(() => validateStage(bad)).toThrow(/kind/);
  });
});
