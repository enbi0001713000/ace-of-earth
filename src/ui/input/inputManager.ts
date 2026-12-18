import type { Settings } from '../../core/settings';
import type { FlightState } from '../../game/flight';
import { NEUTRAL_INPUT, type FlightInput } from '../../game/input';
import { keyboardInput } from './keyboard';
import { MouseFlight } from './mouseFlight';
import { TouchControls } from './touchControls';
import { TouchRouter } from './touchRouter';

const clamp1 = (v: number) => Math.max(-1, Math.min(1, v));
const LOOK_RETURN = 4; // per second, look returns to centre when released

/** Turns touch, keyboard and mouse into one FlightInput per frame. */
export class InputManager {
  onPause: () => void = () => {};
  onView: () => void = () => {};

  private readonly cleanup: (() => void)[] = [];
  private touch: { controls: TouchControls; router: TouchRouter } | null = null;
  private readonly keys = new Set<string>();
  private readonly mouse = new MouseFlight();
  private mouseGun = false;
  private missileQueued = false;
  private flareQueued = false;
  private look = { x: 0, y: 0 };
  private lastRead = performance.now();
  /** False while a menu is over the battle: clicks and keys then belong to the menu. */
  private active = true;

  constructor(
    private readonly root: HTMLElement,
    private readonly settings: Settings,
    private readonly mode: 'touch' | 'pc',
  ) {
    if (mode === 'touch') this.setupTouch();
    else this.setupPc();
    this.listen(window, 'blur', () => this.releaseAll());
  }

  get usesMouseFlight(): boolean {
    return this.mode === 'pc' && this.settings.pcControl === 'mouse';
  }

  get touchControls(): TouchControls | null {
    return this.touch?.controls ?? null;
  }

  /**
   * Turns battle input on or off. Off (a pause/downed menu or a banner is up): held inputs are
   * dropped, clicks no longer fire or grab the pointer, keys are left alone for the menu, and the
   * pointer lock is let go so the menu can be clicked.
   */
  setActive(on: boolean): void {
    this.active = on;
    if (on) return;
    this.releaseAll();
    this.releasePointerLock();
  }

  /** Lets go of the pointer lock, if this battle holds it. */
  releasePointerLock(): void {
    if (document.pointerLockElement === this.root) document.exitPointerLock();
  }

  /** Asks for pointer lock (mouse flight); must be called from a user gesture. */
  requestPointerLock(): void {
    if (this.usesMouseFlight && document.pointerLockElement !== this.root) {
      try {
        const r = this.root.requestPointerLock() as unknown;
        if (r instanceof Promise) r.catch(() => undefined);
      } catch {
        /* not available: keyboard still works */
      }
    }
  }

  read(state: FlightState): FlightInput {
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.lastRead) / 1000);
    this.lastRead = now;
    const input: FlightInput = { ...NEUTRAL_INPUT };
    let lookTarget: { x: number; y: number } | null = null;

    if (this.touch) {
      const s = this.touch.router.state();
      this.touch.controls.setHeld(s.held);
      this.touch.controls.showStick('leftStick', this.touch.router.stickFinger('leftStick'), this.touch.router.radius);
      this.touch.controls.showStick('lookStick', this.touch.router.stickFinger('lookStick'), this.touch.router.radius);
      if (s.left) {
        input.pitch = s.left.y;
        input.turn = s.left.x;
      }
      lookTarget = s.look;
      input.throttle = s.held.has('accel') ? 1 : s.held.has('decel') ? -1 : 0;
      input.gun = s.held.has('gun');
      input.missile = s.pressed.has('missile');
      input.flare = s.pressed.has('flare');
      if (s.pressed.has('view')) this.onView();
      if (s.pressed.has('pause')) this.onPause();
    } else {
      const k = keyboardInput(this.keys);
      input.pitch = k.pitch;
      input.turn = k.turn;
      if (this.usesMouseFlight) {
        const m = this.mouse.steer(state);
        if (k.pitch === 0) input.pitch = m.pitch;
        if (k.turn === 0) input.turn = m.turn;
      }
      input.throttle = k.throttle;
      input.gun = k.gun || this.mouseGun;
      if (k.lookX !== 0) lookTarget = { x: k.lookX, y: 0 };
      input.missile = this.missileQueued;
      input.flare = this.flareQueued;
      this.missileQueued = this.flareQueued = false;
    }

    // Look snaps to the stick while held and eases back to centre when released.
    if (lookTarget) this.look = { ...lookTarget };
    else {
      const k = Math.exp(-LOOK_RETURN * dt);
      this.look = { x: Math.abs(this.look.x * k) < 0.01 ? 0 : this.look.x * k, y: Math.abs(this.look.y * k) < 0.01 ? 0 : this.look.y * k };
    }
    input.lookX = this.look.x;
    input.lookY = this.look.y;

    const sens = this.settings.stickSensitivity;
    input.pitch = clamp1(input.pitch * sens * (this.settings.invertY ? -1 : 1));
    input.turn = clamp1(input.turn * sens);
    return input;
  }

  /** Drops every held input, e.g. when pausing or when the window loses focus. */
  releaseAll(): void {
    this.keys.clear();
    this.mouseGun = false;
    this.missileQueued = this.flareQueued = false;
    this.touch?.router.clear();
    this.mouse.reset();
  }

  dispose(): void {
    for (const c of this.cleanup) c();
    this.cleanup.length = 0;
    this.touch?.controls.dispose();
    this.releasePointerLock();
  }

  private listen<K extends keyof WindowEventMap>(target: Window, type: K, fn: (e: WindowEventMap[K]) => void): void;
  private listen<K extends keyof HTMLElementEventMap>(target: HTMLElement, type: K, fn: (e: HTMLElementEventMap[K]) => void): void;
  private listen<K extends keyof DocumentEventMap>(target: Document, type: K, fn: (e: DocumentEventMap[K]) => void): void;
  private listen(target: EventTarget, type: string, fn: (e: Event) => void): void {
    const opts: AddEventListenerOptions = { passive: false };
    target.addEventListener(type, fn, opts);
    this.cleanup.push(() => target.removeEventListener(type, fn, opts));
  }

  private setupTouch(): void {
    const controls = new TouchControls(this.root);
    const router = new TouchRouter(
      (x, y) => controls.hitTest(x, y),
      () => window.innerWidth,
      () => window.innerHeight,
    );
    this.touch = { controls, router };
    const layer = controls.layer;
    this.listen(layer, 'pointerdown', (e) => {
      e.preventDefault();
      try {
        layer.setPointerCapture(e.pointerId);
      } catch {
        /* synthetic events */
      }
      router.down(e.pointerId, e.clientX, e.clientY);
    });
    this.listen(layer, 'pointermove', (e) => router.move(e.pointerId, e.clientX, e.clientY));
    this.listen(layer, 'pointerup', (e) => router.up(e.pointerId));
    this.listen(layer, 'pointercancel', (e) => router.cancel(e.pointerId));
    this.listen(layer, 'lostpointercapture', (e) => router.up(e.pointerId));
    this.listen(layer, 'contextmenu', (e) => e.preventDefault());
  }

  private setupPc(): void {
    this.listen(window, 'keydown', (e) => {
      if (!this.active) return;
      if (e.repeat) {
        if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
        return;
      }
      this.keys.add(e.code);
      switch (e.code) {
        case 'KeyF':
        case 'KeyK':
          this.missileQueued = true;
          break;
        case 'KeyX':
          this.flareQueued = true;
          break;
        case 'KeyC':
          this.onView();
          break;
        case 'Escape':
          this.onPause();
          break;
      }
      if (e.code === 'Space' || e.code.startsWith('Arrow') || e.code === 'Tab') e.preventDefault();
    });
    this.listen(window, 'keyup', (e) => this.keys.delete(e.code));
    this.listen(this.root, 'mousedown', (e) => {
      if (!this.active) return;
      if (e.button === 0) {
        this.mouseGun = true;
        this.requestPointerLock();
      } else if (e.button === 2) this.missileQueued = true;
    });
    this.listen(window, 'mouseup', (e) => {
      if (e.button === 0) this.mouseGun = false;
    });
    this.listen(this.root, 'contextmenu', (e) => e.preventDefault());
    this.listen(document, 'mousemove', (e) => this.mouse.onMove(e.movementX, e.movementY));
    this.listen(document, 'pointerlockchange', () => this.mouse.setLocked(document.pointerLockElement === this.root));
  }
}
