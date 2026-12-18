import { Vector3 } from 'three';
import { TUNING } from '../data';

export type Owner = 'player' | 'wingman' | 'enemy';

export interface Bullet {
  pos: Vector3;
  vel: Vector3;
  owner: Owner;
  damage: number;
  ttl: number;
}

export interface LockState {
  targetId: number | null;
  progress: number;
  locked: boolean;
}

export interface Missile {
  id: number;
  pos: Vector3;
  vel: Vector3;
  targetId: number | null;
  owner: Owner;
  damage: number;
  ttl: number;
  speed: number;
  turnRate: number;
}

export interface FlareState {
  charges: number;
  recharge: number;
}

export type Warning = 'none' | 'locked' | 'incoming';

const { gun: GUN, lock: LOCK, flare: FLARE } = TUNING;
const HARD_TURN_BANK = 1.0;
const HARD_TURN_INPUT = 0.8;
const HARD_TURN_RANGE = 300;
const EPS = 1e-9;

const tmp = new Vector3();

export function fireBullet(pos: Vector3, dir: Vector3, owner: Owner, damage: number): Bullet {
  return {
    pos: pos.clone(),
    vel: dir.clone().normalize().multiplyScalar(GUN.bulletSpeed),
    owner,
    damage,
    ttl: GUN.range / GUN.bulletSpeed,
  };
}

/** Angle between `forward` and the direction from `from` to `to`. */
function angleOff(from: Vector3, forward: Vector3, to: Vector3): number {
  tmp.subVectors(to, from);
  return tmp.lengthSq() === 0 ? 0 : forward.angleTo(tmp);
}

export function aimAssistDir(forward: Vector3, shooter: Vector3, targets: Vector3[]): Vector3 {
  let best: Vector3 | null = null;
  let bestAngle = GUN.aimAssistRad;
  for (const t of targets) {
    const a = angleOff(shooter, forward, t);
    if (a <= bestAngle) {
      bestAngle = a;
      best = t;
    }
  }
  return best ? best.clone().sub(shooter).normalize() : forward.clone().normalize();
}

export function updateLock(
  lock: LockState,
  pos: Vector3,
  forward: Vector3,
  targets: { id: number; pos: Vector3 }[],
  dt: number,
): LockState {
  let bestId: number | null = null;
  let bestAngle = LOCK.coneRad;
  for (const t of targets) {
    if (t.pos.distanceTo(pos) > LOCK.range) continue;
    const a = angleOff(pos, forward, t.pos);
    if (a <= bestAngle) {
      bestAngle = a;
      bestId = t.id;
    }
  }
  if (bestId === null) return { targetId: null, progress: 0, locked: false };
  const base = bestId === lock.targetId ? lock.progress : 0;
  const progress = Math.min(1, base + dt / LOCK.time);
  return { targetId: bestId, progress, locked: progress >= 1 - EPS };
}

export function stepMissile(m: Missile, targetPos: Vector3 | null, dt: number): void {
  if (targetPos) {
    const want = tmp.subVectors(targetPos, m.pos);
    const angle = m.vel.angleTo(want);
    if (want.lengthSq() > 0 && angle > 0) {
      const t = Math.min(1, (m.turnRate * dt) / angle);
      const dir = m.vel.clone().normalize();
      want.normalize();
      // Rotate dir toward want by t of the way (slerp on the unit sphere).
      const axis = new Vector3().crossVectors(dir, want);
      if (axis.lengthSq() < EPS) axis.set(0, 1, 0).cross(dir).normalize();
      else axis.normalize();
      dir.applyAxisAngle(axis, angle * t);
      m.vel.copy(dir);
    }
  }
  m.vel.setLength(m.speed);
  m.pos.addScaledVector(m.vel, dt);
  m.ttl -= dt;
}

export function tryFlare(f: FlareState): boolean {
  if (f.charges <= 0) return false;
  f.charges -= 1;
  return true;
}

export function stepFlare(f: FlareState, dt: number): void {
  if (f.charges >= FLARE.maxCharges) {
    f.charges = FLARE.maxCharges;
    f.recharge = 0;
    return;
  }
  f.recharge += dt;
  while (f.recharge >= FLARE.rechargeSec - EPS && f.charges < FLARE.maxCharges) {
    f.recharge = Math.max(0, f.recharge - FLARE.rechargeSec);
    f.charges += 1;
  }
  if (f.charges >= FLARE.maxCharges) f.recharge = 0;
}

export function decoyMissiles(ms: Missile[], victimId: number): number {
  let n = 0;
  for (const m of ms) {
    if (m.targetId === victimId) {
      m.targetId = null;
      n++;
    }
  }
  return n;
}

/** Missiles that have already had their one hard-turn roll. */
const evadeRolled = new WeakSet<Missile>();

export function hardTurnEvade(
  ms: Missile[],
  victimId: number,
  victimPos: Vector3,
  bank: number,
  turnInput: number,
  rng: () => number,
): number {
  if (Math.abs(bank) <= HARD_TURN_BANK || Math.abs(turnInput) <= HARD_TURN_INPUT) return 0;
  let n = 0;
  for (const m of ms) {
    if (m.targetId !== victimId || evadeRolled.has(m)) continue;
    if (m.pos.distanceTo(victimPos) > HARD_TURN_RANGE) continue;
    evadeRolled.add(m);
    if (rng() < FLARE.hardTurnEvadeChance) {
      m.targetId = null;
      n++;
    }
  }
  return n;
}

export function computeWarning(enemyLocking: boolean, incoming: number): Warning {
  if (incoming > 0) return 'incoming';
  return enemyLocking ? 'locked' : 'none';
}
