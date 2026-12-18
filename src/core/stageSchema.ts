import {
  CHARACTER_IDS,
  ENEMY_KINDS,
  FORMATIONS,
  MISSION_TYPES,
  THEME_IDS,
  type StageDef,
} from './types';

type Obj = Record<string, unknown>;

function fail(path: string, msg: string): never {
  throw new Error(`stage: ${path} ${msg}`);
}

function isObj(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function num(o: Obj, key: string, path: string, min = -Infinity, max = Infinity): number {
  const v = o[key];
  if (typeof v !== 'number' || !Number.isFinite(v)) fail(`${path}.${key}`, 'must be a number');
  if (v < min || v > max) fail(`${path}.${key}`, `must be within ${min}..${max} (got ${v})`);
  return v;
}

function oneOf<T extends string>(o: Obj, key: string, path: string, allowed: readonly T[]): T {
  const v = o[key];
  if (typeof v !== 'string' || !(allowed as readonly string[]).includes(v)) {
    fail(`${path}.${key}`, `must be one of ${allowed.join(', ')} (got ${JSON.stringify(v)})`);
  }
  return v as T;
}

function vec3(v: unknown, path: string): void {
  if (!Array.isArray(v) || v.length !== 3 || !v.every((n) => typeof n === 'number' && Number.isFinite(n))) {
    fail(path, 'must be [x, y, z]');
  }
}

/** Checks a raw stage JSON object and returns it typed, or throws an Error naming the bad field. */
export function validateStage(raw: unknown): StageDef {
  if (!isObj(raw)) fail('', 'must be an object');
  const no = num(raw, 'no', 'stage', 1, 15);
  const p = `stage${no}`;
  if (typeof raw.title !== 'string' || raw.title === '') fail(`${p}.title`, 'must be a non-empty string');
  const mission = oneOf(raw, 'mission', p, MISSION_TYPES);
  oneOf(raw, 'theme', p, THEME_IDS);
  if (!Array.isArray(raw.wingmen) || !raw.wingmen.every((w) => (CHARACTER_IDS as readonly unknown[]).includes(w))) {
    fail(`${p}.wingmen`, 'must list known character ids');
  }
  num(raw, 'parTime', p, 30, 900);
  num(raw, 'targetScore', p, 1);
  num(raw, 'enemyFireInterval', p, 1.5, 2.6);
  num(raw, 'enemyStatMul', p, 0.5, 3);

  if (!Array.isArray(raw.waves) || raw.waves.length === 0) fail(`${p}.waves`, 'must be a non-empty array');
  raw.waves.forEach((w, wi) => {
    const wp = `${p}.waves[${wi}]`;
    if (!isObj(w)) fail(wp, 'must be an object');
    if (w.startsAfter !== undefined) num(w, 'startsAfter', wp, 0);
    if (!Array.isArray(w.groups) || w.groups.length === 0) fail(`${wp}.groups`, 'must be a non-empty array');
    w.groups.forEach((g, gi) => {
      const gp = `${wp}.groups[${gi}]`;
      if (!isObj(g)) fail(gp, 'must be an object');
      oneOf(g, 'kind', gp, ENEMY_KINDS);
      num(g, 'count', gp, 1, 30);
      vec3(g.position, `${gp}.position`);
      oneOf(g, 'formation', gp, FORMATIONS);
      if (g.delay !== undefined) num(g, 'delay', gp, 0);
      if (g.target !== undefined) oneOf(g, 'target', gp, ['player', 'protected'] as const);
    });
  });

  const needsProtected = mission === 'defense' || mission === 'escort';
  if (needsProtected) num(raw, 'protectedHp', p, 600, 1000);
  else if (raw.protectedHp !== undefined) fail(`${p}.protectedHp`, `is only for defense/escort`);

  if (mission === 'defense') {
    if (!isObj(raw.facility)) fail(`${p}.facility`, 'is required for defense');
    vec3(raw.facility.position, `${p}.facility.position`);
    num(raw.facility, 'radius', `${p}.facility`, 1);
  }
  if (mission === 'escort') {
    if (!Array.isArray(raw.escortPath) || raw.escortPath.length < 2) fail(`${p}.escortPath`, 'needs at least 2 points');
    raw.escortPath.forEach((pt, i) => vec3(pt, `${p}.escortPath[${i}]`));
    num(raw, 'escortSpeed', p, 1);
  }
  return raw as unknown as StageDef;
}
