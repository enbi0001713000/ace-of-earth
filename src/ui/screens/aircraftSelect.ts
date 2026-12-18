import type { SaveData } from '../../core/save';
import type { AircraftDef, AircraftId, Difficulty, StageDef } from '../../core/types';
import { AIRCRAFT } from '../../data';
import { DIFFICULTY_LABEL, MISSION_LABEL, escapeHtml, mountScreen, onAttrClick } from './dom';

const STATS: { label: string; get: (a: AircraftDef) => number; max: number; fmt: (a: AircraftDef) => string }[] = [
  { label: 'HP', get: (a) => a.hp, max: 150, fmt: (a) => String(a.hp) },
  { label: 'ミサイル', get: (a) => a.missiles, max: 40, fmt: (a) => String(a.missiles) },
  { label: '機関砲', get: (a) => a.gunPower, max: 9, fmt: (a) => String(a.gunPower) },
  { label: '速度', get: (a) => a.speedMul, max: 1.3, fmt: (a) => `×${a.speedMul.toFixed(2)}` },
  { label: '旋回', get: (a) => a.turnMul, max: 1.25, fmt: (a) => `×${a.turnMul.toFixed(2)}` },
];

/** Five aircraft side by side; locked ones are grey with their unlock stage. Stats compare as bars. */
export function showAircraftSelect(root: HTMLElement, save: SaveData, stage: StageDef, difficulty: Difficulty, initial: AircraftId): Promise<AircraftId | 'back'> {
  return new Promise((resolve) => {
    const unlocked = (a: AircraftDef) => save.unlockedAircraft.includes(a.id);
    let selected = AIRCRAFT.find((a) => a.id === initial && unlocked(a)) ?? AIRCRAFT[0];
    const cards = AIRCRAFT.map(
      (a) => `<button type="button" class="ac-card${unlocked(a) ? '' : ' locked'}" data-aircraft="${a.id}" aria-pressed="false">
        <span class="ac-id">${a.id}</span><span class="ac-name">${escapeHtml(a.name)}</span>
        ${unlocked(a) ? '' : `<span class="ac-lock">🔒 ステージ${a.unlockStage}クリアで解放</span>`}
      </button>`,
    ).join('');
    const el = mountScreen(
      root,
      'aircraft-select',
      `<header class="screen-head"><button type="button" class="btn small" data-action="back">戻る</button>
         <h2>機体選択</h2><span class="head-note">STAGE ${String(stage.no).padStart(2, '0')} ${escapeHtml(stage.title)}（${MISSION_LABEL[stage.mission]}・${DIFFICULTY_LABEL[difficulty]}）</span></header>
       <div class="ac-list">${cards}</div>
       <div class="ac-detail">
         <div class="ac-desc"></div>
         <div class="ac-stats"></div>
       </div>
       <div class="screen-foot"><button type="button" class="btn primary big" data-action="sortie">出撃</button></div>`,
    );
    const desc = el.querySelector('.ac-desc') as HTMLElement;
    const stats = el.querySelector('.ac-stats') as HTMLElement;
    const sortie = el.querySelector('[data-action=sortie]') as HTMLButtonElement;
    const render = () => {
      el.querySelectorAll('[data-aircraft]').forEach((b) => b.setAttribute('aria-pressed', String(b.getAttribute('data-aircraft') === selected.id)));
      desc.innerHTML = `<b>${selected.id} ${escapeHtml(selected.name)}</b><span>${escapeHtml(selected.description)}</span>`;
      stats.innerHTML = STATS.map(
        (s) => `<div class="stat"><span class="stat-label">${s.label}</span><span class="bar"><i style="width:${Math.round((s.get(selected) / s.max) * 100)}%"></i></span><span class="stat-val">${s.fmt(selected)}</span></div>`,
      ).join('');
      sortie.disabled = !unlocked(selected);
      sortie.textContent = unlocked(selected) ? '出撃' : '未解放';
    };
    const done = (v: AircraftId | 'back') => {
      el.remove();
      resolve(v);
    };
    onAttrClick(el, 'data-aircraft', (v) => {
      selected = AIRCRAFT.find((a) => a.id === v) ?? selected;
      render();
    });
    onAttrClick(el, 'data-action', (v) => {
      if (v === 'back') done('back');
      else if (v === 'sortie' && unlocked(selected)) done(selected.id);
    });
    render();
  });
}
