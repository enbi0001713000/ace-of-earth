import * as THREE from 'three';
import type { ThemeId } from '../core/types';
import type { Entity, EntityKind, World, WorldEvent } from '../game/world';
import { Effects } from './effects';
import { buildModel, type ModelId } from './models';
import { QUALITY, type QualityLevel } from './quality';
import { buildEnvironment, type Environment } from './themes';
import { setOutlines } from './toon';

interface Tracked {
  group: THREE.Group;
  prev: THREE.Vector3;
  curr: THREE.Vector3;
  prevQ: THREE.Quaternion;
  currQ: THREE.Quaternion;
  kind: EntityKind;
}

export const BASE_FAR = 12000;
const LOOK_YAW = (150 * Math.PI) / 180;
const LOOK_PITCH = (60 * Math.PI) / 180;
const THIRD_BACK = 40;
const THIRD_UP = 10;
const COCKPIT_OFFSET = new THREE.Vector3(0, 1.5, -3.2);
const UP = new THREE.Vector3(0, 1, 0);

function modelFor(e: Entity, playerModel: ModelId): ModelId {
  switch (e.kind) {
    case 'player':
      return playerModel;
    case 'wingman':
      return 'EF-01';
    case 'fighter':
      return 'enemy-fighter';
    case 'leader':
      return 'enemy-leader';
    case 'bomber':
      return 'bomber';
    case 'heavyBomber':
      return 'heavy-bomber';
    case 'transport':
      return 'transport';
    case 'facility':
      return 'harbor';
  }
}

/** Simple cockpit frame drawn in camera space: canopy bows and the top of the instrument panel. */
function buildCockpit(): THREE.Group {
  const g = new THREE.Group();
  const frame = new THREE.MeshBasicMaterial({ color: 0x15181d, fog: false });
  const panel = new THREE.MeshBasicMaterial({ color: 0x23272e, fog: false });
  const lit = new THREE.MeshBasicMaterial({ color: 0x5fd4ff, fog: false });
  const dash = new THREE.Mesh(new THREE.BoxGeometry(2, 0.2, 0.05), panel);
  dash.name = 'dash';
  const glare = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.03, 0.05), frame);
  glare.name = 'glare';
  const left = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.4, 0.04), frame);
  left.name = 'left';
  const right = left.clone();
  right.name = 'right';
  const gauges: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const gauge = new THREE.Mesh(new THREE.RingGeometry(0.025, 0.035, 16), lit);
    gauge.name = `gauge${i}`;
    gauges.push(gauge);
  }
  g.add(dash, glare, left, right, ...gauges);
  g.traverse((o) => {
    o.renderOrder = 10;
    if (o instanceof THREE.Mesh) (o.material as THREE.Material).depthTest = false;
  });
  return g;
}

export class GameRenderer {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  private readonly gl: THREE.WebGLRenderer;
  private readonly env: Environment;
  private readonly effects = new Effects();
  private readonly tracked = new Map<number, Tracked>();
  private readonly cockpit = buildCockpit();
  private view: 'cockpit' | 'third' = 'cockpit';
  private lookX = 0;
  private lookY = 0;
  private lastWorldTime = -1;
  private lastFrame = performance.now();
  private quality: QualityLevel = 'high';
  private playerId: number | null = null;
  private playerPose = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), vel: new THREE.Vector3() };
  private camInit = false;
  private _drawCalls = 0;

  constructor(canvas: HTMLCanvasElement, theme: ThemeId) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, QUALITY.high.pixelRatioCap));
    this.camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.5, BASE_FAR);
    this.scene.add(this.camera);
    this.camera.add(this.cockpit);
    this.cockpit.visible = false;

    const hemi = new THREE.HemisphereLight(0xffffff, 0x334455, 1.4);
    const sun = new THREE.DirectionalLight(0xffffff, 2.4);
    this.scene.add(hemi, sun);
    this.env = buildEnvironment(theme, this.scene, { hemi, sun });
    this.scene.add(this.env.group, this.effects.group);
    this.layoutCockpit();
  }

  get drawCalls(): number {
    return this._drawCalls;
  }

  setView(v: 'cockpit' | 'third'): void {
    this.view = v;
  }

  /** Look offsets in -1..1: x right, y up. */
  setLook(x: number, y: number): void {
    this.lookX = Math.max(-1, Math.min(1, x));
    this.lookY = Math.max(-1, Math.min(1, y));
  }

  project(p: THREE.Vector3): { x: number; y: number; z: number } {
    const v = p.clone().project(this.camera);
    return { x: v.x, y: v.y, z: v.z };
  }

  applyQuality(q: QualityLevel): void {
    this.quality = q;
    const prof = QUALITY[q];
    this.gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, prof.pixelRatioCap));
    this.camera.far = BASE_FAR * prof.drawDistance;
    this.camera.updateProjectionMatrix();
    this.env.setDrawDistance(prof.drawDistance);
    this.env.setParticles(prof.particles);
    this.effects.setParticles(prof.particles);
    setOutlines(this.scene, prof.outlines);
  }

  resize(w: number, h: number): void {
    this.gl.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.layoutCockpit();
  }

  sync(world: World, alpha: number): void {
    const stepped = world.time !== this.lastWorldTime;
    this.lastWorldTime = world.time;
    this.playerId = world.player.id;
    const seen = new Set<number>();
    const playerModel = world.aircraft.id;
    for (const e of world.entities) {
      if (!e.alive) continue;
      seen.add(e.id);
      let t = this.tracked.get(e.id);
      if (!t) {
        const group = buildModel(modelFor(e, playerModel));
        setOutlines(group, QUALITY[this.quality].outlines);
        this.scene.add(group);
        t = { group, prev: e.pos.clone(), curr: e.pos.clone(), prevQ: e.quat.clone(), currQ: e.quat.clone(), kind: e.kind };
        this.tracked.set(e.id, t);
      } else if (stepped) {
        t.prev.copy(t.curr);
        t.prevQ.copy(t.currQ);
        t.curr.copy(e.pos);
        t.currQ.copy(e.quat);
      }
      t.group.position.lerpVectors(t.prev, t.curr, alpha);
      t.group.quaternion.slerpQuaternions(t.prevQ, t.currQ, alpha);
    }
    for (const [id, t] of this.tracked) {
      if (seen.has(id)) continue;
      this.scene.remove(t.group);
      this.tracked.delete(id);
    }
    this.effects.syncProjectiles(world.bullets, world.missiles);

    const p = this.tracked.get(world.player.id);
    if (p) {
      this.playerPose.vel.subVectors(p.curr, p.prev).multiplyScalar(60);
      this.playerPose.pos.copy(p.group.position);
      this.playerPose.quat.copy(p.group.quaternion);
      p.group.visible = this.view === 'third';
    }
    this.cockpit.visible = this.view === 'cockpit';
  }

  onEvents(events: WorldEvent[]): void {
    for (const e of events) {
      switch (e.type) {
        case 'explosion':
          this.effects.explosion(e.pos, e.size);
          break;
        case 'gun':
          if (e.owner === 'player' && this.view === 'third') {
            const nose = new THREE.Vector3(0, 0, -9).applyQuaternion(this.playerPose.quat).add(this.playerPose.pos);
            this.effects.muzzle(nose);
          }
          break;
        case 'flare':
          this.effects.flare(this.playerPose.pos, this.playerPose.vel);
          break;
        case 'groundHit':
          this.effects.splash(this.playerPose.pos);
          break;
        default:
          break;
      }
    }
  }

  private updateCamera(dt: number): void {
    if (this.playerId === null) return;
    const { pos, quat } = this.playerPose;
    const look = new THREE.Quaternion().setFromEuler(new THREE.Euler(this.lookY * LOOK_PITCH, -this.lookX * LOOK_YAW, 0, 'YXZ'));
    if (this.view === 'cockpit') {
      this.camera.position.copy(COCKPIT_OFFSET).applyQuaternion(quat).add(pos);
      this.camera.quaternion.copy(quat).multiply(look);
      this.camInit = false;
      return;
    }
    const offset = new THREE.Vector3(0, THIRD_UP, THIRD_BACK).applyQuaternion(look).applyQuaternion(quat);
    const desired = pos.clone().add(offset);
    if (!this.camInit) {
      this.camera.position.copy(desired);
      this.camInit = true;
    } else {
      this.camera.position.lerp(desired, 1 - Math.exp(-dt * 10));
    }
    const planeUp = new THREE.Vector3(0, 1, 0).applyQuaternion(quat);
    this.camera.up.copy(UP).lerp(planeUp, 0.45).normalize();
    const target = new THREE.Vector3(0, 4, -20).applyQuaternion(quat).add(pos);
    this.camera.lookAt(target);
  }

  private layoutCockpit(): void {
    const d = 0.8;
    const halfH = d * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const halfW = halfH * this.camera.aspect;
    const get = (n: string) => this.cockpit.getObjectByName(n)!;
    const dash = get('dash');
    dash.scale.set(halfW, 1, 1);
    dash.position.set(0, -halfH + 0.06, -d);
    const glare = get('glare');
    glare.position.set(0, -halfH + 0.17, -d);
    const left = get('left');
    left.position.set(-halfW * 0.82, 0, -d);
    left.rotation.z = -0.35;
    const right = get('right');
    right.position.set(halfW * 0.82, 0, -d);
    right.rotation.z = 0.35;
    // Two gauges each side of the dash centre, which the HUD radar covers.
    const gaugeX = [-0.36, -0.25, 0.25, 0.36];
    for (let i = 0; i < 4; i++) get(`gauge${i}`).position.set(gaugeX[i] * halfW, -halfH + 0.07, -d + 0.01);
  }

  render(): void {
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    this.updateCamera(dt);
    this.effects.update(dt);
    this.env.update(dt, this.camera);
    this.gl.render(this.scene, this.camera);
    this._drawCalls = this.gl.info.render.calls;
  }

  dispose(): void {
    this.effects.clear();
    this.tracked.clear();
    this.gl.dispose();
  }
}
