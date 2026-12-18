/** Fixed-timestep accumulator. Long frames (e.g. returning to a background tab) are capped. */
export class FixedStepper {
  private acc = 0;

  constructor(
    private readonly stepMs = 1000 / 60,
    private readonly maxFrameMs = 250,
  ) {}

  get alpha(): number {
    return this.acc / this.stepMs;
  }

  advance(frameMs: number): number {
    this.acc += Math.min(Math.max(frameMs, 0), this.maxFrameMs);
    const steps = Math.floor(this.acc / this.stepMs);
    this.acc -= steps * this.stepMs;
    return steps;
  }
}
