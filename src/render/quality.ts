export type QualityLevel = 'high' | 'medium' | 'low';

export interface QualityProfile {
  pixelRatioCap: number;
  /** Multiplier on particle counts. */
  particles: number;
  /** Multiplier on far plane, fog and scenery distance. */
  drawDistance: number;
  outlines: boolean;
}

export const QUALITY: Record<QualityLevel, QualityProfile> = {
  high: { pixelRatioCap: 2, particles: 1.0, drawDistance: 1.0, outlines: true },
  medium: { pixelRatioCap: 1.5, particles: 0.6, drawDistance: 0.8, outlines: true },
  low: { pixelRatioCap: 1.0, particles: 0.3, drawDistance: 0.6, outlines: false },
};

const ORDER: QualityLevel[] = ['low', 'medium', 'high'];
const WINDOW = 120;
const SLOW_MS = 20;
const FAST_MS = 13;
const SLOW_HOLD = 2;
const FAST_HOLD = 10;
const COOLDOWN = 5;

/** Steps the quality level down under sustained slow frames and back up under sustained fast ones. */
export class QualityController {
  private level: QualityLevel;
  private readonly samples: number[] = [];
  private sum = 0;
  private lastChange = -Infinity;
  private slowSince: number | null = null;
  private fastSince: number | null = null;

  constructor(
    start: QualityLevel,
    private readonly auto: boolean,
  ) {
    this.level = start;
  }

  get current(): QualityLevel {
    return this.level;
  }

  sample(frameMs: number, nowSec: number): QualityLevel | null {
    if (!this.auto) return null;
    this.samples.push(frameMs);
    this.sum += frameMs;
    if (this.samples.length > WINDOW) this.sum -= this.samples.shift()!;
    const avg = this.sum / this.samples.length;

    if (nowSec - this.lastChange < COOLDOWN) {
      this.slowSince = this.fastSince = null;
      return null;
    }
    if (avg > SLOW_MS) {
      this.fastSince = null;
      this.slowSince ??= nowSec;
      if (nowSec - this.slowSince >= SLOW_HOLD) return this.shift(-1, nowSec);
    } else if (avg < FAST_MS) {
      this.slowSince = null;
      this.fastSince ??= nowSec;
      if (nowSec - this.fastSince >= FAST_HOLD) return this.shift(1, nowSec);
    } else {
      this.slowSince = this.fastSince = null;
    }
    return null;
  }

  private shift(dir: 1 | -1, nowSec: number): QualityLevel | null {
    const i = ORDER.indexOf(this.level) + dir;
    this.slowSince = this.fastSince = null;
    if (i < 0 || i >= ORDER.length) return null;
    this.level = ORDER[i];
    this.lastChange = nowSec;
    return this.level;
  }
}
