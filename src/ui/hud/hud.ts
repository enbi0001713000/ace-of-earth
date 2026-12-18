import type { HudState } from '../../game/world';
import type { Arrow } from './offscreen';
import type { Blip, BlipKind } from './radar';

export interface HudExtras {
  /** Screen position of the lock target, if any. */
  lockNdc?: { x: number; y: number } | null;
  /** Where the guns point (third-person view). Omitted: the screen centre; null: hidden. */
  aimNdc?: { x: number; y: number } | null;
  /** Edge arrow toward the nearest missile chasing the player. */
  missileArrow?: Arrow | null;
}

export type HudArrow = Arrow & { kind?: BlipKind };

const SVG_NS = 'http://www.w3.org/2000/svg';
const RADAR_R = 56;

const pct = (ndc: number, invert = false) => `${((invert ? 1 - ndc : ndc + 1) / 2) * 100}%`;

function blipShape(kind: BlipKind): SVGElement {
  let el: SVGElement;
  const s = kind === 'boss' ? 7 : kind === 'missile' ? 2 : 4.5;
  if (kind === 'enemy' || kind === 'boss') {
    el = document.createElementNS(SVG_NS, 'polygon');
    el.setAttribute('points', `0,${-s} ${s * 0.9},${s * 0.8} ${-s * 0.9},${s * 0.8}`);
  } else if (kind === 'protected') {
    el = document.createElementNS(SVG_NS, 'rect');
    el.setAttribute('x', String(-s));
    el.setAttribute('y', String(-s));
    el.setAttribute('width', String(s * 2));
    el.setAttribute('height', String(s * 2));
  } else {
    el = document.createElementNS(SVG_NS, 'circle');
    el.setAttribute('r', String(s));
  }
  return el;
}

/** The battle HUD, layered over the canvas. Every element carries data-hud="<name>". */
export class Hud {
  private readonly el: HTMLElement;
  private readonly q: <T extends HTMLElement = HTMLElement>(name: string) => T;
  private readonly arrowPool: HTMLElement[] = [];
  /** Radar markers are reused frame to frame, one pool per marker kind. */
  private readonly blipPool = new Map<BlipKind, SVGElement[]>();
  private readonly refs = new Map<string, HTMLElement>();
  private readonly radarGroup: SVGGElement;
  private readonly last = new Map<string, string>();
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(root: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'hud';
    this.el.dataset.hud = 'root';
    this.el.innerHTML = `
      <div class="hud-vignette" data-hud="vignette"></div>
      <div class="hud-status" data-hud="status">
        <div class="hud-hp" data-hud="hp"><span class="lbl">HP</span><div class="bar"><i></i></div></div>
        <div class="hud-row"><span class="lbl">MSL</span> <b data-hud="missiles">0</b>
          <span class="lbl gap">FLR</span> <span class="pips" data-hud="flares"></span></div>
      </div>
      <div class="hud-objective" data-hud="objective"><div class="obj-text"></div><div class="bar obj-bar"><i></i></div></div>
      <div class="hud-speed" data-hud="speed"><span class="lbl">SPD</span><b>0</b></div>
      <div class="hud-alt" data-hud="altitude"><span class="lbl">ALT</span><b>0</b></div>
      <div class="hud-reticle" data-hud="reticle"></div>
      <div class="hud-lock" data-hud="lock"></div>
      <div class="hud-nose" data-hud="nose">◇</div>
      <div class="hud-arrows" data-hud="arrows"></div>
      <div class="hud-warning" data-hud="warning">MISSILE</div>
      <div class="hud-missile-arrow" data-hud="missile-arrow"></div>
      <div class="hud-boundary" data-hud="boundary"></div>
      <div class="hud-toast" data-hud="toast"></div>
      <div class="hud-radar" data-hud="radar"></div>`;
    root.appendChild(this.el);
    // Looked up once, then cached: update() runs every frame.
    this.q = <T extends HTMLElement>(name: string) => this.ref(name, () => this.el.querySelector(`[data-hud="${name}"]`)) as T;

    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', `${-RADAR_R - 4} ${-RADAR_R - 4} ${(RADAR_R + 4) * 2} ${(RADAR_R + 4) * 2}`);
    svg.innerHTML = `<circle class="radar-ring" r="${RADAR_R}"/><circle class="radar-ring inner" r="${RADAR_R / 2}"/>
      <line class="radar-ring inner" x1="0" y1="${-RADAR_R}" x2="0" y2="${RADAR_R}"/>
      <line class="radar-ring inner" x1="${-RADAR_R}" y1="0" x2="${RADAR_R}" y2="0"/>
      <polygon class="radar-self" points="0,-6 4.5,5 0,2.5 -4.5,5"/>`;
    this.radarGroup = document.createElementNS(SVG_NS, 'g');
    svg.appendChild(this.radarGroup);
    this.q('radar').appendChild(svg);
  }

  private ref(key: string, find: () => Element | null): HTMLElement {
    let el = this.refs.get(key);
    if (!el) {
      el = find() as HTMLElement;
      this.refs.set(key, el);
    }
    return el;
  }

  /** A child of a HUD part, cached like the parts themselves. */
  private sub(name: string, selector: string): HTMLElement {
    return this.ref(`${name} ${selector}`, () => this.q(name).querySelector(selector));
  }

  /** Root element for panels that live inside the HUD (radio subtitles). */
  get element(): HTMLElement {
    return this.el;
  }

  private text(name: string, el: HTMLElement, value: string): void {
    if (this.last.get(name) === value) return;
    this.last.set(name, value);
    el.textContent = value;
  }

  private place(el: HTMLElement, ndc: { x: number; y: number } | null | undefined): void {
    el.style.display = ndc ? 'block' : 'none';
    if (!ndc) return;
    el.style.left = pct(ndc.x);
    el.style.top = pct(ndc.y, true);
  }

  update(s: HudState, arrows: HudArrow[], blips: Blip[], noseNdc: { x: number; y: number } | null, extras: HudExtras = {}): void {
    const hpBar = this.sub('hp', 'i');
    const hpRatio = Math.max(0, s.hp / s.maxHp);
    hpBar.style.width = `${hpRatio * 100}%`;
    this.q('hp').classList.toggle('low', hpRatio < 0.3);
    this.text('missiles', this.q('missiles'), String(s.missiles));
    const pips = '●'.repeat(s.flares) + '○'.repeat(Math.max(0, 3 - s.flares));
    this.text('flares', this.q('flares'), pips);
    this.q('flares').style.setProperty('--recharge', `${Math.round(s.flareRecharge * 100)}%`);
    this.text('speed', this.sub('speed', 'b'), String(Math.round(s.speed)));
    this.text('altitude', this.sub('altitude', 'b'), String(Math.round(s.altitude)));

    // Objective line and protected/escort bar.
    let obj = `目標：敵 残り ${s.enemiesLeft}`;
    if (s.protected && s.escortProgress !== null) {
      obj = `輸送機 HP ${Math.ceil(s.protected.hp)} ・ 残り ${Math.round((1 - s.escortProgress) * 100)}%`;
    } else if (s.protected) {
      obj = `施設 HP ${Math.ceil(s.protected.hp)} ／ 敵 残り ${s.enemiesLeft}`;
    }
    this.text('objective', this.sub('objective', '.obj-text'), obj);
    const objBar = this.sub('objective', '.obj-bar');
    objBar.style.display = s.protected ? 'block' : 'none';
    if (s.protected) this.sub('objective', '.obj-bar i').style.width = `${(s.protected.hp / s.protected.max) * 100}%`;

    // Reticle, lock box and nose marker.
    // undefined = screen centre; null = hidden (e.g. while looking around).
    this.place(this.q('reticle'), extras.aimNdc === undefined ? { x: 0, y: 0 } : extras.aimNdc);
    const lock = this.q('lock');
    this.place(lock, s.lock.targetId !== null ? extras.lockNdc : null);
    lock.classList.toggle('locked', s.lock.locked);
    lock.style.setProperty('--progress', String(s.lock.progress));
    this.place(this.q('nose'), noseNdc);

    // Warnings.
    this.el.classList.toggle('warn-locked', s.warning === 'locked');
    this.el.classList.toggle('warn-incoming', s.warning === 'incoming');
    const ma = this.q('missile-arrow');
    const m = s.warning === 'incoming' ? extras.missileArrow : null;
    this.place(ma, m && !m.onScreen ? m : null);
    if (m && !m.onScreen) ma.style.transform = `translate(-50%, -50%) rotate(${-m.angle}rad)`;

    const boundary = this.q('boundary');
    boundary.style.display = s.boundary.warning ? 'block' : 'none';
    if (s.boundary.warning) this.text('boundary', boundary, `戦闘区域外 — ${Math.ceil(s.boundary.secondsLeft)}秒後に自動で戻ります`);

    this.updateArrows(arrows);
    this.updateRadar(blips);
  }

  private updateArrows(arrows: HudArrow[]): void {
    const host = this.q('arrows');
    const off = arrows.filter((a) => !a.onScreen);
    while (this.arrowPool.length < off.length) {
      const a = document.createElement('div');
      a.className = 'hud-arrow';
      host.appendChild(a);
      this.arrowPool.push(a);
    }
    this.arrowPool.forEach((el, i) => {
      const a = off[i];
      if (!a) {
        el.style.display = 'none';
        return;
      }
      el.style.display = 'block';
      el.style.left = pct(a.x);
      el.style.top = pct(a.y, true);
      el.style.transform = `translate(-50%, -50%) rotate(${-a.angle}rad)`;
      el.dataset.kind = a.kind ?? 'enemy';
    });
  }

  private updateRadar(blips: Blip[]): void {
    const used = new Map<BlipKind, number>();
    for (const b of blips) {
      const n = used.get(b.kind) ?? 0;
      used.set(b.kind, n + 1);
      let pool = this.blipPool.get(b.kind);
      if (!pool) this.blipPool.set(b.kind, (pool = []));
      let el = pool[n];
      if (!el) {
        el = blipShape(b.kind);
        this.radarGroup.appendChild(el);
        pool.push(el);
      }
      el.setAttribute('class', `blip blip-${b.kind}${b.clamped ? ' clamped' : ''}`);
      el.setAttribute('transform', `translate(${(b.x * RADAR_R).toFixed(1)} ${(b.y * RADAR_R).toFixed(1)})`);
      el.style.display = '';
    }
    for (const [kind, pool] of this.blipPool) {
      for (let i = used.get(kind) ?? 0; i < pool.length; i++) pool[i].style.display = 'none';
    }
  }

  toast(text: string): void {
    const t = this.q('toast');
    t.textContent = text;
    t.classList.remove('show');
    void t.offsetWidth; // restart the animation
    t.classList.add('show');
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
  }

  dispose(): void {
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.el.remove();
  }
}
