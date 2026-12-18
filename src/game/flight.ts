import { Euler, Quaternion, Vector3 } from 'three';
import type { AircraftDef } from '../core/types';
import type { Assists } from '../core/settings';
import { TUNING } from '../data';
import type { FlightInput } from './input';

export interface FlightState {
  position: Vector3;
  /** Yaw, pitch and roll (YXZ). The nose points along local -z. */
  orientation: Quaternion;
  speed: number;
  /** Radians, positive is right wing down. */
  bank: number;
  outOfBoundsTime: number;
  autoReturn: boolean;
  /** Collision assist is pulling up and holds until the descent has stopped. */
  collisionPullUp: boolean;
}

export interface FlightStepResult {
  groundHit: boolean;
  boundaryWarning: boolean;
}

const F = TUNING.flight;
const MAX_PITCH = 1.4;
const GROUND_CLEARANCE = 5;
const MIN_BOUNCE_PITCH = 0.15;
const PREDICT_SECONDS = 1.5;

const euler = new Euler(0, 0, 0, 'YXZ');
const NOSE = new Vector3(0, 0, -1);

export function createFlightState(position: Vector3, headingRad: number, ac: AircraftDef): FlightState {
  return {
    position: position.clone(),
    orientation: new Quaternion().setFromEuler(new Euler(0, headingRad, 0, 'YXZ')),
    speed: F.cruise * ac.speedMul,
    bank: 0,
    outOfBoundsTime: 0,
    autoReturn: false,
    collisionPullUp: false,
  };
}

export function forwardOf(s: FlightState): Vector3 {
  return NOSE.clone().applyQuaternion(s.orientation);
}

function approach(value: number, target: number, maxStep: number): number {
  if (value < target) return Math.min(target, value + maxStep);
  return Math.max(target, value - maxStep);
}

function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

export function stepFlight(
  s: FlightState,
  input: FlightInput,
  ac: AircraftDef,
  assists: Assists,
  terrainHeight: (x: number, z: number) => number,
  dt: number,
): FlightStepResult {
  // Speed
  const target = input.throttle > 0 ? F.max : input.throttle < 0 ? F.min : F.cruise;
  s.speed = clamp(approach(s.speed, target * ac.speedMul, F.accel * dt), F.min * ac.speedMul, F.max * ac.speedMul);

  euler.setFromQuaternion(s.orientation, 'YXZ');
  let pitch = euler.x;
  let yaw = euler.y;

  // Area boundary
  const horizontal = Math.hypot(s.position.x, s.position.z);
  const boundaryWarning = horizontal > F.areaRadius;
  if (boundaryWarning) {
    s.outOfBoundsTime += dt;
    if (s.outOfBoundsTime > F.autoReturnAfter) s.autoReturn = true;
  } else {
    s.outOfBoundsTime = 0;
    s.autoReturn = false;
  }

  let turn = input.turn;
  if (s.autoReturn) {
    // Heading that points the nose at the origin; yaw grows to the left.
    const homeYaw = Math.atan2(s.position.x, s.position.z);
    turn = clamp(-wrapAngle(homeYaw - yaw) * 2, -1, 1);
  }

  // Bank
  if (turn !== 0) s.bank = approach(s.bank, turn * F.maxBank, F.bankRate * dt);
  else if (assists.autoLevel) s.bank = approach(s.bank, 0, F.autoLevelRate * dt);

  // Collision assist: pull up when the altitude 1.5 s from now is too low,
  // and keep pulling until the aircraft has stopped descending.
  let pitchInput = input.pitch;
  const vy = Math.sin(pitch) * s.speed;
  if (!assists.collision || vy >= 0) s.collisionPullUp = false;
  if (assists.collision) {
    const ground = terrainHeight(s.position.x, s.position.z);
    if (s.position.y - ground + vy * PREDICT_SECONDS < F.collisionAssistAltitude) s.collisionPullUp = true;
    if (s.collisionPullUp) pitchInput = 1;
  }

  yaw -= F.turnRate * ac.turnMul * Math.sin(s.bank) * dt;
  pitch = clamp(pitch + pitchInput * F.pitchRate * ac.turnMul * dt, -MAX_PITCH, MAX_PITCH);

  // Move
  const cosP = Math.cos(pitch);
  s.position.x += -Math.sin(yaw) * cosP * s.speed * dt;
  s.position.y += Math.sin(pitch) * s.speed * dt;
  s.position.z += -Math.cos(yaw) * cosP * s.speed * dt;

  let groundHit = false;
  const groundHere = terrainHeight(s.position.x, s.position.z);
  if (s.position.y < groundHere) {
    groundHit = true;
    s.position.y = groundHere + GROUND_CLEARANCE;
    pitch = Math.max(Math.abs(pitch), MIN_BOUNCE_PITCH);
  }
  if (s.position.y > F.ceiling) {
    s.position.y = F.ceiling;
    pitch = Math.min(pitch, 0);
  }

  s.orientation.setFromEuler(euler.set(pitch, yaw, -s.bank, 'YXZ'));
  return { groundHit, boundaryWarning };
}
