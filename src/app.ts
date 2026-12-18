import { AudioEngine, type BgmMood } from './audio/engine';
import { runBattle } from './battle/session';
import { applyStageResult } from './core/progress';
import { computeRank } from './core/rank';
import { loadSave, writeSave, type KeyValueStore, type SaveData } from './core/save';
import type { Settings } from './core/settings';
import type { AircraftId, Difficulty } from './core/types';
import { AIRCRAFT, SCRIPTS, STAGES } from './data';
import { showAircraftSelect } from './ui/screens/aircraftSelect';
import { dialogueKey, showDialogue } from './ui/screens/dialogue';
import { showHowto } from './ui/screens/howto';
import { showMenu } from './ui/screens/menu';
import { ensurePortraitNotice } from './ui/screens/overlays';
import { showResult } from './ui/screens/result';
import { showSettings } from './ui/screens/settings';
import { showStageSelect } from './ui/screens/stageSelect';
import { showTitle } from './ui/screens/title';

export type Route =
  | { name: 'title' }
  | { name: 'menu' }
  | { name: 'stageSelect' }
  | { name: 'aircraftSelect'; stageNo: number; difficulty: Difficulty }
  | { name: 'sortie'; stageNo: number; difficulty: Difficulty; aircraft: AircraftId } // briefing talk → battle → debrief → result
  | { name: 'settings'; back: Route }
  | { name: 'howto' };

export interface AppOptions {
  /** `?debug=app`: exposes the battle on window.__aoe (world, forceWin) for the smoke test. */
  debug?: boolean;
}

/** Screen routing and the save. Each screen resolves with the player's choice; `go` turns that into the next route. */
export class App {
  save: SaveData;
  readonly audio = new AudioEngine();
  private difficulty: Difficulty = 'normal';
  private lastAircraft: AircraftId = 'EF-01';
  private mood: BgmMood | null = null;
  private saveWarned = false;

  constructor(
    private readonly root: HTMLElement,
    private readonly store: KeyValueStore,
    private readonly opts: AppOptions = {},
  ) {
    this.save = loadSave(store);
    this.audio.setVolumes(this.save.settings.bgmVolume, this.save.settings.sfxVolume);
    ensurePortraitNotice();
    // Menu click sound (battle touch buttons are not <button>s inside .screen/.overlay).
    root.addEventListener('click', (e) => {
      if ((e.target as Element).closest('.screen button, .overlay button')) this.audio.play('ui');
    });
  }

  async go(r: Route): Promise<void> {
    let next: Route | null = r;
    while (next) next = await this.show(next);
  }

  private async show(r: Route): Promise<Route | null> {
    this.root.replaceChildren();
    switch (r.name) {
      case 'title':
        await showTitle(this.root, () => {
          void this.audio.unlock().then(() => this.music('title'));
          if (matchMedia('(pointer: coarse)').matches) {
            const req = document.documentElement.requestFullscreen?.bind(document.documentElement);
            if (req) req().catch(() => undefined);
          }
        });
        return { name: 'menu' };
      case 'menu': {
        this.music('title');
        const c = await showMenu(this.root);
        if (c === 'story') return { name: 'stageSelect' };
        if (c === 'howto') return { name: 'howto' };
        return { name: 'settings', back: { name: 'menu' } };
      }
      case 'stageSelect': {
        this.music('title');
        const c = await showStageSelect(this.root, this.save, this.difficulty);
        if (c === 'back') return { name: 'menu' };
        this.difficulty = c.difficulty;
        return { name: 'aircraftSelect', stageNo: c.stageNo, difficulty: c.difficulty };
      }
      case 'aircraftSelect': {
        this.music('title');
        const stage = STAGES.find((s) => s.no === r.stageNo);
        if (!stage) return { name: 'stageSelect' };
        const c = await showAircraftSelect(this.root, this.save, stage, r.difficulty, this.lastAircraft);
        if (c === 'back') return { name: 'stageSelect' };
        this.lastAircraft = c;
        this.audio.play('uiConfirm');
        return { name: 'sortie', stageNo: r.stageNo, difficulty: r.difficulty, aircraft: c };
      }
      case 'sortie':
        return this.sortie(r);
      case 'settings':
        await this.openSettings();
        return r.back;
      case 'howto':
        await showHowto(this.root);
        return { name: 'menu' };
    }
  }

  private async sortie(r: Extract<Route, { name: 'sortie' }>): Promise<Route> {
    const stage = STAGES.find((s) => s.no === r.stageNo);
    const aircraft = AIRCRAFT.find((a) => a.id === r.aircraft);
    if (!stage || !aircraft || !this.save.unlockedAircraft.includes(aircraft.id)) return { name: 'stageSelect' };
    const script = SCRIPTS[stage.no];
    this.music('title');
    await this.dialogue(stage.no, 'pre', script?.pre ?? []);

    for (;;) {
      this.root.replaceChildren();
      this.mood = null; // the battle picks its own music
      const o = await runBattle(
        {
          root: this.root,
          audio: this.audio,
          settings: this.save.settings,
          onSettings: async () => {
            await this.openSettings();
            return this.save.settings;
          },
          onDebug: this.opts.debug
            ? ({ world, renderer }) => {
                window.__aoe = { drawCalls: () => renderer.drawCalls, world, renderer, forceWin: () => world.forceWin() };
              }
            : undefined,
        },
        stage,
        r.difficulty,
        aircraft,
      );
      if (o.kind === 'restart') continue;
      if (o.kind === 'withdraw') return { name: 'stageSelect' };

      await this.dialogue(stage.no, 'post', script?.post ?? []);
      const breakdown = computeRank({
        score: o.score,
        targetScore: stage.targetScore,
        hpRatio: o.hpRatio,
        protectedHpRatio: o.protectedHpRatio ?? undefined,
        time: o.time,
        parTime: stage.parTime,
        retries: o.retries,
      });
      const prev = this.save.records[String(stage.no)]?.[r.difficulty];
      const applied = applyStageResult(this.save, { stageNo: stage.no, difficulty: r.difficulty, rank: breakdown.rank, score: o.score, time: o.time }, AIRCRAFT);
      this.save = applied.save;
      this.persist();
      const next = STAGES.find((s) => s.no === stage.no + 1);
      this.root.replaceChildren();
      const choice = await showResult(this.root, {
        stage,
        difficulty: r.difficulty,
        breakdown,
        score: o.score,
        time: o.time,
        retries: o.retries,
        newlyUnlocked: AIRCRAFT.filter((a) => applied.newlyUnlocked.includes(a.id)),
        hasNext: !!next,
        newBest: !!prev && (o.score > prev.bestScore || o.time < prev.bestTime),
      });
      if (choice === 'next' && next) return { name: 'aircraftSelect', stageNo: next.no, difficulty: r.difficulty };
      if (choice === 'retry') return { ...r };
      return { name: 'stageSelect' };
    }
  }

  /** Plays a conversation and marks it read (finished or skipped). */
  private async dialogue(stageNo: number, part: 'pre' | 'post', lines: Parameters<typeof showDialogue>[1]): Promise<void> {
    const key = dialogueKey(stageNo, part);
    const seen = this.save.seenDialogue.includes(key);
    this.root.replaceChildren();
    await showDialogue(this.root, lines, { seen, autoSpeed: this.save.settings.autoSpeed });
    if (!seen) {
      this.save = { ...this.save, seenDialogue: [...this.save.seenDialogue, key] };
      this.persist();
    }
  }

  /** The settings screen; works over the battle too (it never clears the root). */
  private openSettings(): Promise<void> {
    return showSettings(this.root, this.save.settings, (s: Settings) => {
      this.save = { ...this.save, settings: s };
      this.audio.setVolumes(s.bgmVolume, s.sfxVolume);
      this.persist();
    });
  }

  private persist(): void {
    if (writeSave(this.store, this.save) || this.saveWarned) return;
    this.saveWarned = true;
    const n = document.createElement('div');
    n.className = 'app-notice';
    n.setAttribute('role', 'status');
    n.textContent = 'このブラウザでは進行状況を保存できません（プライベートブラウズなど）。遊ぶことはできます。';
    document.body.appendChild(n);
    setTimeout(() => n.remove(), 6000);
  }

  private music(m: BgmMood): void {
    if (this.mood === m || !this.audio.unlocked) return;
    this.mood = m;
    this.audio.playBgm(m);
  }
}

/**
 * localStorage, or, when the browser refuses it outright, a store that reads nothing and refuses
 * every write. The game keeps its progress in memory either way; a refused write makes writeSave
 * report the failure, so the player is told once that progress will not be kept.
 */
export function browserStore(): KeyValueStore {
  try {
    const ls = window.localStorage;
    ls.getItem('ace-of-earth/probe');
    return ls;
  } catch {
    return {
      getItem: () => null,
      setItem: () => {
        throw new Error('storage is not available');
      },
    };
  }
}
