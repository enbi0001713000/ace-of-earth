import { mergeSettings, DEFAULT_SETTINGS, type Settings } from './settings';
import type { AircraftId, Difficulty, Rank } from './types';

export interface StageRecord {
  bestRank: Rank;
  bestScore: number;
  bestTime: number;
}

export interface SaveData {
  version: 1;
  records: Record<string, Partial<Record<Difficulty, StageRecord>>>;
  unlockedAircraft: AircraftId[];
  settings: Settings;
  seenDialogue: string[];
}

export interface KeyValueStore {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}

export const SAVE_KEY = 'ace-of-earth/save';
export const CURRENT_VERSION = 1;
const CORRUPT_PREFIX = 'ace-of-earth/save-corrupt-';

/** Migrations keyed by the version they upgrade from. Phase 3 adds entries here. */
export const MIGRATIONS: Record<number, (o: any) => any> = {};

export function createDefaultSave(): SaveData {
  return {
    version: 1,
    records: {},
    unlockedAircraft: ['EF-01'],
    settings: structuredClone(DEFAULT_SETTINGS),
    seenDialogue: [],
  };
}

export function migrateWith(raw: unknown, migrations: Record<number, (o: any) => any>, current: number): SaveData {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new Error('save: not an object');
  let o: any = raw;
  if (typeof o.version !== 'number') throw new Error('save: missing version');
  while (o.version < current) {
    const step = migrations[o.version];
    if (!step) throw new Error(`save: no migration from version ${o.version}`);
    o = step(o);
  }
  if (o.version !== current) throw new Error(`save: unsupported version ${o.version}`);
  const base = createDefaultSave();
  const unlocked: AircraftId[] = Array.isArray(o.unlockedAircraft) ? o.unlockedAircraft : base.unlockedAircraft;
  return {
    version: 1,
    records: typeof o.records === 'object' && o.records !== null ? o.records : {},
    unlockedAircraft: unlocked.includes('EF-01') ? unlocked : ['EF-01', ...unlocked],
    settings: mergeSettings(o.settings),
    seenDialogue: Array.isArray(o.seenDialogue) ? o.seenDialogue : [],
  };
}

/** Never throws: corrupt or unreadable data is backed up and replaced by a fresh save. */
export function loadSave(store: KeyValueStore): SaveData {
  let text: string | null;
  try {
    text = store.getItem(SAVE_KEY);
  } catch (e) {
    console.warn('ace-of-earth: storage unavailable, starting fresh', e);
    return createDefaultSave();
  }
  if (text === null) return createDefaultSave();
  try {
    return migrateWith(JSON.parse(text), MIGRATIONS, CURRENT_VERSION);
  } catch (e) {
    console.warn('ace-of-earth: save data unreadable, starting fresh', e);
    try {
      store.setItem(`${CORRUPT_PREFIX}${Date.now()}`, text);
    } catch {
      /* backup is best effort */
    }
    return createDefaultSave();
  }
}

const warnedStores = new WeakSet<KeyValueStore>();

/** Returns false (and warns once per store) when storage refuses the write; never throws. */
export function writeSave(store: KeyValueStore, data: SaveData): boolean {
  try {
    store.setItem(SAVE_KEY, JSON.stringify(data));
    return true;
  } catch (e) {
    if (!warnedStores.has(store)) {
      warnedStores.add(store);
      console.warn('ace-of-earth: progress cannot be saved on this browser', e);
    }
    return false;
  }
}
