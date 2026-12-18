import { Vector3 } from 'three';
import { describe, expect, test } from 'vitest';
import { resolveAssists, DEFAULT_SETTINGS } from '../../src/core/settings';
import { DIFFICULTIES, type Difficulty, type StageDef } from '../../src/core/types';
import { AIRCRAFT, STAGES } from '../../src/data';
import { steerToward } from '../../src/game/ai';
import { forwardOf } from '../../src/game/flight';
import { NEUTRAL_INPUT, type FlightInput } from '../../src/game/input';
import { World, type Entity } from '../../src/game/world';

/**
 * Balance run (plan Task 17 step 3): an autopilot holds the gun, steers at the nearest enemy
 * (bombers nearest the protected target first), fires missiles on lock and flares on a launch.
 * Set BALANCE_REPORT=1 (and pass --silent=false) to print the table for every stage and difficulty.
 */

function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface RunResult {
  stage: number;
  difficulty: Difficulty;
  god: boolean;
  status: string;
  time: number;
  protectedRatio: number | null;
  missilesLeft: number;
  missilesStart: number;
  retries: number;
  score: number;
}

function pickTarget(w: World): Entity | null {
  const enemies = w.entities.filter((e) => e.alive && e.team === 'enemy');
  if (!enemies.length) return null;
  const nearest = (pool: Entity[], from: Vector3) => pool.reduce((a, b) => (a.pos.distanceToSquared(from) <= b.pos.distanceToSquared(from) ? a : b));
  const prot = w.entities.find((e) => e.alive && (e.kind === 'facility' || e.kind === 'transport'));
  if (prot) {
    // Like a sensible player: bombers first, then whoever is closing on the protected target.
    const bombers = enemies.filter((e) => e.kind === 'bomber' || e.kind === 'heavyBomber');
    if (bombers.length) return nearest(bombers, prot.pos);
    const threat = nearest(enemies, prot.pos);
    if (threat.pos.distanceTo(prot.pos) < 1500) return threat;
  }
  return nearest(enemies, w.player.pos);
}

function play(stage: StageDef, difficulty: Difficulty, god: boolean, maxSeconds = 600): RunResult {
  const aircraft = AIRCRAFT[0];
  const w = new World({ stage, difficulty, aircraft, assists: resolveAssists(DEFAULT_SETTINGS, difficulty), rng: seeded(stage.no * 7 + 1), god });
  const prev = new Map<number, Vector3>();
  let missileCd = 0;
  let flareCd = 0;
  for (let i = 0; i < maxSeconds * 60; i++) {
    const target = pickTarget(w);
    const input: FlightInput = { ...NEUTRAL_INPUT, gun: true };
    const s = w.hud();
    if (target) {
      const last = prev.get(target.id);
      const vel = last ? target.pos.clone().sub(last).multiplyScalar(60) : new Vector3();
      prev.set(target.id, target.pos.clone());
      const dist = target.pos.distanceTo(w.player.pos);
      const aim = target.pos.clone().addScaledVector(vel, Math.min(1.5, dist / 900));
      const steer = steerToward({ id: w.player.id, pos: w.player.pos, forward: forwardOf(w.flight), speed: w.flight.speed }, aim);
      input.turn = steer.turn;
      input.pitch = w.player.pos.y < 200 ? Math.max(steer.pitch, 0.6) : steer.pitch;
      input.throttle = dist > 1500 ? 1 : 0;
    }
    missileCd -= 1 / 60;
    flareCd -= 1 / 60;
    if (s.lock.locked && missileCd <= 0) {
      input.missile = true;
      missileCd = 1;
    }
    if (s.warning === 'incoming' && s.flares > 0 && flareCd <= 0) {
      input.flare = true;
      flareCd = 2;
    }
    const ev = w.step(input);
    if (ev.some((e) => e.type === 'playerDown') || (w.status === 'lost' && !god)) w.restoreCheckpoint();
    if (w.status !== 'running') break;
  }
  const hs = w.hud();
  return {
    stage: stage.no,
    difficulty,
    god,
    status: w.status,
    time: Math.round(w.time),
    protectedRatio: hs.protected ? Math.round((hs.protected.hp / hs.protected.max) * 100) / 100 : null,
    missilesLeft: hs.missiles,
    missilesStart: aircraft.missiles,
    retries: w.retries,
    score: w.score,
  };
}

describe('balance (autopilot)', () => {
  const results: RunResult[] = [];

  for (const stage of STAGES) {
    test(`stage ${stage.no}: an easy-mode autopilot clears it within five minutes`, () => {
      const r = play(stage, 'easy', false);
      results.push(r);
      expect(r.status).toBe('won');
      expect(r.time).toBeLessThanOrEqual(300);
    });
  }

  // Tuning report: BALANCE_REPORT=1 npx vitest run tests/game/balance.test.ts --silent=false
  test('report for every stage and difficulty (BALANCE_REPORT)', () => {
    if (!import.meta.env.BALANCE_REPORT) return;
    const rows: RunResult[] = [];
    for (const stage of STAGES) for (const d of DIFFICULTIES) for (const god of [true, false]) rows.push(play(stage, d, god));
    const fmt = (r: RunResult) =>
      `stage ${r.stage} ${r.difficulty.padEnd(6)} ${r.god ? 'god ' : 'real'}  ${r.status.padEnd(7)} t=${String(r.time).padStart(3)}s  prot=${r.protectedRatio ?? '-'}  msl ${r.missilesStart - r.missilesLeft}/${r.missilesStart} used  retries=${r.retries}  score=${r.score}`;
    console.log(rows.map(fmt).join('\n'));
  });
});
