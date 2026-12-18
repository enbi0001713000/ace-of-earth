import type { Vector3 } from 'three';
import type { AudioEngine, Loop } from '../audio/engine';
import { BGM_FOR_THEME } from '../audio/bgm';
import type { RadioEvent } from '../core/radio';
import { RadioScheduler } from '../core/radio';
import { resolveAssists, type Settings } from '../core/settings';
import { FixedStepper } from '../core/stepper';
import type { AircraftDef, Difficulty, StageDef } from '../core/types';
import { SCRIPTS, TUNING } from '../data';
import { forwardOf } from '../game/flight';
import type { FlightInput } from '../game/input';
import { World, type HudState, type WorldEvent } from '../game/world';
import { QualityController, type QualityLevel } from '../render/quality';
import { GameRenderer } from '../render/renderer';
import { Hud, type HudArrow } from '../ui/hud/hud';
import { offscreenArrow } from '../ui/hud/offscreen';
import { blipKindOf, radarBlips, type BlipKind } from '../ui/hud/radar';
import { RadioPanel } from '../ui/hud/radio';
import { InputManager } from '../ui/input/inputManager';
import { ensurePortraitNotice, isTouchPortrait, showBanner, showOverlay, type OverlayKind } from '../ui/screens/overlays';

export type BattleOutcome =
  | { kind: 'won'; score: number; time: number; retries: number; hpRatio: number; protectedHpRatio: number | null }
  | { kind: 'restart' }
  | { kind: 'withdraw' };

export interface BattleContext {
  root: HTMLElement;
  audio: AudioEngine;
  settings: Settings;
  /** Opens the settings screen over the battle and resolves with the saved settings. */
  onSettings: () => Promise<Settings>;
  /** Debug/smoke builds only: receives the live world and renderer. */
  onDebug?: (handles: { world: World; renderer: GameRenderer; radio: RadioPanel }) => void;
  /** Debug/tuning only (`&god=1`): the player takes no damage. */
  god?: boolean;
}

const RADAR_RANGE = 3000;
const ARROW_MARGIN = 0.08;
/** Seconds the wreck stays on screen before the downed/failed menu. */
const END_DELAY = 1.5;
const WARN_LOOPS: Loop[] = ['warnLock', 'warnMissile'];

const onScreen = (p: { x: number; y: number; z: number }) => p.z < 1 && Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1;

/** Runs one sortie until the player wins, restarts or withdraws (design doc 6.1, 6.14). */
export function runBattle(ctx: BattleContext, stage: StageDef, difficulty: Difficulty, aircraft: AircraftDef): Promise<BattleOutcome> {
  const { audio } = ctx;
  let settings = ctx.settings;

  const host = document.createElement('div');
  host.className = 'battle';
  ctx.root.appendChild(host);
  const canvas = document.createElement('canvas');
  canvas.className = 'game-canvas';
  host.appendChild(canvas);
  ensurePortraitNotice();

  const renderer = new GameRenderer(canvas, stage.theme);
  const world = new World({ stage, difficulty, aircraft, assists: resolveAssists(settings, difficulty), god: ctx.god });
  const mode: 'touch' | 'pc' = matchMedia('(pointer: coarse)').matches ? 'touch' : 'pc';
  const hud = new Hud(host);
  const radio = new RadioPanel(hud.element);
  const scheduler = new RadioScheduler(SCRIPTS[stage.no]?.radio ?? []);
  const stepper = new FixedStepper();
  ctx.onDebug?.({ world, renderer, radio });

  let view = settings.defaultView;
  renderer.setView(view);

  let quality = makeQuality();
  renderer.applyQuality(quality.current);
  function makeQuality(): QualityController {
    const auto = settings.quality === 'auto';
    const start: QualityLevel = auto ? (mode === 'touch' ? 'medium' : 'high') : (settings.quality as QualityLevel);
    return new QualityController(start, auto);
  }

  let input = makeInput();
  function makeInput(): InputManager {
    const m = new InputManager(host, settings, mode);
    m.onPause = () => void pause('pause');
    m.onView = () => {
      view = view === 'cockpit' ? 'third' : 'cockpit';
      renderer.setView(view);
    };
    return m;
  }

  audio.setVolumes(settings.bgmVolume, settings.sfxVolume);
  audio.playBgm(BGM_FOR_THEME[stage.theme]);
  audio.startLoop('engine');
  const minSpeed = TUNING.flight.min * aircraft.speedMul;
  const maxSpeed = TUNING.flight.max * aircraft.speedMul;

  type Phase = 'running' | 'paused' | 'ending' | 'done';
  let phase: Phase = 'running';
  let endTimer = 0;
  let endKind: OverlayKind | null = null;
  let look = { x: 0, y: 0 };
  let warning = 'none';
  let lockTarget: number | null = null;
  let locked = false;
  let hadPointerLock = false;
  let last = performance.now();
  let raf = 0;
  let resolveOutcome!: (o: BattleOutcome) => void;
  const outcome = new Promise<BattleOutcome>((r) => (resolveOutcome = r));

  const pushRadio = (e: RadioEvent) => {
    for (const lines of scheduler.onEvent(e)) radio.push(lines);
  };

  const stopWarnings = () => {
    for (const l of WARN_LOOPS) audio.stopLoop(l);
    warning = 'none';
  };

  const handleEvents = (events: WorldEvent[]) => {
    renderer.onEvents(events);
    for (const e of events) {
      switch (e.type) {
        case 'gun':
          if (e.owner === 'player') audio.play('gun');
          break;
        case 'missileLaunch':
          if (e.owner === 'player') audio.play('missile');
          break;
        case 'explosion':
          audio.play('explosion');
          break;
        case 'playerHit':
        case 'groundHit':
          audio.play('hit');
          break;
        case 'flare':
          audio.play('flare');
          break;
        case 'checkpoint':
          hud.toast('チェックポイント');
          audio.play('checkpoint');
          break;
        case 'waveStart':
          pushRadio({ type: 'wave', wave: e.index + 1 });
          if (e.boss) pushRadio({ type: 'boss' });
          break;
        case 'playerDown':
          beginEnd('downed');
          break;
        case 'missionEnd':
          if (e.status === 'won') void victory();
          else beginEnd('failed');
          break;
        default:
          break;
      }
    }
  };

  const updateSounds = (s: HudState) => {
    if (s.warning !== warning) {
      warning = s.warning;
      audio.stopLoop(warning === 'locked' ? 'warnMissile' : 'warnLock');
      if (warning === 'none') audio.stopLoop('warnMissile');
      else audio.startLoop(warning === 'locked' ? 'warnLock' : 'warnMissile');
    }
    if (s.lock.targetId !== null && s.lock.targetId !== lockTarget) audio.play('lockTick');
    if (s.lock.locked && !locked) audio.play('lockDone');
    lockTarget = s.lock.targetId;
    locked = s.lock.locked;
    audio.setEngine(Math.max(0, Math.min(1, (world.flight.speed - minSpeed) / (maxSpeed - minSpeed))));
  };

  const updateHud = (state: HudState) => {
    const s: HudState = phase === 'running' ? state : { ...state, warning: 'none' }; // no alarm under the menus
    const arrows: HudArrow[] = [];
    const objs: { pos: Vector3; kind: BlipKind }[] = [];
    for (const e of world.entities) {
      if (!e.alive || e === world.player) continue;
      const kind = blipKindOf(e);
      objs.push({ pos: e.pos, kind });
      if (kind !== 'ally') arrows.push({ ...offscreenArrow(renderer.project(e.pos), ARROW_MARGIN), kind });
    }
    let nearest: { d: number; pos: Vector3 } | null = null;
    for (const m of world.missiles) {
      if (m.owner !== 'enemy' || m.targetId !== world.player.id) continue;
      objs.push({ pos: m.pos, kind: 'missile' });
      const d = m.pos.distanceToSquared(world.player.pos);
      if (!nearest || d < nearest.d) nearest = { d, pos: m.pos };
    }
    const fwd = forwardOf(world.flight);
    const blips = radarBlips({ pos: world.player.pos, forward: fwd }, objs, RADAR_RANGE);

    // Where the guns point. While looking around, only the yellow nose marker shows it.
    const np = renderer.project(world.player.pos.clone().addScaledVector(fwd, 1000));
    const looking = Math.abs(look.x) > 0.05 || Math.abs(look.y) > 0.05;
    const noseNdc = looking && onScreen(np) ? { x: np.x, y: np.y } : null;
    let aimNdc: { x: number; y: number } | null | undefined;
    if (looking) aimNdc = null;
    else if (view === 'third') aimNdc = onScreen(np) ? { x: np.x, y: np.y } : null;

    let lockNdc: { x: number; y: number } | null = null;
    if (s.lock.targetId !== null) {
      const t = world.entities.find((e) => e.id === s.lock.targetId && e.alive);
      if (t) {
        const p = renderer.project(t.pos);
        if (onScreen(p)) lockNdc = { x: p.x, y: p.y };
      }
    }
    const missileArrow = nearest ? offscreenArrow(renderer.project(nearest.pos), ARROW_MARGIN) : null;
    hud.update(s, arrows, blips, noseNdc, { aimNdc, lockNdc, missileArrow });
  };

  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const frameMs = now - last;
    last = now;
    const dt = Math.min(0.25, Math.max(0, frameMs / 1000));

    if (phase === 'running') {
      const steps = stepper.advance(frameMs);
      if (steps > 0) {
        const inp = input.read(world.flight);
        look = { x: inp.lookX, y: inp.lookY };
        renderer.setLook(inp.lookX, inp.lookY);
        const events: WorldEvent[] = [];
        for (let i = 0; i < steps; i++) {
          // Presses (missile, flare) count once per frame, not once per step.
          const stepInput: FlightInput = i === 0 ? inp : { ...inp, missile: false, flare: false };
          events.push(...world.step(stepInput));
        }
        handleEvents(events);
      }
      const q = quality.sample(frameMs, now / 1000);
      if (q) renderer.applyQuality(q);
    } else if (phase === 'ending' && endKind) {
      endTimer -= dt;
      if (endTimer <= 0) {
        const kind = endKind;
        endKind = null;
        void pause(kind);
      }
    }

    const s = world.hud(); // once per frame: sounds, radio and HUD share it
    if (phase === 'running' || phase === 'ending') {
      pushRadio({ type: 'time', t: world.time });
      pushRadio({ type: 'hp', target: 'player', ratio: s.hp / s.maxHp });
      if (s.protected) pushRadio({ type: 'hp', target: 'protected', ratio: s.protected.hp / s.protected.max });
      radio.update(dt);
      if (phase === 'running') updateSounds(s);
    }

    renderer.sync(world, stepper.alpha);
    renderer.render();
    updateHud(s);
  };

  function beginEnd(kind: OverlayKind): void {
    phase = 'ending';
    endKind = kind;
    endTimer = END_DELAY;
    input.setActive(false);
    stopWarnings();
  }

  async function victory(): Promise<void> {
    phase = 'ending';
    input.setActive(false);
    stopWarnings();
    audio.stopLoop('engine');
    audio.playBgm('victory');
    const s = world.hud();
    await showBanner(host, 'MISSION COMPLETE', 2500);
    finish({
      kind: 'won',
      score: world.score,
      time: world.time,
      retries: world.retries,
      hpRatio: s.hp / s.maxHp,
      protectedHpRatio: s.protected ? s.protected.hp / s.protected.max : null,
    });
  }

  async function pause(kind: OverlayKind): Promise<void> {
    if (phase === 'done' || phase === 'paused') return;
    if (kind === 'pause' && phase !== 'running') return;
    phase = 'paused';
    input.setActive(false);
    stopWarnings();
    audio.suspend();
    for (;;) {
      const choice = await showOverlay(host, kind, { escResumes: !input.usesMouseFlight });
      if (phase !== 'paused') return; // finished meanwhile
      if (choice === 'settings') {
        settings = await ctx.onSettings();
        applySettings();
        continue;
      }
      if (choice === 'withdraw') return finish({ kind: 'withdraw' });
      if (choice === 'restart') return finish({ kind: 'restart' });
      if (choice === 'checkpoint') {
        world.restoreCheckpoint();
        radio.clear();
        lockTarget = null;
        locked = false;
        audio.startLoop('engine');
      }
      break;
    }
    audio.resume();
    last = performance.now();
    phase = 'running';
    input.setActive(true);
    input.requestPointerLock(); // inside the 再開 click, so the browser allows it
    if (isTouchPortrait()) void pause('pause');
  }

  function applySettings(): void {
    audio.setVolumes(settings.bgmVolume, settings.sfxVolume);
    world.setAssists(resolveAssists(settings, difficulty));
    input.dispose();
    input = makeInput();
    input.setActive(phase === 'running');
    quality = makeQuality();
    renderer.applyQuality(quality.current);
  }

  const onVisibility = () => {
    if (document.hidden) {
      if (phase === 'running') void pause('pause');
      audio.suspend();
    } else if (phase === 'running' || phase === 'ending') {
      audio.resume();
    }
  };
  const onPointerLock = () => {
    if (document.pointerLockElement === host) {
      hadPointerLock = true;
    } else if (hadPointerLock) {
      hadPointerLock = false;
      if (phase === 'running') void pause('pause');
    }
  };
  const onBlur = () => {
    if (phase === 'running') void pause('pause'); // another window took focus (Alt+Tab, a second monitor)
  };
  const onResize = () => {
    renderer.resize(canvas.clientWidth || innerWidth, canvas.clientHeight || innerHeight);
    if (phase === 'running' && isTouchPortrait()) void pause('pause');
  };
  document.addEventListener('visibilitychange', onVisibility);
  document.addEventListener('pointerlockchange', onPointerLock);
  addEventListener('resize', onResize);
  addEventListener('blur', onBlur);

  function finish(o: BattleOutcome): void {
    if (phase === 'done') return;
    phase = 'done';
    cancelAnimationFrame(raf);
    document.removeEventListener('visibilitychange', onVisibility);
    document.removeEventListener('pointerlockchange', onPointerLock);
    removeEventListener('resize', onResize);
    removeEventListener('blur', onBlur);
    input.dispose();
    hud.dispose();
    renderer.dispose();
    host.remove();
    stopWarnings();
    audio.stopLoop('engine');
    if (o.kind !== 'won') audio.stopBgm();
    audio.resume();
    resolveOutcome(o);
  }

  onResize();
  input.requestPointerLock();
  raf = requestAnimationFrame(frame);
  return outcome;
}
