import aircraft from './aircraft.json';
import characters from './characters.json';
import difficulty from './difficulty.json';
import enemies from './enemies.json';
import tuning from './tuning.json';
import stage01 from './stages/stage01.json';
import stage02 from './stages/stage02.json';
import stage03 from './stages/stage03.json';
import { validateStage } from '../core/stageSchema';
import type {
  AircraftDef,
  CharacterDef,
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
