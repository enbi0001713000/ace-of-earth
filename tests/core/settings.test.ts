import { expect, test } from 'vitest';
import { DEFAULT_SETTINGS, resolveAssists } from '../../src/core/settings';

test('auto assists turn everything on for easy', () => {
  expect(resolveAssists(DEFAULT_SETTINGS, 'easy')).toEqual({ aim: true, autoLevel: true, collision: true });
});

test('auto assists keep only collision avoidance on for normal and hard', () => {
  expect(resolveAssists(DEFAULT_SETTINGS, 'normal')).toEqual({ aim: false, autoLevel: false, collision: true });
  expect(resolveAssists(DEFAULT_SETTINGS, 'hard')).toEqual({ aim: false, autoLevel: false, collision: true });
});

test('explicit on/off overrides the difficulty default', () => {
  const s = { ...DEFAULT_SETTINGS, assist: { aim: 'off', autoLevel: 'on', collision: 'auto' } as const };
  expect(resolveAssists(s, 'easy')).toEqual({ aim: false, autoLevel: true, collision: true });
  expect(resolveAssists(s, 'hard')).toEqual({ aim: false, autoLevel: true, collision: true });
});
