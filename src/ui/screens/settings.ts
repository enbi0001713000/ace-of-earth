import type { AssistSetting, Settings } from '../../core/settings';
import { mountScreen, onAttrClick } from './dom';

type Seg<K extends keyof Settings> = { key: K; label: string; options: [Settings[K], string][] };

const ASSIST_OPTIONS: [AssistSetting, string][] = [
  ['auto', '自動'],
  ['on', 'オン'],
  ['off', 'オフ'],
];

/**
 * Every item of design doc 6.17. Each change calls `onChange` with a fresh object at once
 * (the caller saves it and applies volumes). Resolves when the player presses 戻る.
 */
export function showSettings(root: HTMLElement, initial: Settings, onChange: (s: Settings) => void): Promise<void> {
  return new Promise((resolve) => {
    let s: Settings = structuredClone(initial);
    const range = (key: 'bgmVolume' | 'sfxVolume' | 'stickSensitivity', label: string, min: number, max: number, step: number) =>
      `<label class="set-row"><span>${label}</span><input type="range" data-setting="${key}" min="${min}" max="${max}" step="${step}" value="${s[key]}"><output>${fmt(key, s[key])}</output></label>`;
    const seg = <K extends keyof Settings>(o: Seg<K>) =>
      `<div class="set-row"><span>${o.label}</span><div class="seg-group" role="group">${o.options
        .map(([v, l]) => `<button type="button" class="btn seg" data-seg="${String(o.key)}" data-value="${String(v)}" aria-pressed="${s[o.key] === v}">${l}</button>`)
        .join('')}</div></div>`;
    const assist = (k: keyof Settings['assist'], label: string) =>
      `<div class="set-row"><span>${label}</span><div class="seg-group" role="group">${ASSIST_OPTIONS.map(
        ([v, l]) => `<button type="button" class="btn seg" data-assist="${k}" data-value="${v}" aria-pressed="${s.assist[k] === v}">${l}</button>`,
      ).join('')}</div></div>`;

    const el = mountScreen(
      root,
      'settings-screen',
      `<header class="screen-head"><button type="button" class="btn small" data-action="back">戻る</button><h2>設定</h2><span class="head-note">変更はすぐに保存されます</span></header>
       <div class="set-body">
         <section><h3>音</h3>
           ${range('bgmVolume', 'BGM の音量', 0, 1, 0.05)}
           ${range('sfxVolume', '効果音の音量', 0, 1, 0.05)}
         </section>
         <section><h3>操作</h3>
           ${range('stickSensitivity', 'スティックの感度', 0.5, 2, 0.1)}
           ${seg({ key: 'invertY', label: '上下の反転', options: [[false, 'しない'], [true, 'する']] })}
           ${seg({ key: 'pcControl', label: 'PC の操縦方式', options: [['keyboard', 'キーボード'], ['mouse', 'マウス']] })}
         </section>
         <section><h3>操縦アシスト</h3>
           <p class="set-note">自動：イージーではすべてオン、ノーマルとハードでは衝突防止だけオン</p>
           ${assist('aim', '照準の吸い付き')}
           ${assist('autoLevel', '自動で水平に戻す')}
           ${assist('collision', '衝突防止')}
         </section>
         <section><h3>画面</h3>
           ${seg({ key: 'quality', label: '画質', options: [['auto', '自動'], ['high', '高'], ['medium', '中'], ['low', '低']] })}
           ${seg({ key: 'defaultView', label: '戦闘開始時の視点', options: [['cockpit', 'コックピット'], ['third', '三人称']] })}
           ${seg({ key: 'autoSpeed', label: '会話のオート送り', options: [['slow', 'ゆっくり'], ['normal', 'ふつう'], ['fast', 'はやい']] })}
         </section>
       </div>`,
    );
    const commit = () => onChange(structuredClone(s));

    el.addEventListener('input', (e) => {
      const t = e.target as HTMLInputElement;
      const key = t.dataset.setting as 'bgmVolume' | 'sfxVolume' | 'stickSensitivity' | undefined;
      if (!key) return;
      s = { ...s, [key]: Number(t.value) };
      (t.nextElementSibling as HTMLOutputElement).textContent = fmt(key, s[key]);
      commit();
    });
    onAttrClick(el, 'data-seg', (key, t) => {
      const raw = t.dataset.value!;
      const value = raw === 'true' ? true : raw === 'false' ? false : raw;
      s = { ...s, [key]: value } as Settings;
      el.querySelectorAll(`[data-seg="${key}"]`).forEach((b) => b.setAttribute('aria-pressed', String(b === t)));
      commit();
    });
    onAttrClick(el, 'data-assist', (key, t) => {
      s = { ...s, assist: { ...s.assist, [key]: t.dataset.value as AssistSetting } };
      el.querySelectorAll(`[data-assist="${key}"]`).forEach((b) => b.setAttribute('aria-pressed', String(b === t)));
      commit();
    });
    onAttrClick(el, 'data-action', (v) => {
      if (v !== 'back') return;
      el.remove();
      resolve();
    });
  });
}

function fmt(key: 'bgmVolume' | 'sfxVolume' | 'stickSensitivity', v: number): string {
  return key === 'stickSensitivity' ? `×${v.toFixed(1)}` : `${Math.round(v * 100)}`;
}
