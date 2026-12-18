import type { RankBreakdown } from '../../core/rank';
import type { AircraftDef, Difficulty, StageDef } from '../../core/types';
import { DIFFICULTY_LABEL, escapeHtml, formatTime, mountScreen, onAttrClick } from './dom';

export interface ResultView {
  stage: StageDef;
  difficulty: Difficulty;
  breakdown: RankBreakdown;
  score: number;
  time: number;
  retries: number;
  newlyUnlocked: AircraftDef[];
  hasNext: boolean;
  newBest: boolean;
}

export type ResultChoice = 'next' | 'retry' | 'stages';

/** Rank, its breakdown (design doc 6.10), score and time against par, unlocks, and where to go next. */
export function showResult(root: HTMLElement, v: ResultView): Promise<ResultChoice> {
  return new Promise((resolve) => {
    const b = v.breakdown;
    const row = (label: string, value: string, note = '') => `<div class="res-row"><span>${label}</span><b>${value}</b><small>${note}</small></div>`;
    const unlocks = v.newlyUnlocked.map((a) => `<p class="res-unlock">✦ ${a.id} ${escapeHtml(a.name)}が使えるようになった</p>`).join('');
    const el = mountScreen(
      root,
      'result-screen',
      `<header class="screen-head"><h2>STAGE ${String(v.stage.no).padStart(2, '0')} ${escapeHtml(v.stage.title)}</h2><span class="head-note">${DIFFICULTY_LABEL[v.difficulty]}</span></header>
       <div class="res-body">
         <div class="res-rank"><span class="res-rank-label">評価</span><span class="res-rank-letter rank-${b.rank}" data-rank>${b.rank}</span>${v.newBest ? '<span class="res-best">ベスト更新</span>' : ''}</div>
         <div class="res-table">
           ${row('スコア', String(v.score), `目標 ${v.stage.targetScore}`)}
           ${row('タイム', formatTime(v.time), `基準 ${formatTime(v.stage.parTime)}`)}
           <div class="res-sep"></div>
           ${row('スコア点', `${b.scorePts.toFixed(1)} / 50`)}
           ${row('HP点', `${b.hpPts.toFixed(1)} / 25`)}
           ${row('タイム点', `${b.timePts.toFixed(1)} / 25`)}
           ${row('再開', b.retryPenalty ? `−${b.retryPenalty}` : '0', `${v.retries}回`)}
           ${row('合計', `${b.total.toFixed(1)} / 100`)}
         </div>
       </div>
       ${unlocks}
       <div class="screen-foot">
         ${v.hasNext ? '<button type="button" class="btn primary big" data-result="next">次のステージへ</button>' : ''}
         <button type="button" class="btn big" data-result="retry">もう一度</button>
         <button type="button" class="btn big" data-result="stages">ステージ選択</button>
       </div>`,
    );
    onAttrClick(el, 'data-result', (c) => {
      el.remove();
      resolve(c as ResultChoice);
    });
  });
}
