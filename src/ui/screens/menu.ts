import { mountScreen, onAttrClick } from './dom';

export type MenuChoice = 'story' | 'howto' | 'settings';

export function showMenu(root: HTMLElement): Promise<MenuChoice> {
  return new Promise((resolve) => {
    const el = mountScreen(
      root,
      'menu-screen',
      `<h2 class="menu-logo">ACE OF EARTH</h2>
       <nav class="menu-list">
         <button type="button" class="btn primary big" data-menu="story">ストーリー</button>
         <button type="button" class="btn big" data-menu="howto">遊び方</button>
         <button type="button" class="btn big" data-menu="settings">設定</button>
       </nav>`,
    );
    onAttrClick(el, 'data-menu', (v) => {
      el.remove();
      resolve(v as MenuChoice);
    });
    (el.querySelector('button') as HTMLButtonElement).focus({ preventScroll: true });
  });
}
