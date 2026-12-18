import { describe, expect, test } from 'vitest';
import { autoAdvanceMs, dialogueKey } from '../../../src/ui/screens/dialogue';

describe('dialogue timing', () => {
  test('auto advance waits per character plus a pause (design doc 6.17 / plan Task 16)', () => {
    expect(autoAdvanceMs('あいう', 'slow')).toBe(3 * 80 + 1500);
    expect(autoAdvanceMs('あいう', 'normal')).toBe(3 * 50 + 1000);
    expect(autoAdvanceMs('あいう', 'fast')).toBe(3 * 25 + 600);
  });

  test('counts characters, not UTF-16 units', () => {
    expect(autoAdvanceMs('𠮷', 'fast')).toBe(25 + 600);
  });

  test('seenDialogue keys look like "<stageNo>:pre"', () => {
    expect(dialogueKey(3, 'pre')).toBe('3:pre');
    expect(dialogueKey(1, 'post')).toBe('1:post');
  });
});
