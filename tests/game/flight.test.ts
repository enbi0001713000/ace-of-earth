import { Euler, Vector3 } from 'three';
import { describe, expect, test } from 'vitest';
import { createFlightState, forwardOf, stepFlight, type FlightState } from '../../src/game/flight';
import { NEUTRAL_INPUT, type FlightInput } from '../../src/game/input';
import { AIRCRAFT } from '../../src/data';
import type { Assists } from '../../src/core/settings';

const EF01 = AIRCRAFT[0];
const EF02 = AIRCRAFT[1];
const DT = 1 / 60;
const flat = () => 0;
const NONE: Assists = { aim: false, autoLevel: false, collision: false };

function run(s: FlightState, input: Partial<FlightInput>, seconds: number, assists = NONE, ac = EF01) {
  const results = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) results.push(stepFlight(s, { ...NEUTRAL_INPUT, ...input }, ac, assists, flat, DT));
  return results;
}

const fresh = (ac = EF01, pos = new Vector3(0, 800, 0)) => createFlightState(pos, 0, ac);

describe('speed', () => {
  test('full throttle reaches max speed scaled by the aircraft', () => {
    const a = fresh();
    run(a, { throttle: 1 }, 10);
    expect(a.speed).toBeCloseTo(260);
    const b = fresh(EF02);
    run(b, { throttle: 1 }, 10, NONE, EF02);
    expect(b.speed).toBeCloseTo(299);
  });

  test('brake reaches min speed and neutral returns to cruise', () => {
    const s = fresh();
    expect(s.speed).toBe(160);
    run(s, { throttle: -1 }, 10);
    expect(s.speed).toBeCloseTo(90);
    run(s, { throttle: 0 }, 10);
    expect(s.speed).toBeCloseTo(160);
  });
});

describe('turning and auto-level', () => {
  test('right stick banks right within the max bank and swings the nose to +x', () => {
    const s = fresh();
    run(s, { turn: 1 }, 2);
    expect(s.bank).toBeGreaterThan(0);
    expect(s.bank).toBeLessThanOrEqual(1.2);
    expect(forwardOf(s).x).toBeGreaterThan(0.3);
  });

  test('auto-level rolls the wings level when the stick is released', () => {
    const s = fresh();
    run(s, { turn: 1 }, 1);
    run(s, {}, 2, { ...NONE, autoLevel: true });
    expect(Math.abs(s.bank)).toBeLessThan(0.05);
  });

  test('without auto-level the bank is held', () => {
    const s = fresh();
    run(s, { turn: 1 }, 1);
    const before = s.bank;
    run(s, {}, 2);
    expect(s.bank).toBeCloseTo(before);
  });
});

describe('ground and collision assist', () => {
  function diving() {
    const s = createFlightState(new Vector3(0, 200, 0), 0, EF01);
    s.orientation.setFromEuler(new Euler(-Math.PI / 6, 0, 0, 'YXZ'));
    return s;
  }

  test('collision assist pulls up before the ground', () => {
    const s = diving();
    const results = [];
    let levelAt = Infinity;
    for (let i = 0; i < 300; i++) {
      results.push(stepFlight(s, NEUTRAL_INPUT, EF01, { ...NONE, collision: true }, flat, DT));
      if (forwardOf(s).y >= 0 && levelAt === Infinity) levelAt = (i + 1) * DT;
    }
    expect(results.some((r) => r.groundHit)).toBe(false);
    expect(levelAt).toBeLessThanOrEqual(2);
  });

  test('without the assist the dive hits the ground and bounces back above it', () => {
    const s = diving();
    const results = run(s, {}, 5);
    expect(results.some((r) => r.groundHit)).toBe(true);
    expect(s.position.y).toBeGreaterThan(0);
  });
});

describe('combat area boundary', () => {
  test('warns outside the area and steers home after 10 seconds', () => {
    const s = createFlightState(new Vector3(4100, 500, 0), 0, EF01);
    const first = stepFlight(s, NEUTRAL_INPUT, EF01, NONE, flat, DT);
    expect(first.boundaryWarning).toBe(true);
    run(s, {}, 10.1);
    expect(s.autoReturn).toBe(true);
    const d0 = Math.hypot(s.position.x, s.position.z);
    run(s, {}, 5);
    expect(Math.hypot(s.position.x, s.position.z)).toBeLessThan(d0);
  });

  test('returning inside the area clears the warning state', () => {
    const s = createFlightState(new Vector3(4100, 500, 0), 0, EF01);
    run(s, {}, 1);
    s.position.set(0, 500, 0);
    const r = stepFlight(s, NEUTRAL_INPUT, EF01, NONE, flat, DT);
    expect(r.boundaryWarning).toBe(false);
    expect(s.outOfBoundsTime).toBe(0);
    expect(s.autoReturn).toBe(false);
  });
});
