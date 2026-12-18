import type { Line } from '../../core/script';
import type { Settings } from '../../core/settings';
import { CHARACTERS } from '../../data';

/** Typing speed per character and the pause after a line, per auto-advance setting (plan Task 16). */
export const AUTO_SPEED: Record<Settings['autoSpeed'], { perChar: number; wait: number }> = {
  slow: { perChar: 80, wait: 1500 },
  normal: { perChar: 50, wait: 1000 },
  fast: { perChar: 25, wait: 600 },
};

/** Milliseconds from the start of a line until auto mode moves on. */
export function autoAdvanceMs(text: string, speed: Settings['autoSpeed']): number {
  const s = AUTO_SPEED[speed];
  return [...text].length * s.perChar + s.wait;
}

/** The `seenDialogue` key for a stage's briefing ("pre") or debrief ("post") conversation. */
export function dialogueKey(stageNo: number, part: 'pre' | 'post'): string {
  return `${stageNo}:${part}`;
}

const CHARS = Object.fromEntries(CHARACTERS.map((c) => [c.id, c]));

/**
 * The conversation screen: portrait above, name and line below, typed one character at a time.
 * Tap (or Enter/Space) completes the line, then moves on. Auto, log and skip sit top right;
 * skipping an unread conversation asks first.
 */
export function showDialogue(
  root: HTMLElement,
  lines: Line[],
  opts: { seen: boolean; autoSpeed: Settings['autoSpeed'] },
): Promise<'done' | 'skipped'> {
  if (!lines.length) return Promise.resolve('done');
  return new Promise((resolve) => {
    const el = document.createElement('div');
    el.className = 'screen dialogue';
    el.dataset.dialogue = '';
    el.innerHTML = `
      <img class="dlg-portrait" alt="" draggable="false">
      <div class="dlg-tools">
        <button type="button" class="btn small" data-dialogue-action="auto" aria-pressed="false">オート</button>
        <button type="button" class="btn small" data-dialogue-action="log">ログ</button>
        <button type="button" class="btn small" data-dialogue-action="skip">スキップ</button>
      </div>
      <div class="dlg-box" aria-live="polite">
        <div class="dlg-name"></div>
        <div class="dlg-text"></div>
        <div class="dlg-next" aria-hidden="true">▼</div>
      </div>`;
    root.appendChild(el);
    const portrait = el.querySelector('.dlg-portrait') as HTMLImageElement;
    const nameEl = el.querySelector('.dlg-name') as HTMLElement;
    const textEl = el.querySelector('.dlg-text') as HTMLElement;
    const autoBtn = el.querySelector('[data-dialogue-action=auto]') as HTMLButtonElement;
    const speed = AUTO_SPEED[opts.autoSpeed];

    let index = -1;
    let chars: string[] = [];
    let shown = 0;
    let typing: ReturnType<typeof setInterval> | null = null;
    let autoTimer: ReturnType<typeof setTimeout> | null = null;
    let auto = false;
    let modal: HTMLElement | null = null;

    const clearTimers = () => {
      if (typing) clearInterval(typing);
      if (autoTimer) clearTimeout(autoTimer);
      typing = autoTimer = null;
    };
    const scheduleAuto = () => {
      if (autoTimer) clearTimeout(autoTimer);
      autoTimer = auto && !typing && !modal ? setTimeout(advance, speed.wait) : null;
    };
    const finishTyping = () => {
      if (typing) clearInterval(typing);
      typing = null;
      shown = chars.length;
      textEl.textContent = chars.join('');
      el.classList.add('typed');
      scheduleAuto();
    };
    const showLine = (n: number) => {
      index = n;
      const line = lines[n];
      const c = CHARS[line.speaker];
      nameEl.textContent = c ? c.name : line.speaker;
      portrait.src = `${import.meta.env.BASE_URL}images/portrait-${line.speaker}.webp`;
      portrait.alt = c ? c.name : '';
      chars = [...line.text];
      shown = 0;
      textEl.textContent = '';
      el.classList.remove('typed');
      clearTimers();
      typing = setInterval(() => {
        shown++;
        textEl.textContent = chars.slice(0, shown).join('');
        if (shown >= chars.length) finishTyping();
      }, speed.perChar);
    };
    function advance(): void {
      if (modal) return;
      if (typing) return finishTyping();
      if (index + 1 < lines.length) showLine(index + 1);
      else finish('done');
    }
    const finish = (r: 'done' | 'skipped') => {
      clearTimers();
      removeEventListener('keydown', onKey);
      el.remove();
      resolve(r);
    };
    const openModal = (html: string, cls: string) => {
      if (autoTimer) clearTimeout(autoTimer);
      autoTimer = null;
      modal = document.createElement('div');
      modal.className = `dlg-modal ${cls}`;
      modal.innerHTML = `<div class="dlg-modal-panel">${html}</div>`;
      el.appendChild(modal);
      (modal.querySelector('button') as HTMLButtonElement | null)?.focus({ preventScroll: true });
    };
    const closeModal = () => {
      modal?.remove();
      modal = null;
      scheduleAuto();
    };
    const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        if (modal || (e.target as HTMLElement).closest?.('button')) return;
        e.preventDefault();
        advance();
      } else if (e.key === 'Escape' && modal) {
        closeModal();
      }
    };
    addEventListener('keydown', onKey);

    el.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const confirm = t.closest<HTMLElement>('[data-confirm]');
      if (confirm) {
        if (confirm.dataset.confirm === 'yes') finish('skipped');
        else closeModal();
        return;
      }
      const action = t.closest<HTMLElement>('[data-dialogue-action]')?.dataset.dialogueAction;
      if (action === 'auto') {
        auto = !auto;
        autoBtn.setAttribute('aria-pressed', String(auto));
        scheduleAuto();
      } else if (action === 'log') {
        const past = lines
          .slice(0, index + 1)
          .map((l) => `<div class="log-line"><b>${escapeHtml(CHARS[l.speaker]?.name ?? l.speaker)}</b><p>${escapeHtml(l.text)}</p></div>`)
          .join('');
        openModal(`<h3>ログ</h3><div class="log-list">${past}</div><button type="button" class="btn" data-dialogue-action="close">閉じる</button>`, 'dlg-log');
        const list = modal!.querySelector('.log-list') as HTMLElement;
        list.scrollTop = list.scrollHeight;
      } else if (action === 'close') {
        closeModal();
      } else if (action === 'skip') {
        if (opts.seen) finish('skipped');
        else
          openModal(
            `<p>まだ読んでいない会話です。スキップしますか？</p><div class="row"><button type="button" class="btn" data-confirm="no">読み続ける</button><button type="button" class="btn primary" data-confirm="yes">スキップする</button></div>`,
            'dlg-confirm',
          );
      } else if (!modal && !t.closest('button')) {
        advance();
      }
    });

    showLine(0);
  });
}
