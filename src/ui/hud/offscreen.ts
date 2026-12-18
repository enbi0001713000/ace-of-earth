export interface Arrow {
  onScreen: boolean;
  /** NDC position: on screen, the point itself; off screen, the edge point inside `margin`. */
  x: number;
  y: number;
  /** Radians, counter-clockwise from +x with y up (NDC). */
  angle: number;
}

/** Where to put an off-screen indicator for a projected point. Points behind the camera (z > 1) are mirrored. */
export function offscreenArrow(ndc: { x: number; y: number; z: number }, margin: number): Arrow {
  const behind = ndc.z > 1;
  if (!behind && Math.abs(ndc.x) <= 1 && Math.abs(ndc.y) <= 1) return { onScreen: true, x: ndc.x, y: ndc.y, angle: 0 };
  let x = behind ? -ndc.x : ndc.x;
  let y = behind ? -ndc.y : ndc.y;
  if (Math.hypot(x, y) < 1e-6) {
    x = 0;
    y = -1;
  }
  const edge = 1 - margin;
  const scale = edge / Math.max(Math.abs(x), Math.abs(y));
  return { onScreen: false, x: x * scale + 0, y: y * scale + 0, angle: Math.atan2(y, x) };
}
