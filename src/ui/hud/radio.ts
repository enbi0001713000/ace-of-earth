import type { Line } from '../../core/script';
import { CHARACTERS } from '../../data';

/** Seconds a subtitle stays up. */
export function lineDuration(line: Line): number {
  return Math.max(2.5, [...line.text].length * 0.09);
}

const NAMES = Object.fromEntries(CHARACTERS.map((c) => [c.id, c.alias]));

/** Radio subtitles with a face icon, top left. Works headless (root = null) for tests. */
export class RadioPanel {
  private readonly queue: Line[] = [];
  private shown: Line | null = null;
  private elapsed = 0;
  private readonly el: HTMLElement | null = null;

  constructor(root: HTMLElement | null) {
    if (root) {
      this.el = document.createElement('div');
      this.el.className = 'hud-radio';
      this.el.dataset.hud = 'radio';
      this.el.setAttribute('aria-live', 'polite');
      root.appendChild(this.el);
    }
  }

  get current(): Line | null {
    return this.shown;
  }

  push(lines: Line[]): void {
    this.queue.push(...lines);
    if (!this.shown) this.next();
  }

  update(dt: number): void {
    if (!this.shown) return;
    this.elapsed += dt;
    if (this.elapsed >= lineDuration(this.shown)) this.next();
  }

  clear(): void {
    this.queue.length = 0;
    this.shown = null;
    this.render();
  }

  private next(): void {
    this.shown = this.queue.shift() ?? null;
    this.elapsed = 0;
    this.render();
  }

  private render(): void {
    if (!this.el) return;
    const l = this.shown;
    this.el.classList.toggle('show', !!l);
    if (!l) return;
    this.el.innerHTML = '';
    const face = document.createElement('img');
    face.className = 'radio-face';
    face.alt = '';
    face.src = `${import.meta.env.BASE_URL}images/face-${l.speaker}.webp`;
    const body = document.createElement('div');
    body.className = 'radio-body';
    const name = document.createElement('div');
    name.className = 'radio-name';
    name.textContent = NAMES[l.speaker] ?? l.speaker;
    const text = document.createElement('div');
    text.className = 'radio-text';
    text.textContent = l.text;
    body.append(name, text);
    this.el.append(face, body);
  }
}
