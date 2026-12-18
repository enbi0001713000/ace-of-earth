import * as THREE from 'three';
import type { Bullet, Missile } from '../game/weapons';
import { flatNormals, toonMaterial } from './toon';

interface Particle {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  size0: number;
  size1: number;
  c0: THREE.Color;
  c1: THREE.Color;
  gravity: number;
  drag: number;
}

/** A fixed-size pool of puffs drawn with one InstancedMesh. */
class PuffPool {
  readonly mesh: THREE.InstancedMesh;
  private readonly live: Particle[] = [];
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly s = new THREE.Vector3();
  private readonly c = new THREE.Color();

  constructor(
    material: THREE.Material,
    private readonly max: number,
  ) {
    this.mesh = new THREE.InstancedMesh(flatNormals(new THREE.IcosahedronGeometry(1, 0)), material, max);
    this.mesh.setColorAt(0, new THREE.Color(1, 1, 1));
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
  }

  spawn(p: Omit<Particle, 'maxLife'>, budget = 1): void {
    if (this.live.length >= this.max * budget) return;
    this.live.push({ ...p, maxLife: p.life });
  }

  update(dt: number): void {
    let n = 0;
    for (let i = 0; i < this.live.length; i++) {
      const p = this.live[i];
      p.life -= dt;
      if (p.life <= 0) continue;
      p.vel.multiplyScalar(Math.max(0, 1 - p.drag * dt));
      p.vel.y -= p.gravity * dt;
      p.pos.addScaledVector(p.vel, dt);
      const t = 1 - p.life / p.maxLife;
      const size = p.size0 + (p.size1 - p.size0) * Math.sin(Math.min(1, t) * Math.PI * 0.5);
      this.s.setScalar(size * (t > 0.8 ? (1 - t) / 0.2 : 1));
      this.m.compose(p.pos, this.q, this.s);
      this.mesh.setMatrixAt(n, this.m);
      this.mesh.setColorAt(n, this.c.copy(p.c0).lerp(p.c1, t));
      this.live[n++] = p;
    }
    this.live.length = n;
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  clear(): void {
    this.live.length = 0;
    this.mesh.count = 0;
  }
}

const TRACER_COLORS = { player: new THREE.Color(0xffe27a), wingman: new THREE.Color(0x9fe0ff), enemy: new THREE.Color(0xff5a4a) };
const FIRE = [0xfff3b0, 0xffb347, 0xff6a2a].map((c) => new THREE.Color(c));
const SMOKE_DARK = new THREE.Color(0x3a3a3e);
const SMOKE_LIGHT = new THREE.Color(0xe8eaee);
const WATER = new THREE.Color(0xf4fbff);

export class Effects {
  readonly group = new THREE.Group();
  private readonly fire: PuffPool;
  private readonly smoke: PuffPool;
  private readonly tracers: THREE.InstancedMesh;
  private readonly missileMesh: THREE.InstancedMesh;
  private readonly dummy = new THREE.Object3D();
  private particles = 1;
  private trailToggle = 0;

  constructor() {
    this.fire = new PuffPool(new THREE.MeshBasicMaterial({ color: 0xffffff }), 700);
    this.smoke = new PuffPool(toonMaterial(0xffffff), 900);
    const tracerGeo = new THREE.BoxGeometry(0.35, 0.35, 1);
    this.tracers = new THREE.InstancedMesh(tracerGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }), 400);
    this.tracers.setColorAt(0, TRACER_COLORS.player);
    this.tracers.count = 0;
    this.tracers.frustumCulled = false;
    const mGeo = new THREE.CylinderGeometry(0.25, 0.25, 3, 8);
    mGeo.rotateX(Math.PI / 2);
    this.missileMesh = new THREE.InstancedMesh(mGeo, toonMaterial(0xf2f2f2), 96);
    this.missileMesh.count = 0;
    this.missileMesh.frustumCulled = false;
    this.group.add(this.smoke.mesh, this.fire.mesh, this.tracers, this.missileMesh);
  }

  setParticles(mul: number): void {
    this.particles = mul;
  }

  private rand(spread: number): THREE.Vector3 {
    return new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(spread * 2);
  }

  explosion(pos: THREE.Vector3, size: number): void {
    const n = Math.max(3, Math.round((6 + size / 4) * this.particles));
    for (let i = 0; i < n; i++) {
      this.fire.spawn({
        pos: pos.clone().add(this.rand(size * 0.25)),
        vel: this.rand(size * 1.4),
        life: 0.5 + Math.random() * 0.4,
        size0: size * 0.25,
        size1: size * (0.55 + Math.random() * 0.4),
        c0: FIRE[0],
        c1: FIRE[1 + (i % 2)],
        gravity: 0,
        drag: 2.5,
      });
      this.smoke.spawn({
        pos: pos.clone().add(this.rand(size * 0.3)),
        vel: this.rand(size * 0.6).add(new THREE.Vector3(0, size * 0.3, 0)),
        life: 1.4 + Math.random() * 0.8,
        size0: size * 0.2,
        size1: size * 0.7,
        c0: SMOKE_DARK,
        c1: SMOKE_LIGHT,
        gravity: -2,
        drag: 1.2,
      }, this.particles);
    }
  }

  muzzle(pos: THREE.Vector3): void {
    this.fire.spawn({ pos: pos.clone(), vel: new THREE.Vector3(), life: 0.05, size0: 0.9, size1: 1.4, c0: FIRE[0], c1: FIRE[1], gravity: 0, drag: 0 });
  }

  flare(pos: THREE.Vector3, vel: THREE.Vector3): void {
    for (let i = 0; i < 6; i++) {
      this.fire.spawn({
        pos: pos.clone(),
        vel: vel.clone().multiplyScalar(0.6).add(this.rand(25)).add(new THREE.Vector3((i % 2 ? 1 : -1) * 30, -10, 0)),
        life: 2.2,
        size0: 1.6,
        size1: 1.0,
        c0: new THREE.Color(0xffffff),
        c1: FIRE[1],
        gravity: 12,
        drag: 0.6,
      });
    }
  }

  splash(pos: THREE.Vector3): void {
    const n = Math.max(3, Math.round(10 * this.particles));
    for (let i = 0; i < n; i++) {
      this.smoke.spawn({
        pos: new THREE.Vector3(pos.x, 1, pos.z).add(this.rand(6)),
        vel: this.rand(8).add(new THREE.Vector3(0, 18 + Math.random() * 10, 0)),
        life: 1.0,
        size0: 2,
        size1: 5,
        c0: WATER,
        c1: WATER,
        gravity: 30,
        drag: 0.5,
      }, this.particles);
    }
  }

  /** Draws bullets as tracers and missiles as bodies, and lays smoke trails behind missiles. */
  syncProjectiles(bullets: Bullet[], missiles: Missile[]): void {
    const d = this.dummy;
    const n = Math.min(bullets.length, 400);
    for (let i = 0; i < n; i++) {
      const b = bullets[i];
      d.position.copy(b.pos);
      d.lookAt(b.pos.x + b.vel.x, b.pos.y + b.vel.y, b.pos.z + b.vel.z);
      d.scale.set(1, 1, 16);
      d.updateMatrix();
      this.tracers.setMatrixAt(i, d.matrix);
      this.tracers.setColorAt(i, TRACER_COLORS[b.owner]);
    }
    this.tracers.count = n;
    this.tracers.instanceMatrix.needsUpdate = true;
    if (this.tracers.instanceColor) this.tracers.instanceColor.needsUpdate = true;

    const trail = (this.trailToggle = (this.trailToggle + 1) % (this.particles < 0.5 ? 3 : 2)) === 0;
    const m = Math.min(missiles.length, 96);
    for (let i = 0; i < m; i++) {
      const ms = missiles[i];
      d.position.copy(ms.pos);
      d.lookAt(ms.pos.x + ms.vel.x, ms.pos.y + ms.vel.y, ms.pos.z + ms.vel.z);
      d.scale.set(1, 1, 1);
      d.updateMatrix();
      this.missileMesh.setMatrixAt(i, d.matrix);
      if (trail) {
        this.smoke.spawn({
          pos: ms.pos.clone().addScaledVector(ms.vel, -0.01),
          vel: this.rand(1.5),
          life: 1.1,
          size0: 1.0,
          size1: 3.2,
          c0: SMOKE_LIGHT,
          c1: SMOKE_LIGHT,
          gravity: -1,
          drag: 0.8,
        }, this.particles);
      }
    }
    this.missileMesh.count = m;
    this.missileMesh.instanceMatrix.needsUpdate = true;
  }

  update(dt: number): void {
    this.fire.update(dt);
    this.smoke.update(dt);
  }

  clear(): void {
    this.fire.clear();
    this.smoke.clear();
    this.tracers.count = 0;
    this.missileMesh.count = 0;
  }
}
