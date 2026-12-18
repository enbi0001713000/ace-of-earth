import { DIFFICULTY, TUNING } from '../data';
import type { Difficulty, EnemyDef, StageDef } from './types';

export interface EffectiveEnemy {
  hp: number;
  gunDamage: number;
  missileDamage: number;
  bombDamage: number;
  fireInterval: number;
  missileInterval: number;
}

/** Enemy stats after the stage progression multiplier and the difficulty multipliers (design doc 6.8). */
export function effectiveEnemy(def: EnemyDef, stage: StageDef, diff: Difficulty): EffectiveEnemy {
  const mul = DIFFICULTY[diff];
  const dmg = stage.enemyStatMul * mul.enemyDamage;
  return {
    hp: def.hp * stage.enemyStatMul * mul.enemyHp,
    gunDamage: def.gunDamage * dmg,
    missileDamage: def.missileDamage * dmg,
    bombDamage: def.bombDamage * dmg,
    fireInterval: stage.enemyFireInterval * mul.fireInterval,
    missileInterval: TUNING.enemy.baseMissileInterval / mul.missileFreq,
  };
}
