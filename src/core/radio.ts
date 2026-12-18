import type { Line, Script } from './script';

export type RadioEvent =
  | { type: 'wave'; wave: number }
  | { type: 'boss' }
  | { type: 'hp'; target: 'player' | 'protected'; ratio: number }
  | { type: 'time'; t: number };

/** Hands out each scripted radio entry once, the first time its trigger is met. */
export class RadioScheduler {
  private readonly pending: Script['radio'];

  constructor(entries: Script['radio']) {
    this.pending = [...entries];
  }

  onEvent(e: RadioEvent): Line[][] {
    const fired: Line[][] = [];
    for (let i = 0; i < this.pending.length; ) {
      const t = this.pending[i].trigger;
      const hit =
        (t.type === 'wave' && e.type === 'wave' && e.wave === t.wave) ||
        (t.type === 'boss' && e.type === 'boss') ||
        (t.type === 'hp' && e.type === 'hp' && e.target === t.target && e.ratio < t.below) ||
        (t.type === 'time' && e.type === 'time' && e.t >= t.at);
      if (hit) fired.push(this.pending.splice(i, 1)[0].lines);
      else i++;
    }
    return fired;
  }
}
