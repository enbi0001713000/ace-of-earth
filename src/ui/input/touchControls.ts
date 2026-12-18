import type { Control } from './touchRouter';

const BUTTONS: { control: Control; label: string; aria: string }[] = [
  { control: 'gun', label: '機銃', aria: '機関砲' },
  { control: 'missile', label: 'MSL', aria: 'ミサイル' },
  { control: 'flare', label: 'FLR', aria: 'フレア' },
  { control: 'accel', label: '加速', aria: '加速' },
  { control: 'decel', label: '減速', aria: '減速' },
  { control: 'view', label: '視点', aria: '視点の切り替え' },
  { control: 'pause', label: 'Ⅱ', aria: 'ポーズ' },
];

/** The on-screen buttons and the floating stick visuals. Each element carries data-control. */
export class TouchControls {
  readonly layer: HTMLElement;
  private readonly buttons = new Map<Control, HTMLElement>();
  private readonly sticks: Record<'leftStick' | 'lookStick', { base: HTMLElement; knob: HTMLElement }>;

  constructor(root: HTMLElement) {
    this.layer = document.createElement('div');
    this.layer.className = 'touch-layer';
    for (const b of BUTTONS) {
      const el = document.createElement('div');
      el.className = `touch-btn touch-${b.control}`;
      el.dataset.control = b.control;
      el.setAttribute('role', 'button');
      el.setAttribute('aria-label', b.aria);
      el.textContent = b.label;
      this.layer.appendChild(el);
      this.buttons.set(b.control, el);
    }
    const stick = (name: 'leftStick' | 'lookStick') => {
      const base = document.createElement('div');
      base.className = `stick-base stick-${name}`;
      const knob = document.createElement('div');
      knob.className = 'stick-knob';
      base.appendChild(knob);
      this.layer.appendChild(base);
      return { base, knob };
    };
    this.sticks = { leftStick: stick('leftStick'), lookStick: stick('lookStick') };
    root.appendChild(this.layer);
  }

  /** Which button, if any, is under a point (with a little slack for fat fingers). */
  hitTest(x: number, y: number): Control | null {
    const SLACK = 6;
    for (const [control, el] of this.buttons) {
      const r = el.getBoundingClientRect();
      if (x >= r.left - SLACK && x <= r.right + SLACK && y >= r.top - SLACK && y <= r.bottom + SLACK) return control;
    }
    return null;
  }

  setHeld(held: ReadonlySet<Control>): void {
    for (const [control, el] of this.buttons) el.classList.toggle('held', held.has(control));
  }

  setEnabled(control: Control, enabled: boolean): void {
    this.buttons.get(control)?.classList.toggle('disabled', !enabled);
  }

  showStick(which: 'leftStick' | 'lookStick', finger: { origin: { x: number; y: number }; cur: { x: number; y: number } } | null, radius: number): void {
    const { base, knob } = this.sticks[which];
    if (!finger) {
      base.style.display = 'none';
      return;
    }
    base.style.display = 'block';
    base.style.width = base.style.height = `${radius * 2}px`;
    base.style.left = `${finger.origin.x - radius}px`;
    base.style.top = `${finger.origin.y - radius}px`;
    let dx = finger.cur.x - finger.origin.x;
    let dy = finger.cur.y - finger.origin.y;
    const len = Math.hypot(dx, dy);
    if (len > radius) {
      dx *= radius / len;
      dy *= radius / len;
    }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
  }

  dispose(): void {
    this.layer.remove();
  }
}
