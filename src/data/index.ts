import aircraft from './aircraft.json';
import characters from './characters.json';
import difficulty from './difficulty.json';
import enemies from './enemies.json';
import tuning from './tuning.json';
import stage01 from './stages/stage01.json';
import stage02 from './stages/stage02.json';
import stage03 from './stages/stage03.json';
import { validateStage } from '../core/stageSchema';
import { parseScript, type Script } from '../core/script';
import script01 from './script/stage01.txt?raw';
import script02 from './script/stage02.txt?raw';
import script03 from './script/stage03.txt?raw';
import type {
  AircraftDef,
  CharacterDef,
  CharacterId,
  Difficulty,
  DifficultyMul,
  EnemyDef,
  EnemyKind,
  StageDef,
} from '../core/types';

export const AIRCRAFT = aircraft as AircraftDef[];
export const CHARACTERS = characters as CharacterDef[];
export const ENEMIES = enemies as Record<EnemyKind, EnemyDef>;
export const DIFFICULTY = difficulty as Record<Difficulty, DifficultyMul>;
export const TUNING = tuning;
export type Tuning = typeof tuning;
export const STAGES: StageDef[] = [stage01, stage02, stage03].map(validateStage);

/** Script speaker names (alias) → character id. */
export const SPEAKER_ALIASES: Record<string, CharacterId> = Object.fromEntries(CHARACTERS.map((c) => [c.alias, c.id]));
export const SCRIPTS: Record<number, Script> = {
  1: parseScript(script01, SPEAKER_ALIASES),
  2: parseScript(script02, SPEAKER_ALIASES),
  3: parseScript(script03, SPEAKER_ALIASES),
};
