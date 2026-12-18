import * as THREE from 'three';
import { THEME_IDS, type ThemeId } from './core/types';
import { GameRenderer } from './render/renderer';
import { buildModel, type ModelId } from './render/models';

declare global {
  interface Window {
    __aoe?: { drawCalls: () => number; [key: string]: unknown };
  }
}

function fullCanvas(root: HTMLElement): HTMLCanvasElement {
  root.innerHTML = '';
  const canvas = document.createElement('canvas');
  canvas.className = 'game-canvas';
  root.appendChild(canvas);
  return canvas;
}

/** `?debug=render&theme=<id>`: a still scene with every model, no World running. */
function renderShowcase(root: HTMLElement, theme: ThemeId): void {
  const canvas = fullCanvas(root);
  const renderer = new GameRenderer(canvas, theme);
  const lineup: [ModelId, number, number, number][] = [
    ['EF-01', -24, 120, 0],
    ['EF-02', 0, 120, 0],
    ['enemy-fighter', 24, 120, 0],
    ['enemy-leader', 50, 122, -6],
    ['bomber', -60, 128, -90],
    ['heavy-bomber', 20, 135, -120],
    ['transport', 105, 128, -95],
    ['harbor', 0, 0, -520],
  ];
  for (const [id, x, y, z] of lineup) {
    const m = buildModel(id);
    m.position.set(x, y, z);
    m.rotation.y = id === 'harbor' ? 0 : 0.65;
    renderer.scene.add(m);
  }
  renderer.camera.position.set(12, 150, 95);
  renderer.camera.lookAt(new THREE.Vector3(12, 105, -60));
  const resize = () => renderer.resize(root.clientWidth || innerWidth, root.clientHeight || innerHeight);
  resize();
  addEventListener('resize', resize);
  const loop = () => {
    renderer.render();
    requestAnimationFrame(loop);
  };
  loop();
  window.__aoe = { drawCalls: () => renderer.drawCalls };
}

/** Handles `?debug=…` URLs; returns false when the URL is not a debug URL. */
export function runDebug(params: URLSearchParams, root: HTMLElement): boolean {
  const mode = params.get('debug');
  if (mode === 'render') {
    const t = params.get('theme') as ThemeId | null;
    renderShowcase(root, t && (THEME_IDS as readonly string[]).includes(t) ? t : 'ocean-day');
    return true;
  }
  return false;
}
