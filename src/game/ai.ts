import { Vector3 } from 'three';
import type { EffectiveEnemy } from '../core/difficulty';

export interface AiBody {
  id: number;
  pos: Vector3;
  forward: Vector3;
  speed: number;
}

export interface AiCommand {
  pitch: number;
  turn: number;
  throttle: -1 | 0 | 1;
  fireGun: boolean;
  fireMissile: boolean;
}

export interface FighterMemory {
  mode: 'pursue' | 'breakOff' | 'evade';
  modeTime: number;
  missileCooldown: number;
  gunCooldown: number;
  /** An incoming missile has already had its evasion roll. */
  incomingSeen: boolean;
}

const UP = new Vector3(0, 1, 0);
const STEER_GAIN = 2;
const GUN_RANGE = 600;
const GUN_CONE = (8 * Math.PI) / 180;
const MISSILE_RANGE = 2000;
const MISSILE_CONE = (15 * Math.PI) / 180;
const BREAK_OFF_DISTANCE = 250;
const PURSUE_MAX = 6;
const BREAK_OFF_TIME = 3;
const LEADER_BREAK_OFF_TIME = 1.5;
const LEADER_INTERVAL_MUL = 0.7;
const EVADE_TIME = 2;
const EVADE_CHANCE = 0.5;
const LEAD_SECONDS = 1;
const BOMB_ALTITUDE = 400;
const WINGMAN_RADIUS = 2000;
const WINGMAN_SLOT = 80;

const clamp1 = (v: number) => Math.max(-1, Math.min(1, v));

export function createFighterMemory(fx: EffectiveEnemy, rng: () => number): FighterMemory {
  return {
    mode: 'pursue',
    modeTime: 0,
    missileCooldown: fx.missileInterval * (0.5 + 0.5 * rng()),
    gunCooldown: 0,
    incomingSeen: false,
  };
}

export function steerToward(body: AiBody, point: Vector3): { pitch: number; turn: number } {
  const dir = point.clone().sub(body.pos);
  if (dir.lengthSq() === 0) return { pitch: 0, turn: 0 };
  dir.normalize();
  const fwd = body.forward.clone().normalize();
  const right = new Vector3().crossVectors(fwd, UP);
  if (right.lengthSq() < 1e-9) right.set(1, 0, 0);
  right.normalize();
  const up = new Vector3().crossVectors(right, fwd);
  const yawErr = Math.atan2(dir.dot(right), dir.dot(fwd));
  const pitchErr = Math.asin(Math.max(-1, Math.min(1, dir.dot(up))));
  return { turn: clamp1(yawErr * STEER_GAIN), pitch: clamp1(pitchErr * STEER_GAIN) };
}

function leadPoint(target: AiBody): Vector3 {
  return target.pos.clone().addScaledVector(target.forward, target.speed * LEAD_SECONDS);
}

function offNose(self: AiBody, point: Vector3): number {
  const to = point.clone().sub(self.pos);
  return to.lengthSq() === 0 ? 0 : self.forward.angleTo(to);
}

function command(steer: { pitch: number; turn: number }, throttle: -1 | 0 | 1 = 0): AiCommand {
  return { pitch: steer.pitch, turn: steer.turn, throttle, fireGun: false, fireMissile: false };
}

export function fighterAi(
  self: AiBody,
  mem: FighterMemory,
  target: AiBody,
  incomingMissile: boolean,
  fx: EffectiveEnemy,
  aggressive: boolean,
  rng: () => number,
  dt: number,
): AiCommand {
  mem.gunCooldown = Math.max(0, mem.gunCooldown - dt);
  mem.missileCooldown = Math.max(0, mem.missileCooldown - dt);
  mem.modeTime += dt;

  if (!incomingMissile) mem.incomingSeen = false;
  else if (!mem.incomingSeen) {
    mem.incomingSeen = true;
    if (mem.mode !== 'evade' && rng() < EVADE_CHANCE) {
      mem.mode = 'evade';
      mem.modeTime = 0;
    }
  }

  if (mem.mode === 'evade') {
    if (mem.modeTime < EVADE_TIME) return command({ pitch: 0.3, turn: self.id % 2 === 0 ? 1 : -1 }, 1);
    mem.mode = 'pursue';
    mem.modeTime = 0;
  }

  const away = () => steerToward(self, self.pos.clone().multiplyScalar(2).sub(target.pos));
  if (mem.mode === 'breakOff') {
    if (mem.modeTime < (aggressive ? LEADER_BREAK_OFF_TIME : BREAK_OFF_TIME)) return command(away(), 1);
    mem.mode = 'pursue';
    mem.modeTime = 0;
  }

  const dist = self.pos.distanceTo(target.pos);
  if (dist < BREAK_OFF_DISTANCE || mem.modeTime >= PURSUE_MAX) {
    mem.mode = 'breakOff';
    mem.modeTime = 0;
    return command(away(), 1);
  }

  const cmd = command(steerToward(self, leadPoint(target)));
  const angle = offNose(self, target.pos);
  const intervalMul = aggressive ? LEADER_INTERVAL_MUL : 1;
  if (dist <= GUN_RANGE && angle <= GUN_CONE && mem.gunCooldown <= 0) {
    cmd.fireGun = true;
    mem.gunCooldown += fx.fireInterval * intervalMul;
  }
  if (fx.missileDamage > 0 && mem.missileCooldown <= 0 && dist <= MISSILE_RANGE && angle <= MISSILE_CONE) {
    cmd.fireMissile = true;
    mem.missileCooldown = fx.missileInterval * intervalMul;
  }
  return cmd;
}

export function bomberAi(self: AiBody, facility: Vector3 | null, transport: AiBody | null): AiCommand {
  const goal = facility ?? transport?.pos ?? null;
  if (!goal) return command({ pitch: 0, turn: 0 });
  return command(steerToward(self, new Vector3(goal.x, BOMB_ALTITUDE, goal.z)));
}

export function wingmanAi(self: AiBody, enemies: AiBody[], player: AiBody): AiCommand & { targetId: number | null } {
  let best: AiBody | null = null;
  let bestDist = Infinity;
  for (const e of enemies) {
    if (e.pos.distanceTo(player.pos) > WINGMAN_RADIUS) continue;
    const d = e.pos.distanceTo(self.pos);
    if (d < bestDist) {
      bestDist = d;
      best = e;
    }
  }
  if (best) {
    const cmd = command(steerToward(self, leadPoint(best)));
    cmd.fireGun = bestDist <= GUN_RANGE && offNose(self, best.pos) <= GUN_CONE;
    return { ...cmd, targetId: best.id };
  }
  const fwd = player.forward.clone().normalize();
  const right = new Vector3().crossVectors(fwd, UP).normalize();
  const slot = player.pos.clone().addScaledVector(right.sub(fwd).normalize(), WINGMAN_SLOT);
  const toSlot = slot.clone().sub(self.pos);
  const behind = toSlot.dot(fwd) > 0;
  const throttle: -1 | 0 | 1 = toSlot.length() > 200 ? (behind ? 1 : -1) : 0;
  return { ...command(steerToward(self, slot), throttle), targetId: null };
}
