import type { SpawnGroup, WaveDef } from './types';

export type WaveEvent =
  | { type: 'waveStart'; index: number; boss: boolean }
  | { type: 'spawn'; group: SpawnGroup; wave: number }
  | { type: 'allWavesCleared' };

/**
 * Drives wave progression (design doc 6.12). A wave without `startsAfter` begins `gap` seconds
 * after the previous one is cleared; with `startsAfter` it begins at the earlier of that timer
 * or the cleared+gap time.
 */
export class WaveDirector {
  private index = -1;
  private waveStart = 0;
  private pending: { group: SpawnGroup; at: number }[] = [];
  private clearedAt: number | null = null;
  private done = false;

  constructor(
    private readonly waves: WaveDef[],
    private readonly gap: number,
  ) {}

  get currentWave(): number {
    return this.index;
  }

  update(time: number, aliveHostiles: number): WaveEvent[] {
    if (this.index < 0) return this.begin(0, time);
    const events = this.flush(time);
    if (this.done) return events;

    if (aliveHostiles > 0) this.clearedAt = null;
    else if (events.length === 0 && this.pending.length === 0 && this.clearedAt === null) this.clearedAt = time;

    const next = this.index + 1;
    if (next >= this.waves.length) {
      if (this.clearedAt !== null) {
        this.done = true;
        events.push({ type: 'allWavesCleared' });
      }
      return events;
    }
    const byClear = this.clearedAt !== null ? this.clearedAt + this.gap : Infinity;
    const timed = this.waves[next].startsAfter;
    const byTimer = timed !== undefined ? this.waveStart + timed : Infinity;
    if (time >= Math.min(byClear, byTimer)) events.push(...this.begin(next, time));
    return events;
  }

  restart(fromWave: number, time: number): WaveEvent[] {
    this.done = false;
    return this.begin(fromWave, time);
  }

  private begin(index: number, time: number): WaveEvent[] {
    const wave = this.waves[index];
    this.index = index;
    this.waveStart = time;
    this.clearedAt = null;
    this.pending = wave.groups.map((group) => ({ group, at: time + (group.delay ?? 0) }));
    return [{ type: 'waveStart', index, boss: !!wave.boss }, ...this.flush(time)];
  }

  private flush(time: number): WaveEvent[] {
    const due = this.pending.filter((p) => p.at <= time);
    this.pending = this.pending.filter((p) => p.at > time);
    return due.map((p) => ({ type: 'spawn', group: p.group, wave: this.index }));
  }
}
