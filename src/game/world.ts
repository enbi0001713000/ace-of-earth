import { Euler, Quaternion, Vector3 } from 'three';
import { restoreState, type Checkpoint } from '../core/checkpoint';
import { effectiveEnemy, type EffectiveEnemy } from '../core/difficulty';
import type { Assists } from '../core/settings';
import type {
  AircraftDef,
  CharacterId,
  Difficulty,
  EnemyDef,
  EnemyKind,
  MissionType,
  SpawnGroup,
  StageDef,
} from '../core/types';
import { WaveDirector, type WaveEvent } from '../core/waves';
import { AIRCRAFT, ENEMIES, TUNING } from '../data';
import {
  bomberAi,
  createFighterMemory,
  fighterAi,
  steerToward,
  wingmanAi,
  type AiBody,
  type AiCommand,
  type FighterMemory,
} from './ai';
import { createFlightState, forwardOf, stepFlight, type FlightState } from './flight';
import { NEUTRAL_INPUT, type FlightInput } from './input';
import { evaluateMission, type MissionStatus } from './mission';
import {
  aimAssistDir,
  computeWarning,
  decoyMissiles,
  fireBullet,
  hardTurnEvade,
  stepFlare,
  stepMissile,
  tryFlare,
  updateLock,
  type Bullet,
  type FlareState,
  type LockState,
  type Missile,
  type Owner,
  type Warning,
} from './weapons';

export type EntityKind = EnemyKind | 'player' | 'wingman' | 'transport' | 'facility';

export interface Entity {
  id: number;
  kind: EntityKind;
  team: 'ally' | 'enemy';
  pos: Vector3;
  quat: Quaternion;
  hp: number;
  maxHp: number;
  radius: number;
  alive: boolean;
  characterId?: CharacterId;
}

export type WorldEvent =
  | { type: 'kill'; id: number; kind: EnemyKind; by: Owner; points: number; pos: Vector3 }
  | { type: 'playerHit'; damage: number }
  | { type: 'protectedHit'; damage: number }
  | { type: 'gun'; owner: Owner }
  | { type: 'missileLaunch'; owner: Owner }
  | { type: 'flare' }
  | { type: 'explosion'; pos: Vector3; size: number }
  | { type: 'groundHit' }
  | { type: 'waveStart'; index: number; boss: boolean }
  | { type: 'checkpoint' }
  | { type: 'playerDown' }
  | { type: 'missionEnd'; status: 'won' | 'lost' };

export interface HudState {
  hp: number;
  maxHp: number;
  missiles: number;
  flares: number;
  /** 0..1 progress toward the next flare charge. */
  flareRecharge: number;
  speed: number;
  altitude: number;
  lock: LockState;
  warning: Warning;
  incomingDir: Vector3 | null;
  objective: string;
  protected: { hp: number; max: number } | null;
  escortProgress: number | null;
  /** 1-based wave number for display; 0 before the first step. */
  wave: number;
  boundary: { warning: boolean; secondsLeft: number };
  enemiesLeft: number;
}

export interface WorldOptions {
  stage: StageDef;
  difficulty: Difficulty;
  aircraft: AircraftDef;
  assists: Assists;
  rng?: () => number;
  /** Debug/tuning only (`&god=1`): the player takes no damage. */
  god?: boolean;
}

interface Pilot {
  entity: Entity;
  flight: FlightState;
  ac: AircraftDef;
}

interface EnemyAgent extends Pilot {
  def: EnemyDef;
  fx: EffectiveEnemy;
  mem: FighterMemory;
  targetProtected: boolean;
  bombPhase: 'approach' | 'overshoot';
  gunCooldown: number;
}

interface WingmanAgent extends Pilot {
  index: number;
  gunCooldown: number;
}

const DT = 1 / 60;
const F = TUNING.flight;
const UP = new Vector3(0, 1, 0);
const START = new Vector3(0, 600, 3000);
const PLAYER_RADIUS = 10;
const WINGMAN_RADIUS = 10;
const TRANSPORT_RADIUS = 25;
const WINGMAN_OFFSET = 80;
/** The second wingman is given a player body shifted left so its "right rear" slot lands on the left. */
const WINGMAN_MIRROR_SHIFT = 140;
const WINGMAN_GUN_INTERVAL = 1 / 3;
const WINGMAN_GUN_DAMAGE = 4;
const FORMATION_SPACING = 60;
const BOMB_RADIUS = 250;
const BOMB_OVERSHOOT = 1500;
const BOMB_ALTITUDE = 400;
const TURRET_RANGE = 600;
const ENEMY_SPREAD = 0.025;
const ENEMY_LOCK_RANGE = 2000;
const ENEMY_LOCK_CONE = (15 * Math.PI) / 180;
const MISSILE_FUSE = 10;
const CHECKPOINT_BACKOFF = 2500;
const AI_ASSISTS: Assists = { aim: false, autoLevel: true, collision: true };

const OBJECTIVES: Record<MissionType, string> = {
  intercept: '敵編隊をすべて撃墜せよ',
  defense: '港湾施設を守り抜け',
  escort: '輸送機を目的地まで護衛せよ',
};

function headingToward(from: Vector3, to: Vector3): number {
  return Math.atan2(-(to.x - from.x), -(to.z - from.z));
}

function horizontalDir(from: Vector3, to: Vector3): Vector3 {
  const d = new Vector3(to.x - from.x, 0, to.z - from.z);
  return d.lengthSq() < 1e-9 ? new Vector3(0, 0, 1) : d.normalize();
}

function segmentHitsSphere(p0: Vector3, p1: Vector3, c: Vector3, r: number): boolean {
  const d = new Vector3().subVectors(p1, p0);
  const len2 = d.lengthSq();
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, new Vector3().subVectors(c, p0).dot(d) / len2));
  return p0.clone().addScaledVector(d, t).distanceToSquared(c) <= r * r;
}

function toInput(cmd: AiCommand): FlightInput {
  return { ...NEUTRAL_INPUT, pitch: cmd.pitch, turn: cmd.turn, throttle: cmd.throttle };
}

function resetFlight(f: FlightState, pos: Vector3, heading: number, ac: AircraftDef): void {
  const fresh = createFlightState(pos, heading, ac);
  f.position.copy(fresh.position);
  f.orientation.copy(fresh.orientation);
  f.speed = fresh.speed;
  f.bank = 0;
  f.outOfBoundsTime = 0;
  f.autoReturn = false;
  f.collisionPullUp = false;
}

export class World {
  readonly player: Entity;
  readonly flight: FlightState;
  readonly entities: Entity[] = [];
  readonly bullets: Bullet[] = [];
  readonly missiles: Missile[] = [];

  private readonly stage: StageDef;
  private readonly difficulty: Difficulty;
  readonly aircraft: AircraftDef;
  private assists: Assists;
  private readonly rng: () => number;
  private readonly waves: WaveDirector;
  private readonly terrain = (x: number, z: number) => this.terrainHeight(x, z);

  private nextId = 1;
  private readonly enemies = new Map<number, EnemyAgent>();
  private readonly wingmen: WingmanAgent[] = [];
  private readonly protectedEntity: Entity | null = null;
  private readonly escortPath: Vector3[] = [];
  private readonly escortSegments: number[] = [];
  private readonly escortLength: number = 0;
  private escortTravelled = 0;

  private lock: LockState = { targetId: null, progress: 0, locked: false };
  private readonly flare: FlareState = { charges: TUNING.flare.maxCharges, recharge: 0 };
  private missilesLeft: number;
  private gunCooldown = 0;
  private _score = 0;
  private _time = 0;
  private _retries = 0;
  private _status: MissionStatus = 'running';
  private playerDown = false;
  private allWavesCleared = false;
  private checkpoint: Checkpoint | null = null;
  private checkpointScore = 0;
  private readonly queued: WorldEvent[] = [];
  private forcedWin = false;
  private readonly god: boolean;

  constructor(o: WorldOptions) {
    this.stage = o.stage;
    this.difficulty = o.difficulty;
    this.aircraft = o.aircraft;
    this.assists = o.assists;
    this.rng = o.rng ?? Math.random;
    this.god = o.god ?? false;
    this.waves = new WaveDirector(o.stage.waves, TUNING.waveGap);
    this.missilesLeft = o.aircraft.missiles;

    this.flight = createFlightState(START, 0, o.aircraft);
    this.player = this.addEntity({
      kind: 'player',
      team: 'ally',
      pos: this.flight.position,
      quat: this.flight.orientation,
      hp: o.aircraft.hp,
      maxHp: o.aircraft.hp,
      radius: PLAYER_RADIUS,
    });

    o.stage.wingmen.forEach((characterId, index) => {
      const flight = createFlightState(this.wingmanStart(index), 0, AIRCRAFT[0]);
      const entity = this.addEntity({
        kind: 'wingman',
        team: 'ally',
        pos: flight.position,
        quat: flight.orientation,
        hp: AIRCRAFT[0].hp,
        maxHp: AIRCRAFT[0].hp,
        radius: WINGMAN_RADIUS,
        characterId,
      });
      this.wingmen.push({ entity, flight, ac: AIRCRAFT[0], index, gunCooldown: 0 });
    });

    const hp = o.stage.protectedHp ?? 0;
    if (o.stage.facility) {
      this.protectedEntity = this.addEntity({
        kind: 'facility',
        team: 'ally',
        pos: new Vector3(...o.stage.facility.position),
        quat: new Quaternion(),
        hp,
        maxHp: hp,
        radius: o.stage.facility.radius,
      });
    } else if (o.stage.escortPath) {
      this.escortPath = o.stage.escortPath.map((p) => new Vector3(...p));
      for (let i = 1; i < this.escortPath.length; i++) {
        const seg = this.escortPath[i].distanceTo(this.escortPath[i - 1]);
        this.escortSegments.push(seg);
        this.escortLength += seg;
      }
      this.protectedEntity = this.addEntity({
        kind: 'transport',
        team: 'ally',
        pos: this.escortPath[0].clone(),
        quat: new Quaternion(),
        hp,
        maxHp: hp,
        radius: TRANSPORT_RADIUS,
      });
      this.placeTransport();
    }
  }

  get score(): number {
    return this._score;
  }
  get time(): number {
    return this._time;
  }
  get retries(): number {
    return this._retries;
  }
  get status(): MissionStatus {
    return this._status;
  }

  /** Phase 1 themes are all over flat water. */
  terrainHeight(_x: number, _z: number): number {
    return 0;
  }

  step(input: FlightInput): WorldEvent[] {
    if (this.playerDown || this._status !== 'running') return [];
    const ev: WorldEvent[] = this.queued.splice(0);
    this._time += DT;

    this.runWaves(this.waves.update(this._time, this.aliveEnemies().length), ev, true);
    this.stepPlayer(input, ev);
    this.stepWingmen(ev);
    this.stepEnemies(ev);
    this.stepTransport();
    this.stepBullets(ev);
    this.stepMissiles(ev);
    this.removeDead();

    if (this.player.hp <= 0) {
      this.player.hp = 0;
      this.playerDown = true;
      ev.push({ type: 'explosion', pos: this.player.pos.clone(), size: 30 }, { type: 'playerDown' });
      return ev;
    }
    const status = this.forcedWin
      ? 'won'
      : evaluateMission(this.stage.mission, {
          allWavesCleared: this.allWavesCleared,
          protectedHp: this.protectedHp(),
          escortProgress: this.escortProgress(),
        });
    if (status !== 'running') {
      this._status = status;
      ev.push({ type: 'missionEnd', status });
    }
    return ev;
  }

  /** Settings changed from the pause menu apply at once (design doc 6.7). */
  setAssists(a: Assists): void {
    this.assists = a;
  }

  /** Debug/smoke only: the next step ends the mission as won. */
  forceWin(): void {
    this.forcedWin = true;
  }

  restoreCheckpoint(): void {
    const cp: Checkpoint = this.checkpoint ?? {
      waveIndex: 0,
      missiles: this.aircraft.missiles,
      protectedHp: this.protectedEntity ? this.protectedEntity.maxHp : null,
      escortProgress: this.escortPath.length ? 0 : null,
    };
    for (const id of this.enemies.keys()) this.removeEntity(id);
    this.enemies.clear();
    this.bullets.length = 0;
    this.missiles.length = 0;

    const st = restoreState(cp, this.aircraft);
    this.player.hp = st.playerHp;
    this.player.alive = true;
    this.missilesLeft = st.missiles;
    if (this.protectedEntity && st.protectedHp !== null) this.protectedEntity.hp = st.protectedHp;
    if (this.escortPath.length && st.escortProgress !== null) {
      this.escortTravelled = st.escortProgress * this.escortLength;
      this.placeTransport();
    }
    this._score = this.checkpointScore;

    const spawn = new Vector3(...this.stage.waves[cp.waveIndex].groups[0].position);
    const start = spawn.clone().addScaledVector(horizontalDir(spawn, new Vector3()), CHECKPOINT_BACKOFF);
    start.y = START.y;
    resetFlight(this.flight, start, headingToward(start, spawn), this.aircraft);
    for (const w of this.wingmen) resetFlight(w.flight, this.wingmanStart(w.index), headingToward(start, spawn), w.ac);

    this.lock = { targetId: null, progress: 0, locked: false };
    this.flare.charges = TUNING.flare.maxCharges;
    this.flare.recharge = 0;
    this.gunCooldown = 0;
    this.playerDown = false;
    this._status = 'running';
    this.allWavesCleared = false;
    this._retries++;

    this.queued.length = 0;
    this.runWaves(this.waves.restart(cp.waveIndex, this._time), this.queued, false);
  }

  /** Spawns one enemy; used by waves and by debug/test setups. */
  spawnEnemy(kind: EnemyKind, pos: Vector3, target: 'player' | 'protected' = 'player', heading?: number): Entity {
    const def = ENEMIES[kind];
    const fx = effectiveEnemy(def, this.stage, this.difficulty);
    const ac: AircraftDef = { ...AIRCRAFT[0], speedMul: def.speed / F.cruise, turnMul: def.turnRate / F.turnRate };
    const flight = createFlightState(pos, heading ?? headingToward(pos, new Vector3()), ac);
    const entity = this.addEntity({
      kind,
      team: 'enemy',
      pos: flight.position,
      quat: flight.orientation,
      hp: fx.hp,
      maxHp: fx.hp,
      radius: def.radius,
    });
    this.enemies.set(entity.id, {
      entity,
      flight,
      ac,
      def,
      fx,
      mem: createFighterMemory(fx, this.rng),
      targetProtected: target === 'protected' && this.protectedEntity !== null,
      bombPhase: 'approach',
      gunCooldown: fx.fireInterval * this.rng(),
    });
    return entity;
  }

  /** Damages an entity on behalf of `by`; wingmen cannot be hurt (design doc 6.5). */
  applyDamage(target: Entity, amount: number, by: Owner): WorldEvent[] {
    const ev: WorldEvent[] = [];
    this.damage(target, amount, by, ev);
    return ev;
  }

  /** Launches a missile from `shooter` toward `targetId` (null flies straight). */
  launchMissile(shooter: Entity, targetId: number | null): Missile {
    const M = TUNING.missile;
    const enemy = this.enemies.get(shooter.id);
    const owner: Owner = enemy ? 'enemy' : shooter.kind === 'wingman' ? 'wingman' : 'player';
    const speed = enemy ? M.enemySpeed : M.speed;
    const fwd = new Vector3(0, 0, -1).applyQuaternion(shooter.quat);
    const m: Missile = {
      id: this.nextId++,
      pos: shooter.pos.clone().addScaledVector(fwd, shooter.radius + 4),
      vel: fwd.multiplyScalar(speed),
      targetId,
      owner,
      damage: enemy ? enemy.fx.missileDamage : M.damage,
      ttl: M.ttl,
      speed,
      turnRate: enemy ? M.enemyTurnRate : M.turnRate,
    };
    this.missiles.push(m);
    return m;
  }

  hud(): HudState {
    const pos = this.player.pos;
    let incomingDir: Vector3 | null = null;
    let nearest = Infinity;
    let incoming = 0;
    for (const m of this.missiles) {
      if (m.targetId !== this.player.id) continue;
      incoming++;
      const d = m.pos.distanceTo(pos);
      if (d < nearest) {
        nearest = d;
        incomingDir = m.pos.clone().sub(pos).normalize();
      }
    }
    let enemyLocking = false;
    for (const a of this.enemies.values()) {
      if (!a.entity.alive || (a.def.kind !== 'fighter' && a.def.kind !== 'leader') || a.mem.mode !== 'pursue') continue;
      const to = pos.clone().sub(a.entity.pos);
      if (to.length() <= ENEMY_LOCK_RANGE && forwardOf(a.flight).angleTo(to) <= ENEMY_LOCK_CONE) {
        enemyLocking = true;
        break;
      }
    }
    const p = this.protectedEntity;
    return {
      hp: this.player.hp,
      maxHp: this.player.maxHp,
      missiles: this.missilesLeft,
      flares: this.flare.charges,
      flareRecharge: this.flare.recharge / TUNING.flare.rechargeSec,
      speed: this.flight.speed,
      altitude: pos.y - this.terrainHeight(pos.x, pos.z),
      lock: { ...this.lock },
      warning: computeWarning(enemyLocking, incoming),
      incomingDir,
      objective: OBJECTIVES[this.stage.mission],
      protected: p ? { hp: p.hp, max: p.maxHp } : null,
      escortProgress: this.escortProgress(),
      wave: this.waves.currentWave + 1,
      boundary: {
        warning: this.flight.outOfBoundsTime > 0,
        secondsLeft: Math.max(0, F.autoReturnAfter - this.flight.outOfBoundsTime),
      },
      enemiesLeft: this.aliveEnemies().length,
    };
  }

  // ---- internals ----

  private addEntity(e: Omit<Entity, 'id' | 'alive'>): Entity {
    const entity: Entity = { ...e, id: this.nextId++, alive: true };
    this.entities.push(entity);
    return entity;
  }

  private removeEntity(id: number): void {
    const i = this.entities.findIndex((e) => e.id === id);
    if (i >= 0) this.entities.splice(i, 1);
  }

  private aliveEnemies(): EnemyAgent[] {
    return [...this.enemies.values()].filter((a) => a.entity.alive);
  }

  private protectedHp(): number | null {
    return this.protectedEntity ? this.protectedEntity.hp : null;
  }

  private escortProgress(): number | null {
    return this.escortPath.length ? Math.min(1, this.escortTravelled / this.escortLength) : null;
  }

  private wingmanStart(index: number): Vector3 {
    const fwd = forwardOf(this.flight);
    const right = new Vector3().crossVectors(fwd, UP).normalize();
    const side = index === 0 ? 1 : -1;
    return this.flight.position.clone().addScaledVector(right, side * WINGMAN_OFFSET).addScaledVector(fwd, -WINGMAN_OFFSET);
  }

  private bodyOf(p: Pilot): AiBody {
    return { id: p.entity.id, pos: p.entity.pos, forward: forwardOf(p.flight), speed: p.flight.speed };
  }

  private playerBody(): AiBody {
    return { id: this.player.id, pos: this.player.pos, forward: forwardOf(this.flight), speed: this.flight.speed };
  }

  private protectedBody(): AiBody | null {
    const p = this.protectedEntity;
    if (!p) return null;
    const moving = p.kind === 'transport' && (this.escortProgress() ?? 1) < 1;
    return {
      id: p.id,
      pos: p.pos,
      forward: new Vector3(0, 0, -1).applyQuaternion(p.quat),
      speed: moving ? (this.stage.escortSpeed ?? 0) : 0,
    };
  }

  private recordCheckpoint(waveIndex: number): void {
    this.checkpoint = {
      waveIndex,
      missiles: this.missilesLeft,
      protectedHp: this.protectedHp(),
      escortProgress: this.escortProgress(),
    };
    this.checkpointScore = this._score;
  }

  private runWaves(events: WaveEvent[], ev: WorldEvent[], record: boolean): void {
    for (const e of events) {
      if (e.type === 'waveStart') {
        ev.push({ type: 'waveStart', index: e.index, boss: e.boss });
        if (record) {
          this.recordCheckpoint(e.index);
          if (e.index > 0) ev.push({ type: 'checkpoint' });
        }
      } else if (e.type === 'spawn') this.spawnGroup(e.group);
      else this.allWavesCleared = true;
    }
  }

  private spawnGroup(g: SpawnGroup): void {
    const center = new Vector3(...g.position);
    const fwd = horizontalDir(center, new Vector3());
    const right = new Vector3(-fwd.z, 0, fwd.x);
    const heading = headingToward(center, new Vector3());
    for (let i = 0; i < g.count; i++) {
      const pos = center.clone();
      if (g.formation === 'vee') {
        const k = Math.ceil(i / 2);
        pos.addScaledVector(right, (i % 2 === 1 ? -1 : 1) * k * FORMATION_SPACING).addScaledVector(fwd, -k * FORMATION_SPACING);
      } else {
        pos.addScaledVector(right, (i - (g.count - 1) / 2) * FORMATION_SPACING);
        if (g.formation === 'scatter') {
          pos.addScaledVector(fwd, (this.rng() - 0.5) * 2 * FORMATION_SPACING);
          pos.y += (this.rng() - 0.5) * FORMATION_SPACING;
        }
      }
      this.spawnEnemy(g.kind, pos, g.target ?? 'player', heading);
    }
  }

  private hurtPlayer(damage: number, ev: WorldEvent[]): void {
    if (this.god) return;
    this.player.hp = Math.max(0, this.player.hp - damage);
    ev.push({ type: 'playerHit', damage });
  }

  private damage(target: Entity, amount: number, by: Owner, ev: WorldEvent[]): void {
    if (!target.alive || target.kind === 'wingman') return;
    if (target === this.player) return this.hurtPlayer(amount, ev);
    if (target === this.protectedEntity) {
      target.hp = Math.max(0, target.hp - amount);
      ev.push({ type: 'protectedHit', damage: amount });
      return;
    }
    target.hp -= amount;
    if (target.hp > 0) return;
    target.hp = 0;
    target.alive = false;
    const kind = target.kind as EnemyKind;
    const points = ENEMIES[kind].points;
    if (by === 'player') this._score += points;
    ev.push(
      { type: 'kill', id: target.id, kind, by, points, pos: target.pos.clone() },
      { type: 'explosion', pos: target.pos.clone(), size: target.radius * 3 },
    );
  }

  private stepPlayer(input: FlightInput, ev: WorldEvent[]): void {
    const r = stepFlight(this.flight, input, this.aircraft, this.assists, this.terrain, DT);
    if (r.groundHit) {
      ev.push({ type: 'groundHit' });
      this.hurtPlayer(F.groundBounceDamage, ev);
    }
    const pos = this.player.pos;
    const fwd = forwardOf(this.flight);
    const targets = this.aliveEnemies().map((a) => ({ id: a.entity.id, pos: a.entity.pos }));
    this.lock = updateLock(this.lock, pos, fwd, targets, DT);

    this.gunCooldown = Math.max(0, this.gunCooldown - DT);
    if (input.gun && this.gunCooldown <= 0) {
      const dir = this.assists.aim ? aimAssistDir(fwd, pos, targets.map((t) => t.pos)) : fwd;
      this.bullets.push(fireBullet(pos.clone().addScaledVector(dir, PLAYER_RADIUS + 2), dir, 'player', this.aircraft.gunPower));
      this.gunCooldown += 1 / TUNING.gun.rate;
      ev.push({ type: 'gun', owner: 'player' });
    }
    if (input.missile && this.missilesLeft > 0) {
      this.missilesLeft--;
      this.launchMissile(this.player, this.lock.locked ? this.lock.targetId : null);
      ev.push({ type: 'missileLaunch', owner: 'player' });
    }
    if (input.flare && tryFlare(this.flare)) {
      decoyMissiles(this.missiles, this.player.id);
      ev.push({ type: 'flare' });
    }
    stepFlare(this.flare, DT);
    hardTurnEvade(this.missiles, this.player.id, pos, this.flight.bank, input.turn, this.rng);
  }

  private stepWingmen(ev: WorldEvent[]): void {
    const enemyBodies = this.aliveEnemies().map((a) => this.bodyOf(a));
    const player = this.playerBody();
    for (const w of this.wingmen) {
      let anchor = player;
      if (w.index === 1) {
        const right = new Vector3().crossVectors(player.forward, UP).normalize();
        anchor = { ...player, pos: player.pos.clone().addScaledVector(right, -WINGMAN_MIRROR_SHIFT) };
      }
      const cmd = wingmanAi(this.bodyOf(w), enemyBodies, anchor);
      stepFlight(w.flight, toInput(cmd), w.ac, AI_ASSISTS, this.terrain, DT);
      w.gunCooldown = Math.max(0, w.gunCooldown - DT);
      const target = cmd.targetId !== null ? this.enemies.get(cmd.targetId) : undefined;
      if (cmd.fireGun && target && w.gunCooldown <= 0) {
        this.shoot(w.entity, this.bodyOf(target), 'wingman', WINGMAN_GUN_DAMAGE, 0);
        w.gunCooldown += WINGMAN_GUN_INTERVAL;
        ev.push({ type: 'gun', owner: 'wingman' });
      }
    }
  }

  private stepEnemies(ev: WorldEvent[]): void {
    const player = this.playerBody();
    const prot = this.protectedBody();
    for (const a of this.enemies.values()) {
      if (!a.entity.alive) continue;
      const self = this.bodyOf(a);
      let cmd: AiCommand;
      if (a.def.kind === 'bomber' || a.def.kind === 'heavyBomber') {
        cmd = this.bomberCommand(a, self, prot, player, ev);
      } else {
        const target = a.targetProtected && prot ? prot : player;
        const incoming = this.missiles.some((m) => m.targetId === a.entity.id);
        cmd = fighterAi(self, a.mem, target, incoming, a.fx, a.def.kind === 'leader', this.rng, DT);
        if (cmd.fireGun) {
          this.shoot(a.entity, target, 'enemy', a.fx.gunDamage, ENEMY_SPREAD);
          ev.push({ type: 'gun', owner: 'enemy' });
        }
        if (cmd.fireMissile) {
          this.launchMissile(a.entity, target.id);
          ev.push({ type: 'missileLaunch', owner: 'enemy' });
        }
      }
      stepFlight(a.flight, toInput(cmd), a.ac, AI_ASSISTS, this.terrain, DT);
    }
  }

  private bomberCommand(a: EnemyAgent, self: AiBody, prot: AiBody | null, player: AiBody, ev: WorldEvent[]): AiCommand {
    const goalBody = a.targetProtected && prot ? prot : null;
    const goal = goalBody ? goalBody.pos : player.pos;
    const horizontal = Math.hypot(self.pos.x - goal.x, self.pos.z - goal.z);
    if (a.bombPhase === 'approach') {
      if (goalBody && this.protectedEntity && horizontal <= BOMB_RADIUS) {
        this.damage(this.protectedEntity, a.fx.bombDamage, 'enemy', ev);
        ev.push({ type: 'explosion', pos: new Vector3(self.pos.x, goal.y, self.pos.z), size: 40 });
        a.bombPhase = 'overshoot';
      }
    } else if (horizontal >= BOMB_OVERSHOOT) {
      a.bombPhase = 'approach';
    }

    // Defensive turret: fires at the player inside its range, in any direction.
    a.gunCooldown = Math.max(0, a.gunCooldown - DT);
    if (a.gunCooldown <= 0 && self.pos.distanceTo(player.pos) <= TURRET_RANGE) {
      this.shoot(a.entity, player, 'enemy', a.fx.gunDamage, ENEMY_SPREAD);
      a.gunCooldown += a.fx.fireInterval;
      ev.push({ type: 'gun', owner: 'enemy' });
    }

    if (a.bombPhase === 'overshoot') {
      const ahead = self.pos.clone().addScaledVector(self.forward, 1000);
      ahead.y = BOMB_ALTITUDE;
      return { pitch: steerToward(self, ahead).pitch, turn: 0, throttle: 0, fireGun: false, fireMissile: false };
    }
    if (goalBody && this.protectedEntity?.kind === 'facility') return bomberAi(self, goalBody.pos, null);
    return bomberAi(self, null, goalBody ?? player);
  }

  /** Fires one bullet from `from` at `target`, leading it, with a random cone of `spread` radians. */
  private shoot(from: Entity, target: AiBody, owner: Owner, damage: number, spread: number): void {
    const dist = from.pos.distanceTo(target.pos);
    const lead = target.pos.clone().addScaledVector(target.forward, (target.speed * dist) / TUNING.gun.bulletSpeed);
    const dir = lead.sub(from.pos).normalize();
    if (spread > 0) {
      dir.x += (this.rng() - 0.5) * 2 * spread;
      dir.y += (this.rng() - 0.5) * 2 * spread;
      dir.z += (this.rng() - 0.5) * 2 * spread;
      dir.normalize();
    }
    this.bullets.push(fireBullet(from.pos.clone().addScaledVector(dir, from.radius + 2), dir, owner, damage));
  }

  private placeTransport(): void {
    const t = this.protectedEntity;
    if (!t || !this.escortPath.length) return;
    let d = Math.min(this.escortTravelled, this.escortLength);
    let i = 0;
    while (i < this.escortSegments.length - 1 && d > this.escortSegments[i]) {
      d -= this.escortSegments[i];
      i++;
    }
    const a = this.escortPath[i];
    const b = this.escortPath[i + 1];
    t.pos.copy(a).lerp(b, this.escortSegments[i] === 0 ? 0 : d / this.escortSegments[i]);
    t.quat.setFromEuler(new Euler(0, headingToward(a, b), 0, 'YXZ'));
  }

  private stepTransport(): void {
    if (!this.escortPath.length || !this.protectedEntity || this.protectedEntity.hp <= 0) return;
    if (this.escortTravelled >= this.escortLength) return;
    this.escortTravelled = Math.min(this.escortLength, this.escortTravelled + (this.stage.escortSpeed ?? 0) * DT);
    this.placeTransport();
  }

  /** Who `owner`'s projectiles can hit. The facility is only hurt by bombs. */
  private victimsOf(owner: Owner): Entity[] {
    if (owner !== 'enemy') return this.aliveEnemies().map((a) => a.entity);
    const v = [this.player];
    if (this.protectedEntity?.kind === 'transport') v.push(this.protectedEntity);
    return v;
  }

  private stepBullets(ev: WorldEvent[]): void {
    const victims = { ally: this.victimsOf('player'), enemy: this.victimsOf('enemy') };
    for (const b of this.bullets) {
      const p0 = b.pos.clone();
      b.pos.addScaledVector(b.vel, DT);
      b.ttl -= DT;
      for (const v of b.owner === 'enemy' ? victims.enemy : victims.ally) {
        if (v.alive && segmentHitsSphere(p0, b.pos, v.pos, v.radius)) {
          this.damage(v, b.damage, b.owner, ev);
          b.ttl = 0;
          break;
        }
      }
      if (b.pos.y < this.terrainHeight(b.pos.x, b.pos.z)) b.ttl = 0;
    }
    this.filterInPlace(this.bullets, (b) => b.ttl > 0);
  }

  private stepMissiles(ev: WorldEvent[]): void {
    const victims = { ally: this.victimsOf('player'), enemy: this.victimsOf('enemy') };
    for (const m of this.missiles) {
      const target = m.targetId !== null ? this.entities.find((e) => e.id === m.targetId) : undefined;
      if (m.targetId !== null && (!target || !target.alive)) m.targetId = null;
      const p0 = m.pos.clone();
      stepMissile(m, m.targetId !== null && target ? target.pos : null, DT);
      for (const v of m.owner === 'enemy' ? victims.enemy : victims.ally) {
        if (v.alive && segmentHitsSphere(p0, m.pos, v.pos, v.radius + MISSILE_FUSE)) {
          this.damage(v, m.damage, m.owner, ev);
          ev.push({ type: 'explosion', pos: m.pos.clone(), size: 12 });
          m.ttl = 0;
          break;
        }
      }
      if (m.ttl > 0 && m.pos.y < this.terrainHeight(m.pos.x, m.pos.z)) {
        ev.push({ type: 'explosion', pos: m.pos.clone(), size: 12 });
        m.ttl = 0;
      }
    }
    this.filterInPlace(this.missiles, (m) => m.ttl > 0);
  }

  private removeDead(): void {
    for (const [id, a] of this.enemies) {
      if (a.entity.alive) continue;
      this.enemies.delete(id);
      this.removeEntity(id);
    }
  }

  private filterInPlace<T>(arr: T[], keep: (x: T) => boolean): void {
    let j = 0;
    for (const x of arr) if (keep(x)) arr[j++] = x;
    arr.length = j;
  }
}
