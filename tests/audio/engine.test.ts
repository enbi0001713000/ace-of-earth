import { describe, expect, test } from 'vitest';
import { AudioEngine } from '../../src/audio/engine';
import { BGM_FOR_THEME } from '../../src/audio/bgm';

/** Just enough of an AudioContext for the engine's bookkeeping. */
function fakeContext() {
  const param = (value = 1) => ({
    value,
    setValueAtTime() { return this; },
    linearRampToValueAtTime() { return this; },
    exponentialRampToValueAtTime() { return this; },
    setTargetAtTime() { return this; },
    cancelScheduledValues() { return this; },
  });
  const destination = { id: 'destination' };
  const gains: { gain: ReturnType<typeof param>; targets: unknown[] }[] = [];
  const node = () => ({ connect(t: unknown) { return t; }, disconnect() {} });
  const ctx = {
    state: 'suspended',
    currentTime: 0,
    sampleRate: 48000,
    destination,
    resumed: 0,
    suspended: 0,
    createGain() {
      const g = { ...node(), gain: param(1), targets: [] as unknown[] };
      g.connect = (t: unknown) => {
        g.targets.push(t);
        return t;
      };
      gains.push(g);
      return g;
    },
    createOscillator() {
      return { ...node(), type: 'sine', frequency: param(440), detune: param(0), start() {}, stop() {} };
    },
    createBiquadFilter() {
      return { ...node(), type: 'lowpass', frequency: param(350), Q: param(1), gain: param(0) };
    },
    createBuffer(_ch: number, length: number) {
      const data = new Float32Array(length);
      return { getChannelData: () => data, length };
    },
    createBufferSource() {
      return { ...node(), buffer: null, loop: false, playbackRate: param(1), start() {}, stop() {} };
    },
    createDynamicsCompressor() {
      return { ...node(), threshold: param(-24), ratio: param(12), knee: param(30), attack: param(0.003), release: param(0.25) };
    },
    resume() {
      ctx.resumed++;
      ctx.state = 'running';
      return Promise.resolve();
    },
    suspend() {
      ctx.suspended++;
      ctx.state = 'suspended';
      return Promise.resolve();
    },
  };
  return { ctx, gains, destination };
}

describe('AudioEngine', () => {
  test('does nothing, and creates no context, before unlock', () => {
    let created = 0;
    const engine = new AudioEngine(() => {
      created++;
      return fakeContext().ctx as unknown as AudioContext;
    });
    engine.play('gun');
    engine.playBgm('title');
    engine.startLoop('engine');
    engine.setVolumes(0.5, 0.5);
    engine.suspend();
    expect(created).toBe(0);
    expect(engine.unlocked).toBe(false);
  });

  test('unlock creates the context once and resumes it', async () => {
    const fake = fakeContext();
    let created = 0;
    const engine = new AudioEngine(() => {
      created++;
      return fake.ctx as unknown as AudioContext;
    });
    await engine.unlock();
    await engine.unlock();
    expect(created).toBe(1);
    expect(fake.ctx.resumed).toBeGreaterThanOrEqual(1);
    expect(engine.unlocked).toBe(true);
    expect(() => engine.play('explosion')).not.toThrow();
  });

  test('setVolumes(0, 0) silences both the BGM bus and the SFX bus', async () => {
    const fake = fakeContext();
    const engine = new AudioEngine(() => fake.ctx as unknown as AudioContext);
    await engine.unlock();
    engine.playBgm('sortie');
    engine.play('gun');
    engine.setVolumes(0, 0);
    // The engine creates the BGM bus and then the SFX bus before any other gain node.
    const [bgmBus, sfxBus] = fake.gains;
    expect(bgmBus.targets.length).toBe(1);
    expect(sfxBus.targets.length).toBe(1);
    expect([bgmBus.gain.value, sfxBus.gain.value]).toEqual([0, 0]);
    engine.stopBgm();
  });

  test('volumes set before unlock apply once unlocked', async () => {
    const fake = fakeContext();
    const engine = new AudioEngine(() => fake.ctx as unknown as AudioContext);
    engine.setVolumes(0.25, 0.75);
    await engine.unlock();
    expect(fake.gains.slice(0, 2).map((g) => g.gain.value)).toEqual([0.25, 0.75]);
  });

  test('suspend and resume pass through to the context after unlock', async () => {
    const fake = fakeContext();
    const engine = new AudioEngine(() => fake.ctx as unknown as AudioContext);
    await engine.unlock();
    engine.suspend();
    expect(fake.ctx.suspended).toBe(1);
    engine.resume();
    expect(fake.ctx.resumed).toBeGreaterThanOrEqual(2);
  });

  test('stage themes map to the planned moods', () => {
    expect(BGM_FOR_THEME).toEqual({ 'ocean-day': 'sortie', 'harbor-dusk': 'tension', 'storm-ocean': 'storm' });
  });
});
