import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { AircraftId } from '../core/types';
import { toonMaterial } from './toon';

export type ModelId = AircraftId | 'enemy-fighter' | 'enemy-leader' | 'bomber' | 'heavy-bomber' | 'transport' | 'harbor';

// Palette: allies are white and blue, enemies black and red (design doc 6.13 / plan Task 11).
const C = {
  allyBody: 0xeef2f7,
  allyAccent: 0x2f6fde,
  allyDeep: 0x1d3f8f,
  enemyBody: 0x26262b,
  enemyAccent: 0xd0343f,
  glass: 0x24476f,
  metal: 0x5b6068,
  dark: 0x1a1c20,
  glow: 0xffa040,
  concrete: 0x9aa0a8,
  roofBlue: 0x3f6fb5,
  roofRed: 0xb5483f,
  crane: 0xe0602e,
  tank: 0xe8e8e0,
  hull: 0x3b4c63,
} as const;

interface Xf {
  pos?: [number, number, number];
  rot?: [number, number, number];
  scale?: [number, number, number];
}

/** Collects parts by colour and merges them into one mesh per colour plus a single outline hull. */
class ModelBuilder {
  private readonly byColor = new Map<string, { color: number; emissive: boolean; geoms: THREE.BufferGeometry[] }>();
  private readonly outlined: THREE.BufferGeometry[] = [];

  constructor(private readonly outline: number) {}

  add(geom: THREE.BufferGeometry, color: number, xf: Xf = {}, opts: { outline?: boolean; emissive?: boolean } = {}): this {
    const g = (geom.index ? geom.toNonIndexed() : geom.clone()) as THREE.BufferGeometry;
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((g.attributes.position.count) * 2), 2));
    g.clearGroups();
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(...(xf.pos ?? [0, 0, 0])),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...(xf.rot ?? [0, 0, 0]))),
      new THREE.Vector3(...(xf.scale ?? [1, 1, 1])),
    );
    g.applyMatrix4(m);
    const key = `${color}:${opts.emissive ? 1 : 0}`;
    const entry = this.byColor.get(key) ?? { color, emissive: !!opts.emissive, geoms: [] };
    entry.geoms.push(g);
    this.byColor.set(key, entry);
    if (opts.outline !== false && !opts.emissive) this.outlined.push(g);
    return this;
  }

  build(): THREE.Group {
    const group = new THREE.Group();
    for (const { color, emissive, geoms } of this.byColor.values()) {
      const merged = mergeGeometries(geoms, false)!;
      const mat = emissive ? new THREE.MeshBasicMaterial({ color }) : toonMaterial(color);
      group.add(new THREE.Mesh(merged, mat));
    }
    if (this.outlined.length && this.outline > 0) {
      const positions = this.outlined.map((g) => {
        const p = new THREE.BufferGeometry();
        p.setAttribute('position', g.attributes.position.clone());
        return p;
      });
      const hullGeom = mergeVertices(mergeGeometries(positions, false)!, 1e-3);
      hullGeom.computeVertexNormals();
      const hull = new THREE.Mesh(hullGeom, outlineMat(this.outline));
      hull.userData.outline = true;
      group.add(hull);
    }
    return group;
  }
}

const outlineMats = new Map<number, THREE.MeshBasicMaterial>();
function outlineMat(thickness: number): THREE.MeshBasicMaterial {
  let m = outlineMats.get(thickness);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color: 0x0b0d12, side: THREE.BackSide });
    m.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\ntransformed += normalize(normal) * ${thickness.toFixed(4)};`,
      );
    };
    m.customProgramCacheKey = () => `model-outline-${thickness}`;
    outlineMats.set(thickness, m);
  }
  return m;
}

/** A flat plate in the XZ plane from a polygon given as [x, z] pairs, `t` thick. */
function plate(points: [number, number][], t: number): THREE.BufferGeometry {
  const shape = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, z)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false });
  g.rotateX(Math.PI / 2); // shape y → world z, extrusion → world -y
  g.translate(0, t / 2, 0);
  return g;
}

/** A vertical fin in the YZ plane from [z, y] pairs, `t` thick. */
function fin(points: [number, number][], t: number): THREE.BufferGeometry {
  const shape = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false });
  g.rotateY(-Math.PI / 2); // shape x → world z, extrusion → world -x
  g.translate(t / 2, 0, 0);
  return g;
}

/** Mirror a half-wing outline (root → tip, x > 0) into a full symmetric polygon. */
function mirrored(half: [number, number][]): [number, number][] {
  return [...half, ...half.slice().reverse().map(([x, z]) => [-x, z] as [number, number])];
}

const tube = (rTop: number, rBottom: number, len: number, seg = 12) => {
  const g = new THREE.CylinderGeometry(rTop, rBottom, len, seg);
  g.rotateX(-Math.PI / 2); // axis along z; +y end → -z
  return g;
};
const noseCone = (r: number, len: number, seg = 12) => {
  const g = new THREE.ConeGeometry(r, len, seg);
  g.rotateX(-Math.PI / 2); // tip toward -z
  return g;
};

interface JetSpec {
  length: number;
  radius: number;
  /** Half wing: root leading edge → tip leading edge → tip trailing edge → root trailing edge, [x, z]. */
  wing: [number, number][];
  canard?: [number, number][];
  twinTail: boolean;
  twinEngine: boolean;
  body: number;
  accent: number;
  outline: number;
}

const JETS: Record<string, JetSpec> = {
  // Standard swept wing.
  'EF-01': {
    length: 15, radius: 0.85, twinTail: false, twinEngine: false, body: C.allyBody, accent: C.allyAccent, outline: 0.09,
    wing: [[0.7, -0.6], [6.4, 2.6], [6.4, 3.6], [0.7, 4.0]],
  },
  // Slender forward-swept wing.
  'EF-02': {
    length: 15.5, radius: 0.7, twinTail: false, twinEngine: false, body: C.allyBody, accent: 0x29a3d9, outline: 0.08,
    wing: [[0.6, 1.4], [5.8, -0.8], [5.8, 0.4], [0.6, 4.0]],
    canard: [[0.5, -3.6], [1.9, -3.0], [1.9, -2.6], [0.5, -2.4]],
  },
  'EF-03': {
    length: 17, radius: 1.1, twinTail: true, twinEngine: true, body: C.allyBody, accent: C.allyDeep, outline: 0.1,
    wing: [[0.9, -0.8], [7.2, 2.2], [7.2, 3.8], [0.9, 4.4]],
  },
  'EF-04': {
    length: 17.5, radius: 0.95, twinTail: true, twinEngine: true, body: C.allyBody, accent: 0x3aa0c8, outline: 0.09,
    wing: [[0.8, -1.4], [6.0, 2.8], [6.0, 3.8], [0.8, 4.2]],
  },
  'EF-05': {
    length: 18, radius: 1.0, twinTail: true, twinEngine: true, body: C.allyBody, accent: 0xd4a52a, outline: 0.1,
    wing: [[0.9, -2.0], [6.8, 3.0], [6.8, 4.0], [0.9, 4.4]],
    canard: [[0.7, -4.6], [2.6, -3.8], [2.6, -3.3], [0.7, -3.1]],
  },
  // Enemy delta.
  'enemy-fighter': {
    length: 15, radius: 0.85, twinTail: false, twinEngine: false, body: C.enemyBody, accent: C.enemyAccent, outline: 0.09,
    wing: [[0.7, -2.4], [5.6, 3.4], [5.6, 4.0], [0.7, 4.2]],
  },
  'enemy-leader': {
    length: 18, radius: 1.0, twinTail: true, twinEngine: true, body: C.enemyBody, accent: C.enemyAccent, outline: 0.11,
    wing: [[0.9, -2.6], [7.0, 3.4], [7.0, 4.4], [0.9, 4.6]],
    canard: [[0.7, -5.0], [2.8, -4.2], [2.8, -3.7], [0.7, -3.4]],
  },
};

function buildJet(s: JetSpec): THREE.Group {
  const b = new ModelBuilder(s.outline);
  const L = s.length;
  const r = s.radius;
  const bodyLen = L * 0.62;
  const noseLen = L * 0.3;
  const tailZ = bodyLen / 2;
  b.add(tube(r * 0.92, r, bodyLen), s.body);
  b.add(noseCone(r * 0.92, noseLen), s.body, { pos: [0, 0, -(bodyLen + noseLen) / 2] });
  b.add(noseCone(r * 0.35, noseLen * 0.35), s.accent, { pos: [0, 0, -(bodyLen / 2 + noseLen * 0.85)] });
  b.add(new THREE.SphereGeometry(r * 0.75, 12, 8), C.glass, { pos: [0, r * 0.7, -L * 0.24], scale: [0.85, 0.75, 2.4] });

  const wingT = 0.22;
  b.add(plate(mirrored(s.wing), wingT), s.body, { pos: [0, -r * 0.2, 0] });
  // Accent wing tips.
  const [, tipLe, tipTe] = s.wing;
  const tip: [number, number][] = [[tipLe[0] - 1.1, tipLe[1] - (tipLe[1] - s.wing[0][1]) * 0.18], [tipLe[0], tipLe[1]], [tipTe[0], tipTe[1]], [tipTe[0] - 1.1, tipTe[1] + (s.wing[3][1] - tipTe[1]) * 0.15]];
  b.add(plate(tip, wingT + 0.04), s.accent, { pos: [0, -r * 0.2, 0] });
  b.add(plate(tip.map(([x, z]) => [-x, z] as [number, number]).reverse(), wingT + 0.04), s.accent, { pos: [0, -r * 0.2, 0] });
  if (s.canard) b.add(plate(mirrored(s.canard), 0.16), s.accent, { pos: [0, 0, 0] });

  // Tailplanes.
  b.add(plate(mirrored([[0.6, tailZ - 2.0], [3.0, tailZ - 0.2], [3.0, tailZ + 0.6], [0.6, tailZ + 0.8]]), 0.16), s.body, { pos: [0, 0, 0] });
  // Fins.
  const finPts: [number, number][] = [[tailZ - 2.6, 0], [tailZ + 0.6, 0], [tailZ + 1.0, 3.0], [tailZ - 0.4, 3.0]];
  if (s.twinTail) {
    b.add(fin(finPts, 0.16), s.accent, { pos: [r * 0.8, r * 0.4, 0], rot: [0, 0, -0.25] });
    b.add(fin(finPts, 0.16), s.accent, { pos: [-r * 0.8, r * 0.4, 0], rot: [0, 0, 0.25] });
  } else {
    b.add(fin(finPts, 0.18), s.accent, { pos: [0, r * 0.6, 0] });
  }
  // Engines and exhaust glow.
  const nozzles = s.twinEngine ? [-r * 0.5, r * 0.5] : [0];
  for (const x of nozzles) {
    b.add(tube(r * 0.55, r * 0.5, 1.2), C.dark, { pos: [x, 0, tailZ + 0.5] });
    b.add(new THREE.CircleGeometry(r * 0.42, 12), C.glow, { pos: [x, 0, tailZ + 1.12] }, { emissive: true });
  }
  return b.build();
}

function buildBomber(heavy: boolean): THREE.Group {
  const k = heavy ? 1.55 : 1;
  const b = new ModelBuilder(heavy ? 0.3 : 0.2);
  const L = 34 * k;
  const r = 2.2 * k;
  b.add(tube(r, r, L * 0.75), C.enemyBody);
  b.add(noseCone(r, L * 0.18), C.enemyBody, { pos: [0, 0, -L * 0.465] });
  b.add(new THREE.SphereGeometry(r * 0.6, 12, 8), C.glass, { pos: [0, r * 0.55, -L * 0.36], scale: [1, 0.6, 1.6] });
  b.add(tube(r * 0.6, r * 0.2, L * 0.2), C.enemyBody, { pos: [0, r * 0.2, L * 0.47] });
  const span = 20 * k;
  b.add(plate(mirrored([[r, -3 * k], [span, 0.5 * k], [span, 3.5 * k], [r, 4 * k]]), 0.6 * k), C.enemyBody, { pos: [0, 0, 0] });
  b.add(plate(mirrored([[span - 3 * k, 0.1 * k], [span, 0.5 * k], [span, 3.5 * k], [span - 3 * k, 3.6 * k]]), 0.7 * k), C.enemyAccent);
  const engines = heavy ? [6, 12] : [7];
  for (const ex of engines) {
    for (const side of [-1, 1]) {
      b.add(tube(1.1 * k, 1.0 * k, 5 * k), C.metal, { pos: [side * ex * k, -1.0 * k, 0] });
      b.add(new THREE.CircleGeometry(0.8 * k, 10), C.glow, { pos: [side * ex * k, -1.0 * k, 2.55 * k] }, { emissive: true });
    }
  }
  const tz = L * 0.42;
  b.add(plate(mirrored([[0.5, tz - 3 * k], [7 * k, tz], [7 * k, tz + 2 * k], [0.5, tz + 2.4 * k]]), 0.4 * k), C.enemyBody);
  const finPts: [number, number][] = [[tz - 4 * k, 0], [tz + 2.5 * k, 0], [tz + 3 * k, 6 * k], [tz, 6 * k]];
  if (heavy) {
    b.add(fin(finPts, 0.4 * k), C.enemyAccent, { pos: [6 * k, 0.5 * k, 0] });
    b.add(fin(finPts, 0.4 * k), C.enemyAccent, { pos: [-6 * k, 0.5 * k, 0] });
  } else {
    b.add(fin(finPts, 0.4 * k), C.enemyAccent, { pos: [0, r * 0.6, 0] });
  }
  return b.build();
}

function buildTransport(): THREE.Group {
  const b = new ModelBuilder(0.22);
  const L = 40;
  const r = 3;
  b.add(tube(r, r, L * 0.72), C.allyBody);
  b.add(noseCone(r, L * 0.14), C.allyBody, { pos: [0, 0, -L * 0.43] });
  b.add(new THREE.SphereGeometry(r * 0.55, 12, 8), C.glass, { pos: [0, r * 0.6, -L * 0.37], scale: [1.2, 0.5, 1.2] });
  b.add(tube(r * 0.8, r * 0.3, L * 0.22), C.allyBody, { pos: [0, r * 0.3, L * 0.47] });
  // High wing.
  b.add(plate(mirrored([[r * 0.5, -3], [22, -1], [22, 2.5], [r * 0.5, 3.5]]), 0.7), C.allyBody, { pos: [0, r * 0.9, -2] });
  b.add(new THREE.BoxGeometry(r * 2.05, 0.6, L * 0.6), C.allyAccent, { pos: [0, 0, 0] });
  for (const ex of [7, 14]) {
    for (const side of [-1, 1]) {
      b.add(tube(1.1, 1.0, 4.5), C.metal, { pos: [side * ex, r * 0.3, -3] });
      b.add(new THREE.CircleGeometry(0.8, 10), C.glow, { pos: [side * ex, r * 0.3, -0.7] }, { emissive: true });
    }
  }
  // T-tail.
  const tz = L * 0.47;
  b.add(fin([[tz - 4, 0], [tz + 2, 0], [tz + 3, 7], [tz, 7]], 0.5), C.allyAccent, { pos: [0, r * 0.5, 0] });
  b.add(plate(mirrored([[0.3, tz - 1], [7, tz + 1.5], [7, tz + 3], [0.3, tz + 3.2]]), 0.4), C.allyBody, { pos: [0, r * 0.5 + 7, 0] });
  return b.build();
}

function buildHarbor(): THREE.Group {
  const b = new ModelBuilder(0.45);
  // Quay slab: the facility sits on the water's edge; the land continues south (+z).
  b.add(new THREE.BoxGeometry(320, 4, 200), C.concrete, { pos: [0, 1, 40] });
  // Piers reaching north into the water.
  for (const x of [-110, -20, 70]) b.add(new THREE.BoxGeometry(26, 3, 120), C.concrete, { pos: [x, 0.5, -110] });
  // Warehouses.
  const sheds: [number, number, number, number][] = [
    [-100, 70, 60, 34], [-30, 80, 50, 30], [40, 70, 60, 36], [110, 85, 40, 26],
  ];
  sheds.forEach(([x, z, w, d], i) => {
    b.add(new THREE.BoxGeometry(w, 14, d), 0xd9d4c8, { pos: [x, 10, z] });
    b.add(new THREE.BoxGeometry(w + 2, 2, d + 2), i % 2 ? C.roofRed : C.roofBlue, { pos: [x, 18, z] });
  });
  // Fuel tanks.
  for (const [x, z] of [[120, -10], [140, 20], [100, 25]] as const) {
    b.add(new THREE.CylinderGeometry(11, 11, 14, 16), C.tank, { pos: [x, 10, z] });
  }
  // Gantry cranes along the quay edge.
  for (const x of [-120, -60, 0, 60]) {
    const y0 = 3;
    for (const dx of [-8, 8]) for (const dz of [-6, 6]) b.add(new THREE.BoxGeometry(1.6, 30, 1.6), C.crane, { pos: [x + dx, y0 + 15, -50 + dz] });
    b.add(new THREE.BoxGeometry(20, 3, 16), C.crane, { pos: [x, y0 + 31, -50] });
    b.add(new THREE.BoxGeometry(3, 2.4, 60), C.crane, { pos: [x, y0 + 33, -70] });
    b.add(new THREE.BoxGeometry(6, 5, 6), 0xf2f2f2, { pos: [x, y0 + 35, -44] });
  }
  // A docked cargo ship.
  b.add(new THREE.BoxGeometry(22, 10, 110), C.hull, { pos: [-65, 0, -120] });
  b.add(new THREE.BoxGeometry(16, 12, 16), 0xf2f2f2, { pos: [-65, 11, -80] });
  b.add(new THREE.BoxGeometry(18, 6, 60), C.roofRed, { pos: [-65, 8, -130] });
  return b.build();
}

const protos = new Map<ModelId, THREE.Group>();

/** Builds (once) and clones a procedural model. The nose points to −z. */
export function buildModel(id: ModelId): THREE.Group {
  let proto = protos.get(id);
  if (!proto) {
    if (id === 'bomber' || id === 'heavy-bomber') proto = buildBomber(id === 'heavy-bomber');
    else if (id === 'transport') proto = buildTransport();
    else if (id === 'harbor') proto = buildHarbor();
    else proto = buildJet(JETS[id]);
    protos.set(id, proto);
  }
  return proto.clone();
}
