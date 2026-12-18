import * as THREE from 'three';
import type { ThemeId, Vec3 } from '../core/types';
import { flatNormals, toonMaterial } from './toon';

export interface ThemeDef {
  skyTop: number;
  skyHorizon: number;
  fog: number;
  fogNear: number;
  fogFar: number;
  sunDir: Vec3;
  sun: number;
  ambient: number;
  surface: 'sea' | 'harbor';
  storm: boolean;
  /** Sea surface colour. */
  sea: number;
}

export const THEMES: Record<ThemeId, ThemeDef> = {
  // A bright southern sea.
  'ocean-day': {
    skyTop: 0x2f7fd8, skyHorizon: 0xc4e6ff, fog: 0xc4e6ff, fogNear: 1500, fogFar: 9000,
    sunDir: [0.4, 0.75, -0.5], sun: 0xfff3dc, ambient: 0xa9cdf5, surface: 'sea', storm: false, sea: 0x1f78b8,
  },
  // Harbour at sunset.
  'harbor-dusk': {
    skyTop: 0x3b2d6e, skyHorizon: 0xff9a5c, fog: 0xe58a6a, fogNear: 1200, fogFar: 7500,
    sunDir: [-0.55, 0.18, -0.8], sun: 0xffb27a, ambient: 0x7a6496, surface: 'harbor', storm: false, sea: 0x3a5288,
  },
  // Dark sea under cumulonimbus; short fog and lightning.
  'storm-ocean': {
    skyTop: 0x1b232d, skyHorizon: 0x4c5864, fog: 0x47525c, fogNear: 300, fogFar: 3600,
    sunDir: [0.2, 0.9, 0.1], sun: 0x9aa6b2, ambient: 0x56616c, surface: 'sea', storm: true, sea: 0x26384a,
  },
};

export interface Environment {
  group: THREE.Group;
  update(dt: number, camera: THREE.Camera): void;
  setDrawDistance(mul: number): void;
  setParticles(mul: number): void;
}

const TILE = 4000;
const SKY_RADIUS = 1000;
const SUN_DISTANCE = 900;

function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function skyDome(theme: ThemeDef): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(theme.skyTop) },
      horizon: { value: new THREE.Color(theme.skyHorizon) },
      flash: { value: 0 },
    },
    vertexShader: `varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform float flash; varying vec3 vDir;
      void main() { float h = clamp(vDir.y, 0.0, 1.0); vec3 c = mix(horizon, top, pow(h, 0.6));
      if (vDir.y < 0.0) c = horizon; gl_FragColor = vec4(c + flash * vec3(0.55, 0.6, 0.7), 1.0); }`,
  });
  // Small and drawn first without writing depth, so everything else draws over it; it must stay inside
  // the far plane at every quality level or its middle gets clipped away.
  const dome = new THREE.Mesh(new THREE.SphereGeometry(SKY_RADIUS, 32, 16), mat);
  dome.name = 'sky';
  dome.renderOrder = -2;
  dome.frustumCulled = false;
  return dome;
}

/** Periodic whitecap pattern: N points per tile, rendered in 3×3 tiles that snap to the tile grid. */
function whitecaps(theme: ThemeDef, perTile: number): THREE.InstancedMesh {
  const geo = new THREE.CircleGeometry(1, 7);
  geo.rotateX(-Math.PI / 2);
  const color = new THREE.Color(theme.sea).lerp(new THREE.Color(0xffffff), theme.storm ? 0.25 : 0.38);
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color }), perTile * 9);
  const rng = seeded(7);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  for (let i = 0; i < perTile; i++) {
    const x = (rng() - 0.5) * TILE;
    const z = (rng() - 0.5) * TILE;
    const s = 3 + rng() * 7;
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng() * Math.PI);
    for (let t = 0; t < 9; t++) {
      const tx = ((t % 3) - 1) * TILE;
      const tz = (Math.floor(t / 3) - 1) * TILE;
      m.compose(new THREE.Vector3(x + tx, 0.3, z + tz), q, new THREE.Vector3(s * 2.4, 1, s));
      mesh.setMatrixAt(i * 9 + t, m);
    }
  }
  mesh.frustumCulled = false;
  return mesh;
}

function clouds(theme: ThemeDef): THREE.InstancedMesh {
  const storm = theme.storm;
  const rng = seeded(storm ? 31 : 17);
  const nClouds = storm ? 26 : 36;
  const puffs: THREE.Matrix4[] = [];
  for (let c = 0; c < nClouds; c++) {
    const r = 1500 + rng() * 6000;
    const a = rng() * Math.PI * 2;
    const cx = Math.cos(a) * r;
    const cz = Math.sin(a) * r;
    const base = storm ? 200 + rng() * 300 : 900 + rng() * 700;
    const size = storm ? 260 + rng() * 260 : 90 + rng() * 120;
    const n = storm ? 9 : 6;
    for (let i = 0; i < n; i++) {
      const up = storm ? i * size * 0.45 : rng() * size * 0.3;
      const p = new THREE.Vector3(cx + (rng() - 0.5) * size * 2.2, base + up, cz + (rng() - 0.5) * size * 1.4);
      const s = size * (0.6 + rng() * 0.5) * (storm ? 1 - i * 0.04 : 1);
      puffs.push(new THREE.Matrix4().compose(p, new THREE.Quaternion(), new THREE.Vector3(s * 1.3, s * 0.8, s)));
    }
  }
  const geo = flatNormals(new THREE.IcosahedronGeometry(1, 1));
  const mat = toonMaterial(storm ? 0x5d6772 : 0xffffff);
  const mesh = new THREE.InstancedMesh(geo, mat, puffs.length);
  puffs.forEach((m, i) => mesh.setMatrixAt(i, m));
  return mesh;
}

function harborLand(): THREE.Group {
  const g = new THREE.Group();
  const land = new THREE.Mesh(new THREE.BoxGeometry(12000, 4, 3600), toonMaterial(0x6f7d5a));
  land.position.set(0, -0.5, 140 + 1800);
  g.add(land);
  // City blocks behind the quay.
  const rng = seeded(5);
  const n = 220;
  const block = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), toonMaterial(0xffffff), n);
  const m = new THREE.Matrix4();
  const palette = [0xd8d2c4, 0xc2c8d0, 0xb9a68e, 0x9aa7b8, 0xe2dccf];
  for (let i = 0; i < n; i++) {
    const x = (rng() - 0.5) * 7000;
    const z = 400 + rng() * 2800;
    if (Math.abs(x) < 220 && z < 500) continue;
    const w = 30 + rng() * 50;
    const h = 10 + rng() * (Math.abs(x) < 1500 ? 70 : 30);
    m.compose(new THREE.Vector3(x, h / 2, z), new THREE.Quaternion(), new THREE.Vector3(w, h, w * (0.7 + rng() * 0.6)));
    block.setMatrixAt(i, m);
    block.setColorAt(i, new THREE.Color(palette[i % palette.length]));
  }
  g.add(block);
  // Low hills far south.
  for (let i = 0; i < 7; i++) {
    const hill = new THREE.Mesh(flatNormals(new THREE.ConeGeometry(900 + rng() * 600, 300 + rng() * 300, 7)), toonMaterial(0x4f5f48));
    hill.position.set(-4500 + i * 1500 + rng() * 400, 100, 4200 + rng() * 800);
    g.add(hill);
  }
  return g;
}

function rain(count: number): { mesh: THREE.LineSegments; positions: Float32Array } {
  const positions = new Float32Array(count * 6);
  const rng = seeded(11);
  for (let i = 0; i < count; i++) {
    const x = (rng() - 0.5) * 400;
    const y = (rng() - 0.5) * 300;
    const z = (rng() - 0.5) * 400;
    positions.set([x, y, z, x - 1.2, y - 9, z], i * 6);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mesh = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xaab8c6, transparent: true, opacity: 0.45, fog: false }));
  mesh.frustumCulled = false;
  return { mesh, positions };
}

export function buildEnvironment(
  id: ThemeId,
  scene: THREE.Scene,
  lights: { hemi: THREE.HemisphereLight; sun: THREE.DirectionalLight },
): Environment {
  const theme = THEMES[id];
  const group = new THREE.Group();
  scene.background = new THREE.Color(theme.skyHorizon);
  scene.fog = new THREE.Fog(theme.fog, theme.fogNear, theme.fogFar);
  lights.hemi.color.setHex(theme.ambient);
  lights.hemi.groundColor.setHex(theme.sea);
  lights.hemi.intensity = 1.4;
  lights.sun.color.setHex(theme.sun);
  lights.sun.intensity = theme.storm ? 1.2 : 2.4;
  lights.sun.position.set(...theme.sunDir).normalize().multiplyScalar(1000);
  const baseHemi = lights.hemi.intensity;

  const dome = skyDome(theme);
  group.add(dome);

  const sunDisc = new THREE.Mesh(
    new THREE.CircleGeometry(theme.storm ? 0 : SUN_DISTANCE * 0.042, 32),
    new THREE.MeshBasicMaterial({ color: theme.sun, fog: false, depthWrite: false }),
  );
  sunDisc.name = 'sun';
  sunDisc.renderOrder = -1;
  sunDisc.frustumCulled = false;
  const sunDir = new THREE.Vector3(...theme.sunDir).normalize();
  group.add(sunDisc);

  // Flat, unlit sea: its colour is set per theme and fog fades it into the horizon.
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(30000, 30000), new THREE.MeshBasicMaterial({ color: theme.sea }));
  sea.rotation.x = -Math.PI / 2;
  group.add(sea);

  const caps = whitecaps(theme, 160);
  group.add(caps);
  group.add(clouds(theme));
  if (theme.surface === 'harbor') group.add(harborLand());

  let rainFx: ReturnType<typeof rain> | null = null;
  const RAIN_MAX = 1600;
  if (theme.storm) {
    rainFx = rain(RAIN_MAX);
    group.add(rainFx.mesh);
  }

  const rng = seeded(3);
  let nextFlash = 3 + rng() * 5;
  let flashLeft = 0;
  let farMul = 1;

  return {
    group,
    update(dt, camera) {
      const cam = camera.position;
      dome.position.copy(cam);
      sunDisc.position.copy(cam).addScaledVector(sunDir, SUN_DISTANCE);
      sunDisc.lookAt(cam);
      sea.position.set(cam.x, 0, cam.z);
      caps.position.set(Math.round(cam.x / TILE) * TILE, 0, Math.round(cam.z / TILE) * TILE);
      if (rainFx) {
        rainFx.mesh.position.copy(cam);
        const p = rainFx.positions;
        const fall = 260 * dt;
        for (let i = 0; i < p.length; i += 6) {
          p[i + 1] -= fall;
          p[i + 4] -= fall;
          if (p[i + 4] < -150) {
            p[i + 1] += 300;
            p[i + 4] += 300;
          }
        }
        rainFx.mesh.geometry.attributes.position.needsUpdate = true;
      }
      if (theme.storm) {
        nextFlash -= dt;
        if (nextFlash <= 0) {
          flashLeft = 0.12 + rng() * 0.12;
          nextFlash = 4 + rng() * 6;
        }
        flashLeft = Math.max(0, flashLeft - dt);
        const f = flashLeft > 0 ? 1 : 0;
        (dome.material as THREE.ShaderMaterial).uniforms.flash.value = f;
        lights.hemi.intensity = baseHemi * (1 + f * 2.5);
        const fog = scene.fog as THREE.Fog;
        fog.far = theme.fogFar * farMul * (1 + f * 0.8);
      }
    },
    setDrawDistance(mul) {
      farMul = mul;
      const fog = scene.fog as THREE.Fog;
      fog.near = theme.fogNear * mul;
      fog.far = theme.fogFar * mul;
    },
    setParticles(mul) {
      caps.count = Math.max(1, Math.floor(160 * mul)) * 9;
      if (rainFx) rainFx.mesh.geometry.setDrawRange(0, Math.floor(RAIN_MAX * mul) * 2);
    },
  };
}
