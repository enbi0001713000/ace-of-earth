import type { CharacterId } from './types';

export type Trigger =
  | { type: 'wave'; wave: number }
  | { type: 'boss' }
  | { type: 'hp'; target: 'player' | 'protected'; below: number }
  | { type: 'time'; at: number };

export interface Line {
  speaker: CharacterId;
  text: string;
}

export interface Script {
  pre: Line[];
  post: Line[];
  radio: { trigger: Trigger; lines: Line[] }[];
}

export class ScriptError extends Error {
  constructor(message: string, readonly line: number) {
    super(`script line ${line}: ${message}`);
    this.name = 'ScriptError';
  }
}

function parseTrigger(spec: string, line: number): Trigger {
  let m: RegExpMatchArray | null;
  if ((m = spec.match(/^wave\s*(\d+)$/))) return { type: 'wave', wave: Number(m[1]) };
  if (spec === 'boss') return { type: 'boss' };
  if ((m = spec.match(/^hp\s+(player|protected)\s+(\d+(?:\.\d+)?)$/))) {
    return { type: 'hp', target: m[1] as 'player' | 'protected', below: Number(m[2]) / 100 };
  }
  if ((m = spec.match(/^time\s+(\d+(?:\.\d+)?)$/))) return { type: 'time', at: Number(m[1]) };
  throw new ScriptError(`unknown radio heading "[radio ${spec}]"`, line);
}

/** Parses the plain-text script format described in design doc 6.15. */
export function parseScript(src: string, aliases: Record<string, CharacterId>): Script {
  const out: Script = { pre: [], post: [], radio: [] };
  let target: Line[] | null = null;
  src.split(/\r?\n/).forEach((raw, i) => {
    const lineNo = i + 1;
    const text = raw.trim();
    if (text === '' || text.startsWith('#')) return;
    if (text.startsWith('[')) {
      const m = text.match(/^\[(.+)\]$/);
      const head = m?.[1].trim() ?? '';
      if (head === 'pre') target = out.pre;
      else if (head === 'post') target = out.post;
      else if (head.startsWith('radio ')) {
        const entry = { trigger: parseTrigger(head.slice(6).trim(), lineNo), lines: [] as Line[] };
        out.radio.push(entry);
        target = entry.lines;
      } else throw new ScriptError(`unknown heading "${text}"`, lineNo);
      return;
    }
    if (!target) throw new ScriptError('dialogue before any heading', lineNo);
    const m = text.match(/^([^:：]+)[:：](.*)$/);
    if (!m) throw new ScriptError('expected "名前: セリフ"', lineNo);
    const name = m[1].trim();
    const speaker = aliases[name];
    if (!speaker) throw new ScriptError(`unknown speaker "${name}"`, lineNo);
    const said = m[2].trim();
    if (said === '') throw new ScriptError('empty line', lineNo);
    (target as Line[]).push({ speaker, text: said });
  });
  return out;
}
