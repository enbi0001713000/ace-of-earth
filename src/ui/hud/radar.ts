import { Vector3 } from 'three';

export type BlipKind = 'enemy' | 'boss' | 'ally' | 'protected' | 'missile';

export interface Blip {
  x: number;
  y: number;
  kind: BlipKind;
  clamped: boolean;
}

const UP = new Vector3(0, 1, 0);

/** Heading-up radar: the player is at the centre, the nose points to −y, ±1 is `range` metres. */
export function radarBlips(player: { pos: Vector3; forward: Vector3 }, objs: { pos: Vector3; kind: BlipKind }[], range: number): Blip[] {
  const fwd = new Vector3(player.forward.x, 0, player.forward.z);
  if (fwd.lengthSq() < 1e-9) fwd.set(0, 0, -1);
  fwd.normalize();
  const right = new Vector3().crossVectors(fwd, UP);
  const rel = new Vector3();
  return objs.map((o) => {
    rel.subVectors(o.pos, player.pos);
    let x = rel.dot(right) / range;
    let y = -rel.dot(fwd) / range;
    const len = Math.hypot(x, y);
    const clamped = len > 1;
    if (clamped) {
      x /= len;
      y /= len;
    }
    return { x: x + 0, y: y + 0, kind: o.kind, clamped };
  });
}

/** Radar/arrow marker for an entity: both boss types get the larger boss marker (stage 1 leader, stage 2 heavy bomber). */
export function blipKindOf(e: { team: 'ally' | 'enemy'; kind: string }): BlipKind {
  if (e.team === 'enemy') return e.kind === 'leader' || e.kind === 'heavyBomber' ? 'boss' : 'enemy';
  return e.kind === 'wingman' ? 'ally' : 'protected';
}
