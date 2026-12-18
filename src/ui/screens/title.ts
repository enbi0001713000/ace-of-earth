import { mountScreen } from './dom';

/**
 * Title screen. The first tap, click or key press calls `onFirstInput` inside the event handler
 * (audio unlock and fullscreen need a user gesture), then resolves. It waits for `click`, not
 * `pointerdown`, so the same tap cannot land on the next screen's buttons.
 */
export function showTitle(root: HTMLElement, onFirstInput: () => void): Promise<void> {
  return new Promise((resolve) => {
    const el = mountScreen(
      root,
      'title-screen',
      `<h1 data-testid="title">ACE OF EARTH</h1>
       <p class="subtitle">地球防衛軍 航空隊</p>
       <p class="tap-start" data-testid="tap-start">タップしてスタート</p>`,
    );
    const go = () => {
      el.removeEventListener('click', go);
      removeEventListener('keydown', onKey);
      onFirstInput();
      el.remove();
      resolve();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        go();
      }
    };
    el.addEventListener('click', go);
    addEventListener('keydown', onKey);
  });
}
