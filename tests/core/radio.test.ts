import { expect, test } from 'vitest';
import { RadioScheduler } from '../../src/core/radio';

const L = (text: string) => [{ speaker: 'hikari' as const, text }];

test('a wave entry fires once even if the event repeats', () => {
  const r = new RadioScheduler([{ trigger: { type: 'wave', wave: 2 }, lines: L('wave2') }]);
  expect(r.onEvent({ type: 'wave', wave: 1 })).toEqual([]);
  expect(r.onEvent({ type: 'wave', wave: 2 })).toEqual([L('wave2')]);
  expect(r.onEvent({ type: 'wave', wave: 2 })).toEqual([]);
});

test('an hp entry fires the first time the ratio drops below its threshold', () => {
  const r = new RadioScheduler([{ trigger: { type: 'hp', target: 'protected', below: 0.5 }, lines: L('hp') }]);
  expect(r.onEvent({ type: 'hp', target: 'protected', ratio: 0.6 })).toEqual([]);
  expect(r.onEvent({ type: 'hp', target: 'player', ratio: 0.1 })).toEqual([]);
  expect(r.onEvent({ type: 'hp', target: 'protected', ratio: 0.4 })).toEqual([L('hp')]);
  expect(r.onEvent({ type: 'hp', target: 'protected', ratio: 0.3 })).toEqual([]);
});

test('time and boss entries fire once when reached', () => {
  const r = new RadioScheduler([
    { trigger: { type: 'time', at: 90 }, lines: L('time') },
    { trigger: { type: 'boss' }, lines: L('boss') },
  ]);
  expect(r.onEvent({ type: 'time', t: 89.9 })).toEqual([]);
  expect(r.onEvent({ type: 'time', t: 90 })).toEqual([L('time')]);
  expect(r.onEvent({ type: 'time', t: 120 })).toEqual([]);
  expect(r.onEvent({ type: 'boss' })).toEqual([L('boss')]);
  expect(r.onEvent({ type: 'boss' })).toEqual([]);
});
