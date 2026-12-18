/** Shared bits for the DOM screens. */
export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);
}

/** Appends a full-screen panel and returns it. Screens remove themselves when they resolve. */
export function mountScreen(root: HTMLElement, className: string, html: string): HTMLElement {
  const el = document.createElement('div');
  el.className = `screen ${className}`;
  el.innerHTML = html;
  root.appendChild(el);
  return el;
}

/** Resolves with the first click on an element carrying `attr`, passing that attribute's value. */
export function onAttrClick(el: HTMLElement, attr: string, fn: (value: string, target: HTMLElement) => void): void {
  el.addEventListener('click', (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>(`[${attr}]`);
    if (t && !(t as HTMLButtonElement).disabled) fn(t.getAttribute(attr) ?? '', t);
  });
}

export const DIFFICULTY_LABEL = { easy: 'イージー', normal: 'ノーマル', hard: 'ハード' } as const;
export const MISSION_LABEL = { intercept: '迎撃', defense: '防衛', escort: '護衛' } as const;

export function formatTime(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
