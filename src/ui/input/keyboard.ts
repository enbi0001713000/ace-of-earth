import type { FlightInput } from '../../game/input';

const any = (keys: ReadonlySet<string>, codes: string[]) => codes.some((c) => keys.has(c));

/** Held-key flight controls (design doc 6.6). One-shot keys are handled by InputManager. */
export function keyboardInput(keys: ReadonlySet<string>): Pick<FlightInput, 'pitch' | 'turn' | 'throttle' | 'lookX' | 'gun'> {
  const axis = (pos: string[], neg: string[]) => (any(keys, pos) ? 1 : 0) - (any(keys, neg) ? 1 : 0);
  const throttle = axis(['ShiftLeft', 'ShiftRight'], ['ControlLeft', 'ControlRight']) as -1 | 0 | 1;
  return {
    pitch: axis(['KeyW', 'ArrowUp'], ['KeyS', 'ArrowDown']),
    turn: axis(['KeyD', 'ArrowRight'], ['KeyA', 'ArrowLeft']),
    throttle,
    lookX: axis(['KeyE'], ['KeyQ']),
    gun: any(keys, ['Space', 'KeyJ']),
  };
}
