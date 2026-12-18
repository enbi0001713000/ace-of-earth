import { Vector3 } from 'three';
import { describe, expect, test } from 'vitest';
import { MouseFlight } from '../../src/ui/input/mouseFlight';
import { createFlightState } from '../../src/game/flight';
import { AIRCRAFT } from '../../src/data';

const state = () => createFlightState(new Vector3(0, 800, 0), 0, AIRCRAFT[0]);

describe('MouseFlight', () => {
  test('moving right turns right and moving up climbs', () => {
    const m = new MouseFlight();
    m.setLocked(true);
    const s = state();
    m.onMove(120, 0);
    expect(m.steer(s).turn).toBeGreaterThan(0);
    const up = new MouseFlight();
    up.setLocked(true);
    up.onMove(0, -120);
    expect(up.steer(s).pitch).toBeGreaterThan(0);
  });

  test('pitch aim is limited to ±60°', () => {
    const m = new MouseFlight();
    m.setLocked(true);
    m.onMove(0, -100000);
    const s = state();
    m.steer(s);
    expect(m.aimPitch).toBeCloseTo(Math.PI / 3);
  });

  test('losing the pointer lock gives no input and recentres on the nose', () => {
    const m = new MouseFlight();
    m.setLocked(true);
    const s = state();
    m.onMove(400, -200);
    m.setLocked(false);
    m.onMove(400, 0);
    expect(m.steer(s)).toEqual({ pitch: 0, turn: 0 });
    m.setLocked(true);
    const again = m.steer(s);
    expect(Math.abs(again.turn)).toBeLessThan(0.05);
    expect(Math.abs(again.pitch)).toBeLessThan(0.05);
  });
});
