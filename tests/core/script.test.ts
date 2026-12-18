import { describe, expect, test } from 'vitest';
import { ScriptError, parseScript } from '../../src/core/script';
import { SCRIPTS, STAGES } from '../../src/data';

const aliases = { 隼人: 'hayato', 澪: 'mio', 橘: 'tachibana', ひかり: 'hikari' } as const;

const sample = `# comment line
[pre]
橘: ファルコン、出撃だ。
隼人：了解。

[radio wave2]
ひかり: 第2波、接近中！
[post]
澪: お疲れさま。
`;

describe('parseScript', () => {
  test('parses sections, half- and full-width colons, and skips comments', () => {
    expect(parseScript(sample, aliases)).toEqual({
      pre: [
        { speaker: 'tachibana', text: 'ファルコン、出撃だ。' },
        { speaker: 'hayato', text: '了解。' },
      ],
      radio: [{ trigger: { type: 'wave', wave: 2 }, lines: [{ speaker: 'hikari', text: '第2波、接近中！' }] }],
      post: [{ speaker: 'mio', text: 'お疲れさま。' }],
    });
  });

  test('parses every radio trigger form', () => {
    const src = '[radio boss]\n澪: a\n[radio hp protected 50]\n澪: b\n[radio hp player 30]\n澪: c\n[radio time 90]\n澪: d\n';
    expect(parseScript(src, aliases).radio.map((r) => r.trigger)).toEqual([
      { type: 'boss' },
      { type: 'hp', target: 'protected', below: 0.5 },
      { type: 'hp', target: 'player', below: 0.3 },
      { type: 'time', at: 90 },
    ]);
  });

  test('an unknown speaker reports its line number', () => {
    const src = '[pre]\n隼人: 行くぞ。\nゼロ: 誰だ？\n';
    try {
      parseScript(src, aliases);
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ScriptError);
      expect((e as ScriptError).line).toBe(3);
    }
  });

  test('text before any heading is an error on that line', () => {
    expect(() => parseScript('\n隼人: 早すぎた。\n', aliases)).toThrow(ScriptError);
  });

  test('an unknown heading is an error', () => {
    expect(() => parseScript('[radio sometimes]\n隼人: ?\n', aliases)).toThrow(/heading/);
  });
});

describe('shipped scripts for stages 1-3', () => {
  test.each([1, 2, 3])('stage %i parses with line counts within the design ranges', (no) => {
    const s = SCRIPTS[no];
    const waves = STAGES.find((st) => st.no === no)!.waves.length;
    expect(s.pre.length).toBeGreaterThanOrEqual(8);
    expect(s.pre.length).toBeLessThanOrEqual(15);
    expect(s.post.length).toBeGreaterThanOrEqual(5);
    expect(s.post.length).toBeLessThanOrEqual(10);
    const radioLines = s.radio.reduce((n, r) => n + r.lines.length, 0);
    expect(radioLines).toBeGreaterThanOrEqual(3);
    expect(radioLines).toBeLessThanOrEqual(8);
    for (const r of s.radio) if (r.trigger.type === 'wave') expect(r.trigger.wave).toBeLessThanOrEqual(waves);
    expect([...s.pre, ...s.post, ...s.radio.flatMap((r) => r.lines)].some((l) => l.speaker === 'weiss')).toBe(false);
  });
});
