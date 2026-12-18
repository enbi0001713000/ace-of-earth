import * as THREE from 'three';
import { DIFFICULTIES, THEME_IDS, type Difficulty, type ThemeId } from './core/types';
import { DEFAULT_SETTINGS } from './core/settings';
import { AIRCRAFT, STAGES } from './data';
import { runBattle } from './battle/session';
import { GameRenderer } from './render/renderer';
import { buildModel, type ModelId } from './render/models';
import { AudioEngine, type BgmMood, type Loop, type Sfx } from './audio/engine';
import { Hud } from './ui/hud/hud';
import { RadioPanel } from './ui/hud/radio';
import { TouchControls } from './ui/input/touchControls';

declare global {
  interface Window {
    __aoe?: { drawCalls: () => number; [key: string]: unknown };
  }
}

function fullCanvas(root: HTMLElement): HTMLCanvasElement {
  root.innerHTML = '';
  const canvas = document.createElement('canvas');
  canvas.className = 'game-canvas';
  root.appendChild(canvas);
  return canvas;
}

/** `?debug=render&theme=<id>`: a still scene with every model, no World running. */
function renderShowcase(root: HTMLElement, theme: ThemeId): void {
  const canvas = fullCanvas(root);
  const renderer = new GameRenderer(canvas, theme);
  const lineup: [ModelId, number, number, number][] = [
    ['EF-01', -24, 120, 0],
    ['EF-02', 0, 120, 0],
    ['enemy-fighter', 24, 120, 0],
    ['enemy-leader', 50, 122, -6],
    ['bomber', -60, 128, -90],
    ['heavy-bomber', 20, 135, -120],
    ['transport', 105, 128, -95],
    ['harbor', 0, 0, -520],
  ];
  for (const [id, x, y, z] of lineup) {
    const m = buildModel(id);
    m.position.set(x, y, z);
    m.rotation.y = id === 'harbor' ? 0 : 0.65;
    renderer.scene.add(m);
  }
  renderer.camera.position.set(12, 150, 95);
  renderer.camera.lookAt(new THREE.Vector3(12, 105, -60));
  const resize = () => renderer.resize(root.clientWidth || innerWidth, root.clientHeight || innerHeight);
  resize();
  addEventListener('resize', resize);
  const loop = () => {
    renderer.render();
    requestAnimationFrame(loop);
  };
  loop();
  window.__aoe = { drawCalls: () => renderer.drawCalls };
}

/** `?debug=audio`: a button that plays every effect, loop and BGM mood, for smoke tests and ears. */
function audioCheck(root: HTMLElement): void {
  root.innerHTML = '<button data-testid="audio-run" style="font-size:24px;margin:40px">音を鳴らす</button><p data-testid="audio-state">idle</p>';
  const state = root.querySelector('[data-testid=audio-state]')!;
  const engine = new AudioEngine();
  root.querySelector('button')!.addEventListener('click', async () => {
    await engine.unlock();
    const sfx: Sfx[] = ['gun', 'missile', 'lockTick', 'lockDone', 'explosion', 'hit', 'flare', 'checkpoint', 'ui', 'uiConfirm'];
    sfx.forEach((s) => engine.play(s));
    const loops: Loop[] = ['engine', 'warnLock', 'warnMissile'];
    loops.forEach((l) => engine.startLoop(l));
    engine.setEngine(0.9);
    const moods: BgmMood[] = ['title', 'sortie', 'tension', 'storm', 'victory'];
    for (const m of moods) {
      engine.playBgm(m);
      await new Promise((r) => setTimeout(r, 300));
    }
    loops.forEach((l) => engine.stopLoop(l));
    engine.stopBgm();
    state.textContent = 'done';
  });
}

/** `?debug=hud&warn=incoming|locked`: the HUD and touch buttons over a still sky, with made-up values, for layout checks. */
function hudShowcase(root: HTMLElement, warn: string | null): void {
  const canvas = fullCanvas(root);
  const renderer = new GameRenderer(canvas, 'ocean-day');
  renderer.camera.position.set(0, 600, 0);
  renderer.camera.lookAt(new THREE.Vector3(0, 590, -100));
  const hud = new Hud(root);
  const radio = new RadioPanel(hud.element);
  radio.push([{ speaker: 'hikari', text: '敵編隊、方位020から接近中。数は六。ファルコン隊、迎撃を開始してください。' }]);
  const touch = new TouchControls(root);
  touch.showStick('leftStick', { origin: { x: 130, y: innerHeight - 150 }, cur: { x: 160, y: innerHeight - 175 } }, 70);
  const warning = warn === 'incoming' || warn === 'locked' ? warn : 'none';
  hud.update(
    {
      hp: 62, maxHp: 100, missiles: 18, flares: 2, flareRecharge: 0.4, speed: 182, altitude: 604,
      lock: { targetId: 7, progress: 0.6, locked: false }, warning, incomingDir: null,
      objective: '', protected: { hp: 640, max: 1000 }, escortProgress: null, wave: 2,
      boundary: { warning: warn === 'boundary', secondsLeft: 7.2 }, enemiesLeft: 5,
    },
    [
      { onScreen: false, x: 0.95, y: 0.3, angle: 0.3, kind: 'enemy' },
      { onScreen: false, x: -0.6, y: -0.95, angle: -2, kind: 'boss' },
      { onScreen: false, x: -0.95, y: 0.5, angle: 2.7, kind: 'protected' },
    ],
    [
      { x: 0.2, y: -0.5, kind: 'enemy', clamped: false },
      { x: -0.7, y: 0.7, kind: 'enemy', clamped: true },
      { x: 0.1, y: 0.3, kind: 'ally', clamped: false },
      { x: -0.2, y: 0.35, kind: 'ally', clamped: false },
      { x: 0, y: 0.6, kind: 'protected', clamped: false },
      { x: 0.4, y: -0.1, kind: 'missile', clamped: false },
    ],
    { x: 0.12, y: 0.08 },
    { lockNdc: { x: 0.35, y: 0.2 }, missileArrow: { onScreen: false, x: 0.2, y: -0.95, angle: -1.4 } },
  );
  hud.toast('チェックポイント');
  const resize = () => renderer.resize(root.clientWidth || innerWidth, root.clientHeight || innerHeight);
  resize();
  addEventListener('resize', resize);
  renderer.render();
  window.__aoe = { drawCalls: () => renderer.drawCalls };
}

/** `?debug=battle&stage=1&difficulty=normal&aircraft=EF-01[&god=1]`: straight into a sortie with default settings. */
async function battleDebug(root: HTMLElement, params: URLSearchParams): Promise<void> {
  root.innerHTML = '';
  const stage = STAGES.find((s) => s.no === Number(params.get('stage'))) ?? STAGES[0];
  const d = params.get('difficulty');
  const difficulty: Difficulty = d && (DIFFICULTIES as readonly string[]).includes(d) ? (d as Difficulty) : 'normal';
  const aircraft = AIRCRAFT.find((a) => a.id === params.get('aircraft')) ?? AIRCRAFT[0];
  const audio = new AudioEngine();
  addEventListener('pointerdown', () => void audio.unlock(), { once: true });
  addEventListener('keydown', () => void audio.unlock(), { once: true });
  const settings = { ...DEFAULT_SETTINGS };
  for (;;) {
    const outcome = await runBattle(
      {
        root,
        audio,
        settings,
        onSettings: async () => settings,
        god: params.get('god') === '1',
        onDebug: ({ world, renderer, radio }) => {
          window.__aoe = { drawCalls: () => renderer.drawCalls, world, renderer, radio };
        },
      },
      stage,
      difficulty,
      aircraft,
    );
    if (outcome.kind === 'restart') continue;
    root.innerHTML = '';
    const p = document.createElement('pre');
    p.dataset.testid = 'battle-outcome';
    p.style.cssText = 'color:#fff;font-size:18px;margin:40px';
    p.textContent = JSON.stringify(outcome, null, 2);
    root.appendChild(p);
    window.__aoe = { drawCalls: () => 0, outcome };
    return;
  }
}

/** Handles `?debug=…` URLs; returns false when the URL is not a debug URL. */
export function runDebug(params: URLSearchParams, root: HTMLElement): boolean {
  const mode = params.get('debug');
  if (mode === 'render') {
    const t = params.get('theme') as ThemeId | null;
    renderShowcase(root, t && (THEME_IDS as readonly string[]).includes(t) ? t : 'ocean-day');
    return true;
  }
  if (mode === 'battle') {
    void battleDebug(root, params);
    return true;
  }
  if (mode === 'hud') {
    hudShowcase(root, params.get('warn'));
    return true;
  }
  if (mode === 'audio') {
    audioCheck(root);
    return true;
  }
  return false;
}
