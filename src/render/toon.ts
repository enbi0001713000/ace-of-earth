import * as THREE from 'three';

let gradient: THREE.DataTexture | null = null;

/** Three-step light ramp shared by every toon material. */
function gradientMap(): THREE.DataTexture {
  if (!gradient) {
    const data = new Uint8Array([90, 90, 90, 255, 170, 170, 170, 255, 255, 255, 255, 255]);
    gradient = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
    gradient.minFilter = THREE.NearestFilter;
    gradient.magFilter = THREE.NearestFilter;
    gradient.generateMipmaps = false;
    gradient.needsUpdate = true;
  }
  return gradient;
}

const toonCache = new Map<string, THREE.MeshToonMaterial>();

/** Shared toon material per colour. For a faceted look, give the geometry flat normals (`flatNormals`). */
export function toonMaterial(color: number, opts: { emissive?: number } = {}): THREE.MeshToonMaterial {
  const key = `${color}:${opts.emissive ?? 0}`;
  let m = toonCache.get(key);
  if (!m) {
    m = new THREE.MeshToonMaterial({ color, gradientMap: gradientMap(), emissive: opts.emissive ?? 0x000000 });
    toonCache.set(key, m);
  }
  return m;
}

/** Per-face normals, so toon bands follow the facets. */
export function flatNormals<T extends THREE.BufferGeometry>(geo: T): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  return g;
}

const outlineCache = new Map<number, THREE.MeshBasicMaterial>();

/** Black back faces pushed out along their normals: the classic inverted-hull outline. */
function outlineMaterial(thickness: number): THREE.MeshBasicMaterial {
  let m = outlineCache.get(thickness);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color: 0x0b0d12, side: THREE.BackSide });
    m.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\ntransformed += normalize(normal) * ${thickness.toFixed(4)};`,
      );
    };
    m.customProgramCacheKey = () => `outline-${thickness}`;
    outlineCache.set(thickness, m);
  }
  return m;
}

/** Wraps a mesh in a group with an outline hull; the hull is tagged `userData.outline` for quality toggling. */
export function withOutline(mesh: THREE.Mesh, thickness = 0.12): THREE.Group {
  const group = new THREE.Group();
  group.add(mesh);
  const hull = new THREE.Mesh(mesh.geometry, outlineMaterial(thickness));
  hull.position.copy(mesh.position);
  hull.quaternion.copy(mesh.quaternion);
  hull.scale.copy(mesh.scale);
  hull.userData.outline = true;
  hull.castShadow = false;
  group.add(hull);
  return group;
}

export function setOutlines(root: THREE.Object3D, visible: boolean): void {
  root.traverse((o) => {
    if (o.userData.outline) o.visible = visible;
  });
}
