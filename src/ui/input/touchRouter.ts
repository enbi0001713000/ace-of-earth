import { stickVector } from './stick';

export type Control = 'leftStick' | 'lookStick' | 'gun' | 'missile' | 'flare' | 'accel' | 'decel' | 'view' | 'pause';

interface Finger {
  control: Control;
  origin: { x: number; y: number };
  cur: { x: number; y: number };
}

const STICK_RADIUS = 0.12;

/**
 * Assigns each finger a control when it lands and keeps it until it lifts or is cancelled,
 * so several fingers can steer, look and fire at once (Review Focus 2).
 */
export class TouchRouter {
  private readonly fingers = new Map<number, Finger>();
  private readonly pressedQueue = new Set<Control>();

  constructor(
    private readonly hitTest: (x: number, y: number) => Control | null,
    private readonly width: () => number,
    private readonly height: () => number = () => (typeof innerHeight === 'number' ? innerHeight : width() / 2),
  ) {}

  down(id: number, x: number, y: number): void {
    const control = this.hitTest(x, y) ?? (x < this.width() / 2 ? 'leftStick' : 'lookStick');
    // A second finger on a stick that is already held takes over nothing.
    if ((control === 'leftStick' || control === 'lookStick') && [...this.fingers.values()].some((f) => f.control === control)) return;
    this.fingers.set(id, { control, origin: { x, y }, cur: { x, y } });
    if (control !== 'leftStick' && control !== 'lookStick') this.pressedQueue.add(control);
  }

  move(id: number, x: number, y: number): void {
    const f = this.fingers.get(id);
    if (f) f.cur = { x, y };
  }

  up(id: number): void {
    this.fingers.delete(id);
  }

  cancel(id: number): void {
    this.fingers.delete(id);
  }

  /** The finger's stick origin and current position, for drawing. */
  stickFinger(control: 'leftStick' | 'lookStick'): Finger | null {
    for (const f of this.fingers.values()) if (f.control === control) return f;
    return null;
  }

  get radius(): number {
    return this.height() * STICK_RADIUS;
  }

  state(): { left: { x: number; y: number } | null; look: { x: number; y: number } | null; held: Set<Control>; pressed: Set<Control> } {
    let left: { x: number; y: number } | null = null;
    let look: { x: number; y: number } | null = null;
    const held = new Set<Control>();
    const r = this.radius;
    for (const f of this.fingers.values()) {
      if (f.control === 'leftStick') left = stickVector(f.origin, f.cur, r);
      else if (f.control === 'lookStick') look = stickVector(f.origin, f.cur, r);
      else held.add(f.control);
    }
    const pressed = new Set(this.pressedQueue);
    this.pressedQueue.clear();
    return { left, look, held, pressed };
  }

  clear(): void {
    this.fingers.clear();
    this.pressedQueue.clear();
  }
}
