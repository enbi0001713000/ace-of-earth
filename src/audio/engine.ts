import { Sequencer, type BgmMood } from './bgm';
import { makeNoise, playSfx, startLoopVoice, type Loop, type Sfx, type Voice } from './sfx';

export type { BgmMood } from './bgm';
export type { Loop, Sfx } from './sfx';

function defaultContext(): AudioContext {
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  return new Ctor();
}

/**
 * All game audio. Nothing happens, and no AudioContext exists, until `unlock()` is called from a user gesture.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private bgmBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private seq: Sequencer | null = null;
  private readonly loops = new Map<Loop, Voice>();
  private volumes = { bgm: 0.6, sfx: 0.8 };
  private unlocking: Promise<void> | null = null;

  constructor(private readonly createContext: () => AudioContext = defaultContext) {}

  get unlocked(): boolean {
    return this.ctx !== null;
  }

  unlock(): Promise<void> {
    if (this.unlocking) return this.unlocking;
    const ctx = this.createContext();
    // Bus order matters to tests and mixing: BGM first, then SFX.
    const bgmBus = ctx.createGain();
    const sfxBus = ctx.createGain();
    bgmBus.gain.value = this.volumes.bgm;
    sfxBus.gain.value = this.volumes.sfx;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.ratio.value = 8;
    bgmBus.connect(limiter);
    sfxBus.connect(limiter);
    limiter.connect(ctx.destination);
    this.ctx = ctx;
    this.bgmBus = bgmBus;
    this.sfxBus = sfxBus;
    this.noise = makeNoise(ctx);
    this.seq = new Sequencer(ctx, bgmBus, this.noise);
    this.unlocking = Promise.resolve(ctx.resume()).catch(() => undefined);
    return this.unlocking;
  }

  play(s: Sfx): void {
    if (!this.ctx || !this.sfxBus || !this.noise) return;
    playSfx(this.ctx, this.sfxBus, this.noise, s);
  }

  startLoop(l: Loop): void {
    if (!this.ctx || !this.sfxBus || !this.noise || this.loops.has(l)) return;
    this.loops.set(l, startLoopVoice(this.ctx, this.sfxBus, this.noise, l));
  }

  stopLoop(l: Loop): void {
    this.loops.get(l)?.stop();
    this.loops.delete(l);
  }

  /** Engine pitch from 0 (slowest) to 1 (fastest). */
  setEngine(speedRatio: number): void {
    this.loops.get('engine')?.set?.(speedRatio);
  }

  playBgm(m: BgmMood): void {
    this.seq?.play(m);
  }

  stopBgm(): void {
    this.seq?.stop();
  }

  setVolumes(bgm: number, sfx: number): void {
    this.volumes = { bgm, sfx };
    if (this.bgmBus) this.bgmBus.gain.value = bgm;
    if (this.sfxBus) this.sfxBus.gain.value = sfx;
  }

  suspend(): void {
    if (this.ctx) void Promise.resolve(this.ctx.suspend()).catch(() => undefined);
  }

  resume(): void {
    if (this.ctx) void Promise.resolve(this.ctx.resume()).catch(() => undefined);
  }
}
