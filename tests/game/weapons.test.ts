import { Vector3 } from 'three';
import { describe, expect, test } from 'vitest';
import {
  aimAssistDir,
  computeWarning,
  decoyMissiles,
  fireBullet,
  hardTurnEvade,
  stepFlare,
  stepMissile,
  tryFlare,
  updateLock,
  type FlareState,
  type LockState,
  type Missile,
} from '../../src/game/weapons';

const DT = 1 / 60;
const ORIGIN = new Vector3(0, 0, 0);
const FORWARD = new Vector3(0, 0, -1);
const deg = (d: number) => (d * Math.PI) / 180;
/** A point `dist` away from the origin, `angleDeg` to the right of the nose. */
const at = (angleDeg: number, dist: number) => new Vector3(Math.sin(deg(angleDeg)) * dist, 0, -Math.cos(deg(angleDeg)) * dist);
const newLock = (): LockState => ({ targetId: null, progress: 0, locked: false });

function lockFor(lock: LockState, seconds: number, targets: { id: number; pos: Vector3 }[]) {
  let l = lock;
  for (let i = 0; i < Math.round(seconds / DT); i++) l = updateLock(l, ORIGIN, FORWARD, targets, DT);
  return l;
}

function missile(id: number, targetId: number | null, pos = new Vector3(0, 0, 500)): Missile {
  return { id, pos, vel: new Vector3(0, 0, -420), targetId, owner: 'enemy', damage: 60, ttl: 8, speed: 420, turnRate: 2.2 };
}

describe('bullets and aim assist', () => {
  test('a bullet flies along its direction and lives for range / speed', () => {
    const b = fireBullet(ORIGIN, FORWARD, 'player', 6);
    expect(b.vel.z).toBeCloseTo(-900);
    expect(b.ttl).toBeCloseTo(1100 / 900);
    expect(b.owner).toBe('player');
    expect(b.damage).toBe(6);
  });

  test('aim assist bends toward an enemy 2° off the nose but not 10°', () => {
    const near = aimAssistDir(FORWARD, ORIGIN, [at(2, 800)]);
    expect(near.angleTo(at(2, 800).normalize())).toBeLessThan(1e-6);
    const far = aimAssistDir(FORWARD, ORIGIN, [at(10, 800)]);
    expect(far.angleTo(FORWARD)).toBeLessThan(1e-6);
  });
});

describe('lock-on', () => {
  const ahead = [{ id: 1, pos: at(0, 1000) }];

  test('locks after 0.8 s on a target dead ahead but not after 0.7 s', () => {
    expect(lockFor(newLock(), 0.7, ahead).locked).toBe(false);
    const l = lockFor(newLock(), 0.8, ahead);
    expect(l.locked).toBe(true);
    expect(l.targetId).toBe(1);
  });

  test('progress resets when the target leaves the cone', () => {
    const l = lockFor(newLock(), 0.5, ahead);
    expect(l.progress).toBeGreaterThan(0.5);
    const out = updateLock(l, ORIGIN, FORWARD, [{ id: 1, pos: at(30, 1000) }], DT);
    expect(out.progress).toBe(0);
    expect(out.locked).toBe(false);
  });

  test('targets beyond lock range are ignored', () => {
    const l = updateLock(newLock(), ORIGIN, FORWARD, [{ id: 1, pos: at(0, 2600) }], DT);
    expect(l.targetId).toBeNull();
  });

  test('picks the enemy closest to the nose and restarts on a switch', () => {
    const both = [
      { id: 10, pos: at(10, 900) },
      { id: 5, pos: at(5, 1200) },
    ];
    const l = lockFor(newLock(), 0.5, both);
    expect(l.targetId).toBe(5);
    const switched = updateLock(l, ORIGIN, FORWARD, [{ id: 10, pos: at(10, 900) }], DT);
    expect(switched.targetId).toBe(10);
    expect(switched.progress).toBeCloseTo(DT / 0.8);
  });
});

describe('missiles', () => {
  test('turns toward a target at most turnRate per second', () => {
    const m = missile(1, 2, new Vector3(0, 0, 0));
    const before = m.vel.clone();
    for (let i = 0; i < 30; i++) stepMissile(m, new Vector3(1000, 0, 0), DT);
    const turned = before.angleTo(m.vel);
    expect(turned).toBeGreaterThan(0.5);
    expect(turned).toBeLessThanOrEqual(2.2 * 0.5 + 1e-6);
    expect(m.vel.length()).toBeCloseTo(420);
    expect(m.ttl).toBeCloseTo(7.5);
  });

  test('flies straight without a target', () => {
    const m = missile(1, null, new Vector3(0, 0, 0));
    stepMissile(m, null, 0.5);
    expect(m.pos.z).toBeCloseTo(-210);
    expect(m.pos.x).toBeCloseTo(0);
  });
});

describe('flares and evasion', () => {
  test('three charges, then recharge one per 20 s up to the maximum', () => {
    const f: FlareState = { charges: 3, recharge: 0 };
    expect([tryFlare(f), tryFlare(f), tryFlare(f), tryFlare(f)]).toEqual([true, true, true, false]);
    for (let i = 0; i < 20 * 60; i++) stepFlare(f, DT);
    expect(f.charges).toBe(1);
    for (let i = 0; i < 60 * 60; i++) stepFlare(f, DT);
    expect(f.charges).toBe(3);
    expect(f.recharge).toBe(0);
  });

  test('decoys only the missiles chasing the victim', () => {
    const ms = [missile(1, 7), missile(2, 7), missile(3, 8)];
    expect(decoyMissiles(ms, 7)).toBe(2);
    expect(ms.map((m) => m.targetId)).toEqual([null, null, 8]);
  });

  test('a hard turn shakes off a close missile once per missile', () => {
    const ms = [missile(1, 7, new Vector3(0, 0, 200))];
    expect(hardTurnEvade(ms, 7, ORIGIN, 1.1, 1, () => 0.9)).toBe(0);
    expect(ms[0].targetId).toBe(7);
    expect(hardTurnEvade(ms, 7, ORIGIN, 1.1, 1, () => 0.1)).toBe(0);

    const fresh = [missile(2, 7, new Vector3(0, 0, 200)), missile(3, 7, new Vector3(0, 0, 900))];
    expect(hardTurnEvade(fresh, 7, ORIGIN, 1.1, 1, () => 0.1)).toBe(1);
    expect(fresh.map((m) => m.targetId)).toEqual([null, 7]);
  });

  test('no evasion without a hard turn', () => {
    const ms = [missile(1, 7, new Vector3(0, 0, 200))];
    expect(hardTurnEvade(ms, 7, ORIGIN, 0.5, 1, () => 0.1)).toBe(0);
    expect(hardTurnEvade(ms, 7, ORIGIN, 1.1, 0.5, () => 0.1)).toBe(0);
    expect(hardTurnEvade(ms, 7, ORIGIN, 1.1, 1, () => 0.1)).toBe(1);
  });
});

describe('missile warning', () => {
  test('none, locked and incoming', () => {
    expect(computeWarning(false, 0)).toBe('none');
    expect(computeWarning(true, 0)).toBe('locked');
    expect(computeWarning(true, 1)).toBe('incoming');
    expect(computeWarning(false, 2)).toBe('incoming');
  });
});
