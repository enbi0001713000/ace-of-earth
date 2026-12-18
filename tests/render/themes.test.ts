import { DirectionalLight, HemisphereLight, Mesh, PerspectiveCamera, Scene, Sphere } from 'three';
import { describe, expect, test } from 'vitest';
import { THEME_IDS } from '../../src/core/types';
import { QUALITY } from '../../src/render/quality';
import { BASE_FAR } from '../../src/render/renderer';
import { buildEnvironment } from '../../src/render/themes';

describe('buildEnvironment', () => {
  test.each(THEME_IDS)('%s: the sky dome and sun stay inside the far plane at the lowest quality', (theme) => {
    const scene = new Scene();
    const env = buildEnvironment(theme, scene, { hemi: new HemisphereLight(), sun: new DirectionalLight() });
    env.setDrawDistance(QUALITY.low.drawDistance);
    const cam = new PerspectiveCamera(70, 16 / 9, 0.5, BASE_FAR * QUALITY.low.drawDistance);
    cam.position.set(0, 600, 3000);
    cam.updateMatrixWorld(true);
    env.update(0, cam);
    env.group.updateMatrixWorld(true);
    for (const name of ['sky', 'sun']) {
      const mesh = env.group.getObjectByName(name) as Mesh | undefined;
      expect(mesh, name).toBeDefined();
      mesh!.geometry.computeBoundingSphere();
      const s = (mesh!.geometry.boundingSphere as Sphere).clone().applyMatrix4(mesh!.matrixWorld);
      expect(s.center.distanceTo(cam.position) + s.radius, name).toBeLessThan(cam.far);
    }
  });
});
