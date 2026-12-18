import type { ThemeId } from '../core/types';

export type BgmMood = 'title' | 'sortie' | 'tension' | 'storm' | 'victory';

/** Stage music follows the stage's theme (ledger pre-flight ruling): stage 1 sortie, 2 tension, 3 storm. */
export const BGM_FOR_THEME: Record<ThemeId, BgmMood> = {
  'ocean-day': 'sortie',
  'harbor-dusk': 'tension',
  'storm-ocean': 'storm',
};

interface Chord {
  root: number; // MIDI
  minor: boolean;
}

interface Song {
  bpm: number;
  chords: Chord[]; // one per bar
  bass: number[]; // 16th steps with a bass note
  kick: number[];
  snare: number[];
  hat: number[];
  arp: number[]; // chord-tone index per 8th, -1 rests
  bassGain: number;
  leadType: OscillatorType;
  bassCutoff: number;
  loop: boolean;
}

const M = (root: number, minor = false): Chord => ({ root, minor });

const SONGS: Record<BgmMood, Song> = {
  // Bright major, I–V–vi–IV.
  title: {
    bpm: 112, chords: [M(62), M(57), M(59, true), M(55)], bass: [0, 6, 8, 14], kick: [0, 8], snare: [4, 12], hat: [2, 6, 10, 14],
    arp: [0, 1, 2, 1, 0, 2, 1, 2], bassGain: 0.3, leadType: 'triangle', bassCutoff: 900, loop: true,
  },
  // Driving major for the first sortie.
  sortie: {
    bpm: 144, chords: [M(64), M(61, true), M(57), M(59)], bass: [0, 2, 4, 6, 8, 10, 12, 14], kick: [0, 6, 8, 11], snare: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12, 14],
    arp: [0, 1, 2, 3, 2, 1, 2, 3], bassGain: 0.32, leadType: 'square', bassCutoff: 1100, loop: true,
  },
  // Minor key, syncopated.
  tension: {
    bpm: 132, chords: [M(57, true), M(53), M(50, true), M(52)], bass: [0, 3, 6, 8, 11, 14], kick: [0, 3, 8, 11], snare: [4, 12], hat: [2, 6, 10, 14],
    arp: [0, 2, 1, 2, 0, 2, 3, 2], bassGain: 0.34, leadType: 'square', bassCutoff: 800, loop: true,
  },
  // Heavy low end.
  storm: {
    bpm: 120, chords: [M(50, true), M(46), M(43, true), M(45)], bass: [0, 2, 3, 6, 8, 10, 11, 14], kick: [0, 3, 6, 8, 10], snare: [4, 12], hat: [2, 6, 10, 14],
    arp: [0, -1, 2, -1, 1, -1, 2, 3], bassGain: 0.55, leadType: 'sawtooth', bassCutoff: 500, loop: true,
  },
  // Short fanfare, one bar plus a held chord.
  victory: {
    bpm: 132, chords: [M(60), M(65), M(67), M(72)], bass: [0, 8], kick: [0, 8], snare: [12], hat: [],
    arp: [0, 1, 2, 3, 2, 3, 3, 3], bassGain: 0.3, leadType: 'square', bassCutoff: 1200, loop: false,
  },
};

const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);
const triad = (c: Chord) => [c.root, c.root + (c.minor ? 3 : 4), c.root + 7, c.root + 12];

/** A 16th-note step sequencer with look-ahead scheduling on the audio clock. */
export class Sequencer {
  private timer: ReturnType<typeof setInterval> | null = null;
  private song: Song | null = null;
  private step = 0;
  private nextTime = 0;
  private bus: GainNode | null = null;

  constructor(
    private readonly ctx: AudioContext,
    private readonly out: AudioNode,
    private readonly noise: AudioBuffer,
  ) {}

  play(mood: BgmMood): void {
    this.stop();
    this.song = SONGS[mood];
    this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.06;
    this.bus = this.ctx.createGain();
    this.bus.gain.value = 1;
    this.bus.connect(this.out);
    this.tick();
    this.timer = setInterval(() => this.tick(), 25);
  }

  stop(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    if (this.bus) {
      const bus = this.bus;
      bus.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.15);
      setTimeout(() => bus.disconnect(), 1200);
    }
    this.bus = null;
    this.song = null;
  }

  private tick(): void {
    const song = this.song;
    if (!song || !this.bus) return;
    const stepDur = 60 / song.bpm / 4;
    const total = song.chords.length * 16;
    while (this.nextTime < this.ctx.currentTime + 0.12) {
      if (!song.loop && this.step >= total) {
        this.finale(song, this.nextTime);
        if (this.timer !== null) clearInterval(this.timer);
        this.timer = null;
        this.song = null;
        return;
      }
      this.schedule(song, this.step % total, this.nextTime, stepDur);
      this.step++;
      this.nextTime += stepDur;
    }
  }

  private schedule(song: Song, step: number, at: number, stepDur: number): void {
    const out = this.bus!;
    const chord = song.chords[Math.floor(step / 16)];
    const s = step % 16;
    const tones = triad(chord);
    if (s === 0) for (const n of tones.slice(0, 3)) this.note(out, 'triangle', hz(n), 0.05, stepDur * 15, at, 2200);
    if (s % 2 === 0) {
      const idx = song.arp[s / 2];
      if (idx >= 0) this.note(out, song.leadType, hz(tones[idx] + 12), 0.045, stepDur * 1.6, at, 2600);
    }
    if (song.bass.includes(s)) this.note(out, 'sawtooth', hz(chord.root - 24), song.bassGain * 0.35, stepDur * 1.8, at, song.bassCutoff);
    if (song.kick.includes(s)) this.kick(out, at);
    if (song.snare.includes(s)) this.drumNoise(out, at, 'bandpass', 1600, 0.22, 0.14);
    if (song.hat.includes(s)) this.drumNoise(out, at, 'highpass', 7000, 0.07, 0.04);
  }

  private finale(song: Song, at: number): void {
    const tones = triad(song.chords[song.chords.length - 1]);
    for (const n of tones) this.note(this.bus!, song.leadType, hz(n), 0.06, 1.6, at, 2400);
    this.note(this.bus!, 'sawtooth', hz(tones[0] - 24), 0.12, 1.6, at, 900);
  }

  private note(out: AudioNode, type: OscillatorType, freq: number, peak: number, dur: number, at: number, cutoff: number): void {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, at);
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = cutoff;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(peak, at + 0.01);
    g.gain.setTargetAtTime(0.0001, at + dur * 0.6, dur * 0.25);
    o.connect(f);
    f.connect(g);
    g.connect(out);
    o.start(at);
    o.stop(at + dur + 0.3);
  }

  private kick(out: AudioNode, at: number): void {
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(150, at);
    o.frequency.exponentialRampToValueAtTime(42, at + 0.12);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.5, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.25);
    o.connect(g);
    g.connect(out);
    o.start(at);
    o.stop(at + 0.3);
  }

  private drumNoise(out: AudioNode, at: number, type: BiquadFilterType, freq: number, peak: number, dur: number): void {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(peak, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    src.connect(f);
    f.connect(g);
    g.connect(out);
    src.start(at, Math.random() * 0.5);
    src.stop(at + dur + 0.05);
  }
}
