import { isStageAvailable } from '../../core/progress';
import type { SaveData } from '../../core/save';
import { DIFFICULTIES, type Difficulty } from '../../core/types';
import { STAGES } from '../../data';
import { DIFFICULTY_LABEL, MISSION_LABEL, escapeHtml, mountScreen, onAttrClick } from './dom';

export type StageChoice = { stageNo: number; difficulty: Difficulty } | 'back';

/** Stage list with lock state and best rank per difficulty, and the difficulty switch (normal first). */
export function showStageSelect(root: HTMLElement, save: SaveData, initial: Difficulty): Promise<StageChoice> {
  return new Promise((resolve) => {
    let difficulty = initial;
    const cards = STAGES.map((s) => {
      const open = isStageAvailable(save, s.no);
      const ranks = DIFFICULTIES.map((d) => {
        const r = save.records[String(s.no)]?.[d]?.bestRank;
        return `<span class="rank-chip${r ? ` rank-${r}` : ''}" >${DIFFICULTY_LABEL[d]} ${r ?? '－'}</span>`;
      }).join('');
      return `<button type="button" class="stage-card${open ? '' : ' locked'}" data-stage="${s.no}" ${open ? '' : 'disabled'}>
          <span class="stage-no">STAGE ${String(s.no).padStart(2, '0')}</span>
          <span class="stage-title">${escapeHtml(s.title)}</span>
          <span class="stage-mission">${MISSION_LABEL[s.mission]}</span>
          ${open ? `<span class="stage-ranks">${ranks}</span>` : `<span class="stage-lock">🔒 ステージ${s.no - 1}をクリアすると解放</span>`}
        </button>`;
    }).join('');
    const el = mountScreen(
      root,
      'stage-select',
      `<header class="screen-head"><button type="button" class="btn small" data-action="back">戻る</button><h2>ステージ選択</h2></header>
       <div class="difficulty-row" role="group" aria-label="難易度">
         ${DIFFICULTIES.map((d) => `<button type="button" class="btn seg" data-difficulty="${d}" aria-pressed="${d === difficulty}">${DIFFICULTY_LABEL[d]}</button>`).join('')}
         <span class="hint">初めての方はイージーがおすすめ</span>
       </div>
       <div class="stage-list">${cards}</div>`,
    );
    const done = (c: StageChoice) => {
      el.remove();
      resolve(c);
    };
    onAttrClick(el, 'data-difficulty', (v) => {
      difficulty = v as Difficulty;
      el.querySelectorAll('[data-difficulty]').forEach((b) => b.setAttribute('aria-pressed', String(b.getAttribute('data-difficulty') === v)));
    });
    onAttrClick(el, 'data-stage', (v) => done({ stageNo: Number(v), difficulty }));
    onAttrClick(el, 'data-action', (v) => v === 'back' && done('back'));
  });
}
