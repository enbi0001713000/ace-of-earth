export type OverlayChoice = 'resume' | 'settings' | 'checkpoint' | 'restart' | 'withdraw';
export type OverlayKind = 'pause' | 'downed' | 'failed';

const TITLES: Record<OverlayKind, string> = { pause: 'ポーズ', downed: '撃墜された', failed: '任務失敗' };

const CHOICES: Record<OverlayKind, [OverlayChoice, string][]> = {
  pause: [
    ['resume', '再開'],
    ['settings', '設定'],
    ['checkpoint', 'チェックポイントからやり直す'],
    ['withdraw', 'ステージ選択へ'],
  ],
  downed: [
    ['checkpoint', 'チェックポイントから再開'],
    ['restart', '最初から'],
    ['withdraw', '撤退'],
  ],
  failed: [
    ['checkpoint', 'チェックポイントから再開'],
    ['restart', '最初から'],
    ['withdraw', '撤退'],
  ],
};

/**
 * A modal menu over the battle. Resolves with the chosen button. Esc on the pause menu means resume,
 * unless `escResumes` is false (mouse flight: only a click can take the pointer lock back).
 */
export function showOverlay(root: HTMLElement, kind: OverlayKind, opts: { escResumes?: boolean } = {}): Promise<OverlayChoice> {
  const escResumes = opts.escResumes ?? true;
  return new Promise((resolve) => {
    const el = document.createElement('div');
    el.className = `overlay overlay-${kind}`;
    el.dataset.overlay = kind;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    const panel = document.createElement('div');
    panel.className = 'overlay-panel';
    const h = document.createElement('h2');
    h.textContent = TITLES[kind];
    panel.appendChild(h);
    for (const [choice, label] of CHOICES[kind]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'overlay-btn';
      b.dataset.choice = choice;
      b.textContent = label;
      panel.appendChild(b);
    }
    el.appendChild(panel);
    root.appendChild(el);

    const done = (c: OverlayChoice) => {
      removeEventListener('keydown', onKey, true);
      el.remove();
      resolve(c);
    };
    const onKey = (e: KeyboardEvent) => {
      if (kind === 'pause' && escResumes && e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        done('resume');
      }
    };
    // Stop taps here from reaching the touch layer underneath.
    el.addEventListener('pointerdown', (e) => e.stopPropagation());
    el.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-choice]');
      if (b) done(b.dataset.choice as OverlayChoice);
    });
    addEventListener('keydown', onKey, true);
    (panel.querySelector('button') as HTMLButtonElement).focus({ preventScroll: true });
  });
}

/** A large centred caption (e.g. MISSION COMPLETE) for `ms`, then removed. */
export function showBanner(root: HTMLElement, text: string, ms: number): Promise<void> {
  const el = document.createElement('div');
  el.className = 'battle-banner';
  el.dataset.banner = '';
  el.textContent = text;
  root.appendChild(el);
  return new Promise((r) =>
    setTimeout(() => {
      el.remove();
      r();
    }, ms),
  );
}

/** The "rotate to landscape" notice; CSS shows it only on touch screens held upright. Added once per page. */
export function ensurePortraitNotice(): void {
  if (document.querySelector('.portrait-notice')) return;
  const el = document.createElement('div');
  el.className = 'portrait-notice';
  el.innerHTML = '<div class="portrait-icon">⟲</div><p>横向きにしてください</p>';
  document.body.appendChild(el);
}

/** True when a touch screen is held upright (the game pauses and asks to rotate). */
export function isTouchPortrait(): boolean {
  return matchMedia('(pointer: coarse)').matches && innerHeight > innerWidth;
}
