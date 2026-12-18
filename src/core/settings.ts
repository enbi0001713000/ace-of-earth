import type { Difficulty } from './types';

export type AssistSetting = 'auto' | 'on' | 'off';

export interface Settings {
  bgmVolume: number;
  sfxVolume: number;
  stickSensitivity: number;
  invertY: boolean;
  pcControl: 'keyboard' | 'mouse';
  assist: { aim: AssistSetting; autoLevel: AssistSetting; collision: AssistSetting };
  quality: 'auto' | 'high' | 'medium' | 'low';
  autoSpeed: 'slow' | 'normal' | 'fast';
  defaultView: 'cockpit' | 'third';
}

export interface Assists {
  aim: boolean;
  autoLevel: boolean;
  collision: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  bgmVolume: 0.6,
  sfxVolume: 0.8,
  stickSensitivity: 1.0,
  invertY: false,
  pcControl: 'keyboard',
  assist: { aim: 'auto', autoLevel: 'auto', collision: 'auto' },
  quality: 'auto',
  autoSpeed: 'normal',
  defaultView: 'cockpit',
};

/** Design doc 6.7: easy turns all assists on, normal/hard keep only collision avoidance. */
function difficultyDefault(d: Difficulty): Assists {
  return d === 'easy' ? { aim: true, autoLevel: true, collision: true } : { aim: false, autoLevel: false, collision: true };
}

export function resolveAssists(s: Settings, d: Difficulty): Assists {
  const def = difficultyDefault(d);
  const pick = (v: AssistSetting, fallback: boolean) => (v === 'auto' ? fallback : v === 'on');
  return {
    aim: pick(s.assist.aim, def.aim),
    autoLevel: pick(s.assist.autoLevel, def.autoLevel),
    collision: pick(s.assist.collision, def.collision),
  };
}

/** Fills missing or malformed fields from defaults (used when loading old saves). */
export function mergeSettings(raw: unknown): Settings {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Partial<Settings>;
  const assist = (typeof r.assist === 'object' && r.assist !== null ? r.assist : {}) as Partial<Settings['assist']>;
  return { ...DEFAULT_SETTINGS, ...r, assist: { ...DEFAULT_SETTINGS.assist, ...assist } };
}
