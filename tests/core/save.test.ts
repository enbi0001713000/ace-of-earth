import { afterEach, describe, expect, test, vi } from 'vitest';
import {
  SAVE_KEY,
  createDefaultSave,
  loadSave,
  migrateWith,
  writeSave,
  type KeyValueStore,
} from '../../src/core/save';

function memoryStore(): KeyValueStore & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v) };
}

afterEach(() => vi.restoreAllMocks());

describe('save round trip and recovery', () => {
  test('a written save loads back unchanged', () => {
    const store = memoryStore();
    const data = createDefaultSave();
    data.records['1'] = { normal: { bestRank: 'A', bestScore: 1700, bestTime: 190 } };
    data.seenDialogue.push('1:pre');
    expect(writeSave(store, data)).toBe(true);
    expect(loadSave(store)).toEqual(data);
  });

  test('an empty store loads the default save', () => {
    expect(loadSave(memoryStore())).toEqual(createDefaultSave());
    expect(createDefaultSave().unlockedAircraft).toEqual(['EF-01']);
  });

  test('unparseable JSON is backed up and the default save is returned', () => {
    const store = memoryStore();
    store.map.set(SAVE_KEY, '{not json');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(loadSave(store)).toEqual(createDefaultSave());
    const backups = [...store.map.entries()].filter(([k]) => k.startsWith('ace-of-earth/save-corrupt-'));
    expect(backups).toHaveLength(1);
    expect(backups[0][1]).toBe('{not json');
  });

  test('an unknown future version falls back to the default save', () => {
    const store = memoryStore();
    store.map.set(SAVE_KEY, JSON.stringify({ version: 99, records: {} }));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(loadSave(store)).toEqual(createDefaultSave());
  });

  test('a store whose getItem throws still yields the default save', () => {
    const store: KeyValueStore = { getItem: () => { throw new Error('SecurityError'); }, setItem: () => {} };
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(loadSave(store)).toEqual(createDefaultSave());
  });

  test('missing settings fields are filled from defaults', () => {
    const store = memoryStore();
    store.map.set(SAVE_KEY, JSON.stringify({ version: 1, records: {}, unlockedAircraft: ['EF-01'], seenDialogue: [], settings: { bgmVolume: 0.2 } }));
    const loaded = loadSave(store);
    expect(loaded.settings.bgmVolume).toBe(0.2);
    expect(loaded.settings).toEqual({ ...createDefaultSave().settings, bgmVolume: 0.2 });
  });
});

describe('migrateWith', () => {
  test('applies migrations in order up to the current version', () => {
    const out = migrateWith(
      { version: 0, foo: 1 },
      { 0: (o) => ({ ...o, version: 1, records: {}, unlockedAircraft: ['EF-01'], seenDialogue: [] }) },
      1,
    );
    expect(out.version).toBe(1);
    expect(out.settings).toEqual(createDefaultSave().settings);
  });

  test('rejects non-objects and versions with no migration path', () => {
    expect(() => migrateWith('hello', {}, 1)).toThrow();
    expect(() => migrateWith({ version: 0 }, {}, 1)).toThrow(/version/);
  });
});

describe('writeSave when storage is unavailable (Review Focus 5)', () => {
  test('returns false without throwing and warns only once per store', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const store: KeyValueStore = { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } };
    expect(writeSave(store, createDefaultSave())).toBe(false);
    expect(writeSave(store, createDefaultSave())).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
