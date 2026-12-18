import { Vector3 } from 'three';
import { describe, expect, test } from 'vitest';
import { blipKindOf, radarBlips } from '../../src/ui/hud/radar';

const player = { pos: new Vector3(100, 500, 200), forward: new Vector3(0, 0, -1) };
const at = (dx: number, dz: number) => new Vector3(100 + dx, 300, 200 + dz);

describe('radarBlips', () => {
  test('nose-up: ahead is negative y, right is positive x', () => {
    const [ahead, right] = radarBlips(player, [
      { pos: at(0, -1500), kind: 'enemy' },
      { pos: at(1500, 0), kind: 'ally' },
    ], 3000);
    expect(ahead.x).toBeCloseTo(0);
    expect(ahead.y).toBeCloseTo(-0.5);
    expect(ahead.clamped).toBe(false);
    expect(right.x).toBeCloseTo(0.5);
    expect(right.y).toBeCloseTo(0);
    expect(right.kind).toBe('ally');
  });

  test('beyond range is pinned to the rim and marked clamped', () => {
    const [far] = radarBlips(player, [{ pos: at(0, -6000), kind: 'boss' }], 3000);
    expect(far.x).toBeCloseTo(0);
    expect(far.y).toBeCloseTo(-1);
    expect(far.clamped).toBe(true);
  });

  test('rotates with the heading', () => {
    const east = { pos: player.pos, forward: new Vector3(1, 0.3, 0) };
    const [b] = radarBlips(east, [{ pos: at(1500, 0), kind: 'enemy' }], 3000);
    expect(b.x).toBeCloseTo(0);
    expect(b.y).toBeCloseTo(-0.5);
  });
});

describe('blipKindOf', () => {
  test('both boss types (stage 1 leader, stage 2 heavy bomber) get the boss marker', () => {
    expect(blipKindOf({ team: 'enemy', kind: 'leader' })).toBe('boss');
    expect(blipKindOf({ team: 'enemy', kind: 'heavyBomber' })).toBe('boss');
    expect(blipKindOf({ team: 'enemy', kind: 'bomber' })).toBe('enemy');
    expect(blipKindOf({ team: 'enemy', kind: 'fighter' })).toBe('enemy');
    expect(blipKindOf({ team: 'ally', kind: 'wingman' })).toBe('ally');
    expect(blipKindOf({ team: 'ally', kind: 'transport' })).toBe('protected');
    expect(blipKindOf({ team: 'ally', kind: 'facility' })).toBe('protected');
  });
});
