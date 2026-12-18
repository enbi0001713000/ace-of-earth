import { Vector3 } from 'three';
import { describe, expect, test } from 'vitest';
import { bomberAi, createFighterMemory, fighterAi, steerToward, wingmanAi, type AiBody, type FighterMemory } from '../../src/game/ai';
import type { EffectiveEnemy } from '../../src/core/difficulty';

const DT = 1 / 60;
const FWD = new Vector3(0, 0, -1);
const body = (id: number, pos: Vector3, forward = FWD, speed = 150): AiBody => ({ id, pos, forward: forward.clone(), speed });
const FX: EffectiveEnemy = { hp: 30, gunDamage: 4, missileDamage: 18, bombDamage: 0, fireInterval: 2, missileInterval: 8 };
const mem = (): FighterMemory => ({ mode: 'pursue', modeTime: 0, missileCooldown: 0, gunCooldown: 0, incomingSeen: false });
const self = () => body(1, new Vector3(0, 500, 0));
const ahead = (d: number) => body(2, new Vector3(0, 500, -d), new Vector3(0, 0, -1), 0);

describe('steerToward', () => {
  test('turns right toward a point ahead-right and climbs toward a point ahead-above', () => {
    expect(steerToward(self(), new Vector3(300, 500, -1000)).turn).toBeGreaterThan(0);
    expect(steerToward(self(), new Vector3(0, 800, -1000)).pitch).toBeGreaterThan(0);
    expect(steerToward(self(), new Vector3(-300, 500, -1000)).turn).toBeLessThan(0);
  });

  test('a point dead ahead needs no input', () => {
    const c = steerToward(self(), new Vector3(0, 500, -1000));
    expect(Math.abs(c.turn)).toBeLessThan(0.05);
    expect(Math.abs(c.pitch)).toBeLessThan(0.05);
  });
});

describe('fighterAi', () => {
  test('fires the gun at a target 500 ahead, then waits fireInterval', () => {
    const m = mem();
    expect(fighterAi(self(), m, ahead(500), false, FX, false, () => 0.5, DT).fireGun).toBe(true);
    let firedAgainAt = -1;
    for (let i = 1; i < 200; i++) {
      if (fighterAi(self(), m, ahead(500), false, FX, false, () => 0.5, DT).fireGun) {
        firedAgainAt = i * DT;
        break;
      }
    }
    expect(firedAgainAt).toBeGreaterThanOrEqual(2 - 1e-6);
    expect(firedAgainAt).toBeLessThan(2.1);
  });

  test('a leader fires 0.7 times as often', () => {
    const m = mem();
    fighterAi(self(), m, ahead(500), false, FX, true, () => 0.5, DT);
    expect(m.gunCooldown).toBeCloseTo(2 * 0.7, 1);
  });

  test('fires a missile inside 2000 and 15° when the cooldown is ready', () => {
    const m = mem();
    const c = fighterAi(self(), m, ahead(1800), false, FX, false, () => 0.5, DT);
    expect(c.fireMissile).toBe(true);
    expect(c.fireGun).toBe(false);
    expect(m.missileCooldown).toBeCloseTo(8);
    const noMissiles = mem();
    expect(fighterAi(self(), noMissiles, ahead(1800), false, { ...FX, missileDamage: 0 }, false, () => 0.5, DT).fireMissile).toBe(false);
  });

  function breakOffDuration(aggressive: boolean): { at29: string; back: number } {
    const m = mem();
    fighterAi(self(), m, ahead(200), false, FX, aggressive, () => 0.5, DT);
    expect(m.mode).toBe('breakOff');
    let at29 = '';
    for (let i = 1; i < 400; i++) {
      fighterAi(self(), m, ahead(1500), false, FX, aggressive, () => 0.5, DT);
      if (i === Math.round((aggressive ? 1.4 : 2.9) / DT)) at29 = m.mode;
      if (m.mode === 'pursue') return { at29, back: (i + 1) * DT };
    }
    return { at29, back: Infinity };
  }

  test('breaks off inside 250 and returns to pursuit after 3 s', () => {
    const r = breakOffDuration(false);
    expect(r.at29).toBe('breakOff');
    expect(r.back).toBeCloseTo(3, 1);
  });

  test('a leader breaks off for only 1.5 s', () => {
    const r = breakOffDuration(true);
    expect(r.at29).toBe('breakOff');
    expect(r.back).toBeCloseTo(1.5, 1);
  });

  test('breaks off after pursuing for 6 s', () => {
    const m = mem();
    for (let i = 0; i < 6 * 60 + 2; i++) fighterAi(self(), m, ahead(1500), false, FX, false, () => 0.5, DT);
    expect(m.mode).toBe('breakOff');
  });

  test('an incoming missile triggers evasion on a low roll only', () => {
    const a = mem();
    const c = fighterAi(self(), a, ahead(1500), true, FX, false, () => 0.3, DT);
    expect(a.mode).toBe('evade');
    expect(Math.abs(c.turn)).toBe(1);
    expect(c.throttle).toBe(1);
    const b = mem();
    fighterAi(self(), b, ahead(1500), true, FX, false, () => 0.7, DT);
    expect(b.mode).toBe('pursue');
  });

  test('the evasion roll happens once per incoming missile', () => {
    const m = mem();
    let rolls = 0;
    const rng = () => {
      rolls++;
      return 0.7;
    };
    for (let i = 0; i < 30; i++) fighterAi(self(), m, ahead(1500), true, FX, false, rng, DT);
    expect(rolls).toBe(1);
  });

  test('createFighterMemory starts in pursuit with a staggered missile cooldown', () => {
    const m = createFighterMemory(FX, () => 0);
    expect(m.mode).toBe('pursue');
    expect(m.missileCooldown).toBeGreaterThan(0);
    expect(m.missileCooldown).toBeLessThanOrEqual(FX.missileInterval);
  });
});

describe('bomberAi', () => {
  test('heads for the facility', () => {
    const c = bomberAi(self(), new Vector3(1000, 0, -1000), null);
    expect(c.turn).toBeGreaterThan(0);
    expect(c.fireGun).toBe(false);
  });

  test('heads for the transport when there is no facility, toward altitude 400', () => {
    const c = bomberAi(self(), null, body(9, new Vector3(-1000, 450, -1000)));
    expect(c.turn).toBeLessThan(0);
    expect(c.pitch).toBeLessThan(0);
  });
});

describe('wingmanAi', () => {
  const player = body(0, new Vector3(0, 500, 0));

  test('chases the nearest enemy within 2000 of the player and ignores farther ones', () => {
    const w = body(5, new Vector3(50, 500, 50));
    const far = body(20, new Vector3(0, 500, -2500));
    const near = body(21, new Vector3(1500, 500, 0));
    const c = wingmanAi(w, [far, near], player);
    expect(c.targetId).toBe(21);
    expect(wingmanAi(w, [far], player).targetId).toBeNull();
  });

  test('fires inside 600 and 8°', () => {
    const w = body(5, new Vector3(0, 500, 0));
    expect(wingmanAi(w, [body(30, new Vector3(0, 500, -500))], player).fireGun).toBe(true);
    expect(wingmanAi(w, [body(30, new Vector3(0, 500, -900))], player).fireGun).toBe(false);
  });

  test('returns to the right rear of the player with no enemies', () => {
    const w = body(5, new Vector3(-500, 500, 0));
    const c = wingmanAi(w, [], player);
    expect(c.targetId).toBeNull();
    expect(c.turn).toBeGreaterThan(0);
  });
});
