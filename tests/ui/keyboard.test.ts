import { describe, expect, test } from 'vitest';
import { keyboardInput } from '../../src/ui/input/keyboard';

describe('keyboardInput', () => {
  test('W D Shift Space', () => {
    expect(keyboardInput(new Set(['KeyW', 'KeyD', 'ShiftLeft', 'Space']))).toEqual({ pitch: 1, turn: 1, throttle: 1, gun: true, lookX: 0 });
  });

  test('arrows, Ctrl, Q and J', () => {
    expect(keyboardInput(new Set(['ArrowDown', 'ArrowLeft', 'ControlRight', 'KeyQ', 'KeyJ']))).toEqual({ pitch: -1, turn: -1, throttle: -1, gun: true, lookX: -1 });
  });

  test('nothing held is neutral and opposite keys cancel', () => {
    expect(keyboardInput(new Set())).toEqual({ pitch: 0, turn: 0, throttle: 0, gun: false, lookX: 0 });
    expect(keyboardInput(new Set(['KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyE', 'KeyQ']))).toMatchObject({ pitch: 0, turn: 0, lookX: 0 });
  });
});
