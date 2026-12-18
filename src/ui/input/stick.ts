export const DEAD_ZONE = 0.12;

/** Floating-stick vector in the unit circle; y is positive upward (screen y is flipped). */
export function stickVector(origin: { x: number; y: number }, cur: { x: number; y: number }, radius: number): { x: number; y: number } {
  let x = (cur.x - origin.x) / radius;
  let y = -(cur.y - origin.y) / radius;
  const len = Math.hypot(x, y);
  if (len < DEAD_ZONE) return { x: 0, y: 0 };
  if (len > 1) {
    x /= len;
    y /= len;
  }
  return { x: x + 0, y: y + 0 };
}
