import { describe, expect, test } from 'vitest';
import type { WaveDef } from '../../src/core/types';
import { WaveDirector, type WaveEvent } from '../../src/core/waves';
import { STAGES } from '../../src/data';

// A fixed copy of the original stage-1 layout, so tuning the real stage data never breaks these
// mechanics tests: wave 0 has one undelayed group, wave 1 has a group delayed by 6 s, wave 2 is the boss.
const FIXTURE: WaveDef[] = [
  { groups: [{ kind: 'fighter', count: 4, position: [0, 800, -2200], formation: 'vee' }] },
  {
    groups: [
      { kind: 'fighter', count: 3, position: [-2200, 900, -1500], formation: 'line' },
      { kind: 'fighter', count: 3, position: [2200, 700, -1800], formation: 'line', delay: 6 },
    ],
  },
  {
    boss: true,
    groups: [
      { kind: 'leader', count: 1, position: [0, 1000, -2800], formation: 'line' },
      { kind: 'fighter', count: 2, position: [0, 1000, -2600], formation: 'vee' },
    ],
  },
];

const types = (evs: WaveEvent[]) => evs.map((e) => (e.type === 'waveStart' ? `start${e.index}${e.boss ? 'B' : ''}` : e.type === 'spawn' ? `spawn${e.wave}:${e.group.kind}x${e.group.count}` : 'cleared'));

describe('WaveDirector (stage-1 layout)', () => {
  const stage1 = { waves: FIXTURE };

  test('first update starts wave 0 and spawns its undelayed groups', () => {
    const d = new WaveDirector(stage1.waves, 3);
    expect(types(d.update(0, 0))).toEqual(['start0', 'spawn0:fighterx4']);
    expect(d.currentWave).toBe(0);
  });

  test('next wave waits for the field to clear, then the gap', () => {
    const d = new WaveDirector(stage1.waves, 3);
    d.update(0, 0);
    expect(d.update(1, 4)).toEqual([]);
    expect(d.update(30, 1)).toEqual([]);
    expect(d.update(31, 0)).toEqual([]);
    expect(d.update(33.9, 0)).toEqual([]);
    expect(types(d.update(34, 0))).toEqual(['start1', 'spawn1:fighterx3']);
  });

  test('delayed groups spawn after their delay', () => {
    const d = new WaveDirector(stage1.waves, 3);
    d.update(0, 0);
    d.update(1, 0);
    d.update(4, 0); // wave 1 starts at 4
    expect(d.update(9.9, 3)).toEqual([]);
    expect(types(d.update(10, 3))).toEqual(['spawn1:fighterx3']);
  });

  test('boss wave is flagged and allWavesCleared fires exactly once', () => {
    const d = new WaveDirector(stage1.waves, 3);
    const all: WaveEvent[] = [];
    let alive = 0;
    for (let t = 0; t <= 120; t += 0.5) {
      const evs = d.update(t, alive);
      all.push(...evs);
      alive = evs.some((e) => e.type === 'spawn') ? 1 : 0; // everything spawned dies next tick
    }
    expect(types(all).filter((s) => s.startsWith('start'))).toEqual(['start0', 'start1', 'start2B']);
    expect(types(all).filter((s) => s === 'cleared')).toHaveLength(1);
    expect(types(all).at(-1)).toBe('cleared');
  });
});

describe('WaveDirector (stage 3 startsAfter)', () => {
  test('a timed wave starts even while enemies remain', () => {
    const d = new WaveDirector(STAGES[2].waves, 3);
    d.update(0, 0);
    expect(d.update(69.9, 4)).toEqual([]);
    expect(types(d.update(70, 4))[0]).toBe('start1');
  });

  test('a timed wave starts early when the previous wave is cleared first', () => {
    const d = new WaveDirector(STAGES[2].waves, 3);
    d.update(0, 0);
    d.update(20, 0);
    expect(types(d.update(23, 0))[0]).toBe('start1');
  });
});

test('restart replays the chosen wave from its start', () => {
  const d = new WaveDirector(FIXTURE, 3);
  d.update(0, 0);
  d.update(1, 0);
  d.update(4, 0);
  expect(types(d.restart(1, 50))).toEqual(['start1', 'spawn1:fighterx3']);
  expect(d.currentWave).toBe(1);
  expect(types(d.update(56, 3))).toEqual(['spawn1:fighterx3']);
});
