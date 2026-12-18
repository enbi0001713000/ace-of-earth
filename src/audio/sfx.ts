export type Sfx = 'gun' | 'missile' | 'lockTick' | 'lockDone' | 'explosion' | 'hit' | 'flare' | 'checkpoint' | 'ui' | 'uiConfirm';
export type Loop = 'engine' | 'warnLock' | 'warnMissile';

export interface Voice {
  stop(): void;
  /** For the engine loop: 0..1 of the speed range. */
  set?(value: number): void;
}

export function makeNoise(ctx: AudioContext, seconds = 1): AudioBuffer {
  const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buf;
}

function env(ctx: AudioContext, out: AudioNode, peak: number, attack: number, decay: number, at = ctx.currentTime): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.linearRampToValueAtTime(peak, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
  g.connect(out);
  return g;
}

function tone(ctx: AudioContext, out: AudioNode, type: OscillatorType, freq: number, peak: number, attack: number, decay: number, at = ctx.currentTime, endFreq?: number): void {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, at);
  if (endFreq !== undefined) o.frequency.exponentialRampToValueAtTime(endFreq, at + attack + decay);
  o.connect(env(ctx, out, peak, attack, decay, at));
  o.start(at);
  o.stop(at + attack + decay + 0.05);
}

function noise(
  ctx: AudioContext,
  out: AudioNode,
  buf: AudioBuffer,
  filter: BiquadFilterType,
  freq: number,
  peak: number,
  attack: number,
  decay: number,
  at = ctx.currentTime,
  endFreq?: number,
): void {
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = filter;
  f.frequency.setValueAtTime(freq, at);
  if (endFreq !== undefined) f.frequency.exponentialRampToValueAtTime(endFreq, at + attack + decay);
  src.connect(f);
  f.connect(env(ctx, out, peak, attack, decay, at));
  src.start(at, Math.random() * 0.5);
  src.stop(at + attack + decay + 0.05);
}

/** Synthesised one-shot effects: oscillators and filtered noise only. */
export function playSfx(ctx: AudioContext, out: AudioNode, buf: AudioBuffer, s: Sfx): void {
  const t = ctx.currentTime;
  switch (s) {
    case 'gun':
      noise(ctx, out, buf, 'bandpass', 1800, 0.35, 0.002, 0.05);
      tone(ctx, out, 'square', 160, 0.12, 0.002, 0.04, t, 70);
      break;
    case 'missile':
      noise(ctx, out, buf, 'lowpass', 600, 0.5, 0.03, 0.8, t, 3500);
      tone(ctx, out, 'sawtooth', 220, 0.12, 0.02, 0.5, t, 90);
      break;
    case 'lockTick':
      tone(ctx, out, 'sine', 1400, 0.18, 0.003, 0.03);
      break;
    case 'lockDone':
      tone(ctx, out, 'square', 1760, 0.14, 0.004, 0.09);
      tone(ctx, out, 'square', 2350, 0.14, 0.004, 0.12, t + 0.1);
      break;
    case 'explosion':
      noise(ctx, out, buf, 'lowpass', 1200, 0.9, 0.01, 1.3, t, 120);
      tone(ctx, out, 'sine', 90, 0.7, 0.005, 0.9, t, 28);
      break;
    case 'hit':
      noise(ctx, out, buf, 'bandpass', 900, 0.6, 0.002, 0.16);
      tone(ctx, out, 'triangle', 110, 0.4, 0.002, 0.18, t, 50);
      break;
    case 'flare':
      for (let i = 0; i < 4; i++) noise(ctx, out, buf, 'highpass', 3000, 0.25, 0.005, 0.12, t + i * 0.07);
      break;
    case 'checkpoint':
      [1047, 1319, 1568, 2093].forEach((f, i) => tone(ctx, out, 'sine', f, 0.2, 0.005, 0.35, t + i * 0.08));
      break;
    case 'ui':
      tone(ctx, out, 'sine', 880, 0.15, 0.003, 0.05);
      break;
    case 'uiConfirm':
      tone(ctx, out, 'triangle', 660, 0.2, 0.004, 0.08);
      tone(ctx, out, 'triangle', 990, 0.2, 0.004, 0.14, t + 0.08);
      break;
  }
}

/** Continuous sounds that run until stopped. */
export function startLoopVoice(ctx: AudioContext, out: AudioNode, buf: AudioBuffer, l: Loop): Voice {
  const t = ctx.currentTime;
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.0001, t);
  master.connect(out);
  const nodes: (OscillatorNode | AudioBufferSourceNode)[] = [];
  const fadeTo = (v: number) => master.gain.setTargetAtTime(v, ctx.currentTime, 0.05);

  if (l === 'engine') {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 500;
    filter.connect(master);
    const a = ctx.createOscillator();
    a.type = 'sawtooth';
    const b = ctx.createOscillator();
    b.type = 'sawtooth';
    b.detune.value = 9;
    const hiss = ctx.createBufferSource();
    hiss.buffer = buf;
    hiss.loop = true;
    const hissGain = ctx.createGain();
    hissGain.gain.value = 0.25;
    for (const o of [a, b]) o.connect(filter);
    hiss.connect(hissGain);
    hissGain.connect(filter);
    nodes.push(a, b, hiss);
    const set = (ratio: number) => {
      const r = Math.max(0, Math.min(1, ratio));
      const now = ctx.currentTime;
      a.frequency.setTargetAtTime(48 + 60 * r, now, 0.15);
      b.frequency.setTargetAtTime(96 + 120 * r, now, 0.15);
      filter.frequency.setTargetAtTime(380 + 1400 * r, now, 0.15);
    };
    set(0.5);
    fadeTo(0.1);
    for (const n of nodes) n.start(t);
    return { stop: () => stopAll(ctx, master, nodes), set };
  }

  // Warnings: lock is an intermittent beep, an incoming missile a continuous tone.
  const o = ctx.createOscillator();
  o.type = 'square';
  o.frequency.value = l === 'warnLock' ? 950 : 1250;
  const gate = ctx.createGain();
  gate.gain.value = l === 'warnLock' ? 0.5 : 1;
  o.connect(gate);
  gate.connect(master);
  nodes.push(o);
  if (l === 'warnLock') {
    const lfo = ctx.createOscillator();
    lfo.type = 'square';
    lfo.frequency.value = 4;
    const depth = ctx.createGain();
    depth.gain.value = 0.5;
    lfo.connect(depth);
    depth.connect(gate.gain);
    nodes.push(lfo);
  } else {
    const wobble = ctx.createOscillator();
    wobble.frequency.value = 7;
    const depth = ctx.createGain();
    depth.gain.value = 40;
    wobble.connect(depth);
    depth.connect(o.frequency);
    nodes.push(wobble);
  }
  fadeTo(0.12);
  for (const n of nodes) n.start(t);
  return { stop: () => stopAll(ctx, master, nodes) };
}

function stopAll(ctx: AudioContext, master: GainNode, nodes: (OscillatorNode | AudioBufferSourceNode)[]): void {
  const t = ctx.currentTime;
  master.gain.cancelScheduledValues(t);
  master.gain.setTargetAtTime(0.0001, t, 0.04);
  for (const n of nodes) n.stop(t + 0.25);
}
