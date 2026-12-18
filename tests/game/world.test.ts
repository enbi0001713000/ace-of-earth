import { Vector3 } from 'three';
import { describe, expect, test } from 'vitest';
import { World, type WorldEvent } from '../../src/game/world';
import { NEUTRAL_INPUT, type FlightInput } from '../../src/game/input';
import { forwardOf } from '../../src/game/flight';
import { AIRCRAFT, STAGES } from '../../src/data';
import type { Assists } from '../../src/core/settings';
import type { Difficulty } from '../../src/core/types';

const NONE: Assists = { aim: false, autoLevel: false, collision: false };

function seeded(seed = 1): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeWorld(stageNo: number, difficulty: Difficulty = 'normal') {
  return new World({ stage: STAGES[stageNo - 1], difficulty, aircraft: AIRCRAFT[0], assists: NONE, rng: seeded() });
}

function run(w: World, seconds: number, input: Partial<FlightInput> = {}, each?: (w: World) => void): WorldEvent[] {
  const events: WorldEvent[] = [];
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    each?.(w);
    events.push(...w.step({ ...NEUTRAL_INPUT, ...input }));
  }
  return events;
}

const enemies = (w: World) => w.entities.filter((e) => e.team === 'enemy' && e.alive);
const killAll = (w: World) => enemies(w).forEach((e) => w.applyDamage(e, 1e6, 'player'));

describe('World', () => {
  test('the player starts 3000 south of the origin at 600, heading north, with the wingmen behind', () => {
    const w = makeWorld(2);
    expect(w.player.pos.toArray()).toEqual([0, 600, 3000]);
    expect(forwardOf(w.flight).z).toBeCloseTo(-1);
    const wingmen = w.entities.filter((e) => e.kind === 'wingman');
    expect(wingmen.map((e) => e.characterId)).toEqual(['mio', 'shota']);
    for (const m of wingmen) expect(m.pos.z).toBeGreaterThan(3000);
    expect(Math.sign(wingmen[0].pos.x)).not.toBe(Math.sign(wingmen[1].pos.x));
  });

  test('the first step starts wave 0 of stage 1 with four enemies', () => {
    const w = makeWorld(1);
    const ev = w.step(NEUTRAL_INPUT);
    expect(ev).toContainEqual({ type: 'waveStart', index: 0, boss: false });
    expect(ev.some((e) => e.type === 'checkpoint')).toBe(false);
    expect(enemies(w)).toHaveLength(4);
    expect(w.hud().enemiesLeft).toBe(4);
    expect(w.hud().wave).toBe(1);
  });

  test('holding the gun on a fighter 400 ahead kills it within 3 s for 100 points', () => {
    const w = makeWorld(1);
    w.step(NEUTRAL_INPUT);
    // Head-on: the fighter is placed 400 ahead, facing the player.
    const target = w.spawnEnemy('fighter', w.player.pos.clone().addScaledVector(forwardOf(w.flight), 400), 'player', Math.PI);
    const ev = run(w, 3, { gun: true });
    const kill = ev.find((e) => e.type === 'kill' && e.id === target.id);
    expect(kill).toMatchObject({ type: 'kill', kind: 'fighter', by: 'player', points: 100 });
    expect(w.score).toBe(100);
    expect(ev.some((e) => e.type === 'gun' && e.owner === 'player')).toBe(true);
  });

  test('aim assist steers bullets onto a target slightly off the nose', () => {
    const offset = (w: World) => w.player.pos.clone().add(new Vector3(30, 0, -700));
    const withAssist = new World({ stage: STAGES[0], difficulty: 'normal', aircraft: AIRCRAFT[0], assists: { ...NONE, aim: true }, rng: seeded() });
    withAssist.step(NEUTRAL_INPUT);
    withAssist.spawnEnemy('fighter', offset(withAssist));
    withAssist.step({ ...NEUTRAL_INPUT, gun: true });
    const b = withAssist.bullets.find((x) => x.owner === 'player')!;
    expect(b.vel.x).toBeGreaterThan(0);
  });

  test('a wingman kill scores nothing for the player', () => {
    const w = makeWorld(1);
    w.step(NEUTRAL_INPUT);
    const e = w.spawnEnemy('fighter', new Vector3(500, 800, 0));
    const ev = w.applyDamage(e, 1e6, 'wingman');
    expect(ev).toContainEqual(expect.objectContaining({ type: 'kill', id: e.id, by: 'wingman', points: 100 }));
    expect(w.score).toBe(0);
  });

  test('a bomber passing over the facility hits it for 60 × 1.04 on normal', () => {
    const w = makeWorld(2, 'normal');
    w.step(NEUTRAL_INPUT);
    w.spawnEnemy('bomber', new Vector3(0, 400, 700), 'protected');
    const ev = run(w, 8);
    const hits = ev.filter((e) => e.type === 'protectedHit');
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ damage: expect.closeTo(62.4, 5) });
    expect(w.hud().protected!.hp).toBeCloseTo(800 - 62.4, 5);
  });

  test('player down stops the world until the checkpoint is restored', () => {
    const w = makeWorld(1);
    run(w, 2);
    w.player.hp = 0;
    const ev = w.step(NEUTRAL_INPUT);
    expect(ev.some((e) => e.type === 'playerDown')).toBe(true);
    const t = w.time;
    expect(w.step(NEUTRAL_INPUT)).toEqual([]);
    expect(w.time).toBe(t);

    w.restoreCheckpoint();
    expect(w.player.hp).toBe(w.player.maxHp);
    expect(w.player.hp).toBe(100);
    expect(w.retries).toBe(1);
    expect(w.time).toBeGreaterThanOrEqual(t);
    expect(enemies(w)).toHaveLength(4);
    const spawn = new Vector3(0, 800, -2200);
    expect(Math.hypot(w.player.pos.x - spawn.x, w.player.pos.z - spawn.z)).toBeCloseTo(2500, 0);
    expect(w.step(NEUTRAL_INPUT).length).toBeGreaterThan(0);
  });

  test('assists changed mid-sortie (pause-menu settings) apply at once', () => {
    const w = makeWorld(1);
    w.flight.bank = 0.6;
    run(w, 1);
    expect(w.flight.bank).toBeCloseTo(0.6); // auto-level is off
    w.setAssists({ ...NONE, autoLevel: true });
    run(w, 1);
    expect(Math.abs(w.flight.bank)).toBeLessThan(0.3);
  });

  test('a checkpoint is recorded when wave 2 begins and restores its missiles', () => {
    const w = makeWorld(1);
    // Shoot down wave 1 (its delayed pair included) as it arrives, until wave 2 begins.
    const ev: WorldEvent[] = [];
    for (let i = 0; i < 60 * 30 && !ev.some((e) => e.type === 'waveStart' && e.index === 1); i++) {
      killAll(w);
      ev.push(...w.step(NEUTRAL_INPUT));
    }
    expect(ev).toContainEqual({ type: 'waveStart', index: 1, boss: false });
    expect(ev.some((e) => e.type === 'checkpoint')).toBe(true);
    const missilesAtCheckpoint = w.hud().missiles;
    w.step({ ...NEUTRAL_INPUT, missile: true });
    expect(w.hud().missiles).toBe(missilesAtCheckpoint - 1);
    w.restoreCheckpoint();
    expect(w.hud().missiles).toBe(missilesAtCheckpoint);
    expect(w.hud().wave).toBe(2);
    expect(w.score).toBe(600); // wave 1's six fighters
  });

  test('clearing every wave of stage 1 wins the intercept', () => {
    const w = makeWorld(1);
    const ev = run(w, 60, {}, killAll);
    expect(ev).toContainEqual({ type: 'missionEnd', status: 'won' });
    expect(ev.filter((e) => e.type === 'waveStart' && e.boss)).toHaveLength(1);
    expect(w.status).toBe('won');
    expect(w.step(NEUTRAL_INPUT)).toEqual([]);
  });

  test('losing the facility ends the mission but can be retried from the checkpoint', () => {
    const w = makeWorld(2);
    w.step(NEUTRAL_INPUT);
    const facility = w.entities.find((e) => e.kind === 'facility')!;
    const ev = [...w.applyDamage(facility, 1e6, 'enemy'), ...w.step(NEUTRAL_INPUT)];
    expect(ev).toContainEqual({ type: 'missionEnd', status: 'lost' });
    expect(w.status).toBe('lost');
    w.restoreCheckpoint();
    expect(w.status).toBe('running');
    expect(w.hud().protected).toEqual({ hp: 800, max: 800 });
  });

  test('the transport advances along the escort path at escortSpeed', () => {
    const stage = STAGES[2];
    const path = stage.escortPath!.map((p) => new Vector3(...p));
    let length = 0;
    for (let i = 1; i < path.length; i++) length += path[i].distanceTo(path[i - 1]);
    const w = makeWorld(3);
    run(w, 10);
    const progress = w.hud().escortProgress!;
    expect(progress).toBeGreaterThan(0);
    expect(progress).toBeCloseTo((stage.escortSpeed! * 10) / length, 3);
  });

  test('hitting the ground costs groundBounceDamage', () => {
    const w = makeWorld(1);
    w.step(NEUTRAL_INPUT);
    w.flight.position.y = 3;
    w.flight.orientation.setFromAxisAngle(new Vector3(1, 0, 0), -0.5);
    const ev = run(w, 0.2);
    expect(ev.some((e) => e.type === 'groundHit')).toBe(true);
    expect(w.player.hp).toBe(90);
  });

  test('a flare decoys a missile chasing the player', () => {
    const w = makeWorld(1);
    w.step(NEUTRAL_INPUT);
    const shooter = w.spawnEnemy('fighter', w.player.pos.clone().add(new Vector3(0, 0, 1500)));
    w.launchMissile(shooter, w.player.id);
    expect(w.hud().incomingDir).not.toBeNull();
    expect(w.hud().warning).toBe('incoming');
    const ev = w.step({ ...NEUTRAL_INPUT, flare: true });
    expect(ev).toContainEqual({ type: 'flare' });
    expect(w.missiles.every((m) => m.targetId !== w.player.id)).toBe(true);
    expect(w.hud().flares).toBe(2);
  });

  test('terrain is flat sea level for the phase 1 themes', () => {
    expect(makeWorld(1).terrainHeight(123, -456)).toBe(0);
  });

  test('forceWin (debug) ends the mission as won on the next step', () => {
    const w = makeWorld(1);
    w.step(NEUTRAL_INPUT);
    w.forceWin();
    const ev = w.step(NEUTRAL_INPUT);
    expect(ev).toContainEqual({ type: 'missionEnd', status: 'won' });
    expect(w.status).toBe('won');
  });

  test('god mode (debug) keeps the player at full HP under fire', () => {
    const w = new World({ stage: STAGES[0], difficulty: 'hard', aircraft: AIRCRAFT[0], assists: NONE, rng: seeded(), god: true });
    w.step(NEUTRAL_INPUT);
    w.applyDamage(w.player, 500, 'enemy');
    run(w, 1);
    expect(w.player.hp).toBe(w.player.maxHp);
    expect(w.status).toBe('running');
  });
});
