# ACE OF EARTH 第1段階（ステージ1〜3）Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** スマートフォン横画面と PC で、ステージ1〜3を「会話→戦闘→結果」まで通して遊べるブラウザゲームを作り、GitHub Pages に自動公開する。

**Architecture:** ゲームのルール（評価・セーブ・進行・台本・ウェーブ）と飛行・戦闘のシミュレーションは、DOM と WebGL に依存しない TypeScript で書き、Vitest で確かめる（`src/core`, `src/game`。three の数学クラスだけは使ってよい）。描画は Three.js（`src/render`）、画面と HUD とタッチ操作は canvas に重ねた DOM（`src/ui`）、音は Web Audio の合成（`src/audio`）で作る。数値とステージ構成は `src/data` の JSON に、台本はテキストファイルに置く。

**Tech Stack:** TypeScript 7.1 / Vite 8.4 / three 0.187（WebGLRenderer）/ Vitest 5.1 / Playwright（環境に入っている `require('playwright')` を使う。新たにインストールしない）/ GitHub Actions + GitHub Pages

**Spec:** `docs/superpowers/specs/2026-12-18-ace-of-earth-design.md`（第9章「第1段階」が範囲。節番号は「設計書 6.10」のように参照する）

## Global Constraints

- 対応ブラウザ：最新の iOS Safari（iOS 16 以降）と Android Chrome、PC の Chrome・Edge・Safari・Firefox。スマートフォンは横画面での両手持ちを前提にする。
- 配信は GitHub Pages の静的配信のみ。Vite の `base` は `/ace-of-earth/`。
- 3Dモデル・BGM・効果音はすべてコードで作る。外部の素材ファイルは使わない。キャラクター画像は v1.0 の PDF から取り出したものだけを使い、新しい画像は生成しない。
- UI の文言は日本語のみ。
- シミュレーションは 60Hz の固定刻み（`dt = 1/60`）。目標は中程度のスマートフォンで 60fps、最低 30fps。
- 見た目はアニメ調のトゥーン：`MeshToonMaterial` と、裏返したポリゴンで描く輪郭線。
- 描画は `THREE.WebGLRenderer`。WebGPU は使わない（iOS 16 対応のため）。
- 依存パッケージは three・@types/three・vite・typescript・vitest のみ。UI フレームワークは入れない。
- 保存先は localStorage のキー `ace-of-earth/save`。保存できなくてもゲームは止めない。
- 色だけで情報を伝えない（ロックオンは赤＋照準の形の変化、レーダーは形で敵味方を区別する）。
- 既存の特定タイトルを模倣しない。名前・ロゴ・HUD の意匠・音楽はこのゲーム独自のものにする。
- ゲームパッド・多言語・ボイスは作らない。第2・第3段階の機能（ブリーフィング、図鑑、勲章、スコアアタック、強化、カラー、2周目、PWA、セーブの書き出し）も、この計画では作らない。

## Review Focus

設計書は「何をするか」を書いているが、次の5つの状況には触れていない。どれも遊ぶ人がまず踏みやすいので、担当のタスクにテストを入れる。

1. **戦闘中にタブが裏に回る**（電話・通知・アプリ切り替え）：自動でポーズし、戻ったときに大きな経過時間をまとめて進めない。→ Task 6 `FixedStepper` のテスト、Task 15 の visibilitychange でのポーズ。
2. **複数の指が同時に触れる・指がボタンの上へ滑る・iOS のシステムジェスチャーで操作が奪われる**：指ごとに担当を固定し、1本を離しても他の操作が止まらず、`pointercancel` ではその指の操作だけを解除する。→ Task 13 `TouchRouter` のテスト。
3. **小さい画面・ノッチ付きの画面・戦闘中の回転やウィンドウサイズの変更**：HUD と操作 UI が重ならず、画面の外にはみ出さない。縦向きにしたら案内を出してポーズする。→ Task 17 の重なり検査（3つの画面サイズ）、Task 15 の回転時のポーズ。
4. **PC のマウス操縦中に Esc や別ウィンドウでポインタの固定が外れる**：ポーズ画面を出し、マウスが勝手に機体を回し続けない。→ Task 13 `MouseFlight` のテスト、Task 15 の pointerlockchange でのポーズ。
5. **localStorage が使えない・容量がいっぱい**（Safari のプライベートブラウズなど）：例外を出さずに遊び続けられ、警告は一度だけ出す。→ Task 4 `writeSave` のテスト。

---

## File Structure

```
package.json, tsconfig.json, vite.config.ts, index.html, .gitignore
.github/workflows/ci.yml              PR と main で型検査・テスト・ビルド。main では Pages に公開
scripts/extract-images.py             PDF からキャラクター画像を取り出して WebP にする（一度だけ実行）
scripts/smoke.mjs                     Playwright のスモークテストと重なり検査
public/images/                        chars-a.webp, chars-b.webp, portrait-<id>.webp, face-<id>.webp
src/main.ts                           起動。App を作る
src/app.ts                            画面遷移（Route と App）
src/debug.ts                          URL パラメータで戦闘へ直接入る（スモークテスト用）
src/core/types.ts                     共有する型
src/core/rank.ts                      評価の計算
src/core/difficulty.ts                難易度の倍率と、敵の実際の能力値
src/core/settings.ts                  設定の型と初期値、アシストの解決
src/core/save.ts                      セーブの読み書き・版の変換・壊れたデータからの復旧
src/core/progress.ts                  ステージと機体の解放、結果の記録
src/core/script.ts                    台本の読み込み
src/core/radio.ts                     戦闘中の無線を、きっかけに合わせて出す
src/core/waves.ts                     ウェーブの進行
src/core/checkpoint.ts                チェックポイントの保存と復元
src/core/stepper.ts                   固定刻みのループの時間計算
src/core/stageSchema.ts               ステージ JSON の検査
src/data/*.json, src/data/stages/stage0[1-3].json, src/data/script/stage0[1-3].txt, src/data/index.ts
src/game/input.ts                     FlightInput の型
src/game/flight.ts                    飛行とアシスト
src/game/weapons.ts                   機関砲・ロックオン・ミサイル・フレア・警報
src/game/ai.ts                        敵の戦闘機・爆撃機と僚機の AI
src/game/mission.ts                   任務の勝敗判定
src/game/world.ts                     エンティティ・衝突・得点・イベントをまとめる World
src/render/renderer.ts                GameRenderer（シーン・カメラ・同期）
src/render/toon.ts, models.ts, themes.ts, effects.ts, quality.ts
src/audio/engine.ts, sfx.ts, bgm.ts
src/ui/input/stick.ts, touchRouter.ts, touchControls.ts, keyboard.ts, mouseFlight.ts, inputManager.ts
src/ui/hud/radar.ts, offscreen.ts, hud.ts, radio.ts
src/ui/screens/title.ts, menu.ts, stageSelect.ts, aircraftSelect.ts, dialogue.ts, result.ts, settings.ts, howto.ts, overlays.ts
src/ui/styles.css
src/battle/session.ts                 戦闘のループ・ポーズ・撃墜・失敗・勝利
tests/…                               src と同じ並びの *.test.ts
```

---

### Task 1: 土台づくり（Vite・CI・公開・画像・スモークテスト）

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `.gitignore`, `src/main.ts`, `src/ui/styles.css`, `.github/workflows/ci.yml`, `scripts/extract-images.py`, `scripts/smoke.mjs`, `public/images/*.webp`, `tests/sanity.test.ts`

**Interfaces:**
- Produces: npm scripts `dev` / `build`（`tsc --noEmit && vite build`）/ `typecheck` / `test`（`vitest run`）/ `smoke`（`node scripts/smoke.mjs`。先に `npm run build` が必要）。画像のパス `images/portrait-<id>.webp` と `images/face-<id>.webp`。`<id>` は `hayato | mio | shota | tachibana | hikari | weiss`。

- [ ] **Step 1: プロジェクトを作る。** 依存パッケージは `three@^0.187`、`@types/three@^0.187`、`vite@^8.4`、`typescript@^7.1`、`vitest@^5.1`。tsconfig は `strict`、`resolveJsonModule`、`types: ["vite/client"]`。vite.config は `base: '/ace-of-earth/'`、vitest の `environment: 'node'`。`.gitignore` に `node_modules`、`dist` を入れる。

- [ ] **Step 2: 画像を取り出すスクリプトを書いて実行する。** `python3 -I scripts/extract-images.py <pdf> public/images`。中身は次のとおり。
  - `pdfimages -all` を一時フォルダに対して実行する。
  - 取り出した画像 `x-001.jpg`〜`x-006.jpg` を、順に hayato・mio・shota・tachibana・hikari・weiss の `portrait-<id>.webp` にする（560×1277 のまま、quality 85）。
  - 同じ画像を `(40,180,520,660)` で切り抜き、192×192 に縮めて `face-<id>.webp` にする。
  - `x-000.png` を `chars-a.webp`、`x-008.jpg` を `chars-b.webp` にする。
  - PDF はこのセッションの `/root/.claude/uploads/a147cced-8ac5-5c27-9b4d-0d17bc025ca8/206c06f4-ace-of-earth-requirements.pdf` にある。

  実行したら、6人の顔アイコンを並べた画像を目で見て、顔が収まっているか確かめる。

- [ ] **Step 3: 仮のタイトル画面を作る。** `index.html` と `src/main.ts` で、`chars-a.webp` を背景に「ACE OF EARTH」と表示する（`<h1 data-testid="title">`）。`tests/sanity.test.ts` は `expect(1 + 1).toBe(2)` だけにする（テストの仕組みが動くかの確認）。

- [ ] **Step 4: スモークテストを書く。** `scripts/smoke.mjs` は次の流れにする。
  1. vite の `preview()` API でポート 4173 に配信する。
  2. Playwright の chromium で `http://localhost:4173/ace-of-earth/` を開く。
  3. `[data-testid=title]` の文字が「ACE OF EARTH」であること、`console.error` と `pageerror` が0件であることを確かめる。
  4. 失敗したら終了コード1で終わる。

  このあと Task 15 と Task 17 で確認する内容を足していくので、検査は関数に分けておく。

- [ ] **Step 5: 確かめる。** `npm run typecheck && npm test && npm run build && npm run smoke` を実行し、すべて終了コード0になること。

- [ ] **Step 6: CI と公開の仕組みを書く。** `.github/workflows/ci.yml` は次のとおり。
  - `pull_request` と `push`（main）で、ubuntu・Node 22・`npm ci` のあと、typecheck・test・build を順に実行する。
  - main への push のときだけ、`actions/upload-pages-artifact`（dist）と `actions/deploy-pages` で公開する。
  - permissions は `pages: write` と `id-token: write`。

- [ ] **Step 7: コミットする。** `git add` で上のファイルを指定し、`git commit -m "Scaffold Vite + TS project, CI/Pages workflow, character images"`。

### Task 2: 型・データ・ステージの検査（ステージ1〜3）

**Files:**
- Create: `src/core/types.ts`, `src/core/stageSchema.ts`, `src/data/aircraft.json`, `src/data/characters.json`, `src/data/enemies.json`, `src/data/difficulty.json`, `src/data/tuning.json`, `src/data/stages/stage01.json`〜`stage03.json`, `src/data/index.ts`
- Test: `tests/core/stageSchema.test.ts`

**Interfaces:**
- Produces（`src/core/types.ts`）:
  ```ts
  type Difficulty = 'easy' | 'normal' | 'hard';            // 'ace' は第3段階
  type MissionType = 'intercept' | 'defense' | 'escort';  // 第2段階で増やす
  type Rank = 'S' | 'A' | 'B' | 'C' | 'D';
  type AircraftId = 'EF-01' | 'EF-02' | 'EF-03' | 'EF-04' | 'EF-05';
  type CharacterId = 'hayato' | 'mio' | 'shota' | 'tachibana' | 'hikari' | 'weiss';
  type EnemyKind = 'fighter' | 'bomber' | 'leader' | 'heavyBomber';
  type ThemeId = 'ocean-day' | 'harbor-dusk' | 'storm-ocean';
  type Vec3 = [number, number, number];
  interface DifficultyMul { enemyHp: number; enemyDamage: number; fireInterval: number; missileFreq: number }
  interface AircraftDef { id: AircraftId; name: string; hp: number; missiles: number; gunPower: number;
    speedMul: number; turnMul: number; unlockStage: number | null; description: string }
  interface CharacterDef { id: CharacterId; name: string; callsign: string; role: string; alias: string }
  interface EnemyDef { kind: EnemyKind; hp: number; points: number; speed: number; turnRate: number;
    gunDamage: number; missileDamage: number; bombDamage: number; firesMissiles: boolean; radius: number }
  interface SpawnGroup { kind: EnemyKind; count: number; position: Vec3; formation: 'line' | 'vee' | 'scatter';
    delay?: number; target?: 'player' | 'protected' }
  interface WaveDef { groups: SpawnGroup[]; boss?: boolean; startsAfter?: number }
  interface StageDef { no: number; title: string; mission: MissionType; theme: ThemeId; wingmen: CharacterId[];
    waves: WaveDef[]; parTime: number; targetScore: number; enemyFireInterval: number; enemyStatMul: number;
    protectedHp?: number; facility?: { position: Vec3; radius: number };
    escortPath?: Vec3[]; escortSpeed?: number }
  ```
- Produces（`src/data/index.ts`）: `AIRCRAFT: AircraftDef[]`, `CHARACTERS: CharacterDef[]`, `ENEMIES: Record<EnemyKind, EnemyDef>`, `DIFFICULTY: Record<Difficulty, DifficultyMul>`, `TUNING`（tuning.json の型付き）, `STAGES: StageDef[]`（読み込み時に `validateStage` を通す）
- Produces（`src/core/stageSchema.ts`）: `validateStage(raw: unknown): StageDef`。不正な値には、どこが悪いかを書いた `Error` を投げる。

値（設計書の 6.11・6.12 と、以下の【Claudeの判断】の初期値）:
- `aircraft.json`：設計書 6.11 の表どおりの5機。`unlockStage` は EF-01 が null、EF-02〜05 が 3・6・9・12。
- `characters.json`：alias は 隼人・澪・翔太・橘・ひかり・ヴァイス。
- `enemies.json`

  | kind | hp | points | speed | turnRate | gunDamage | missileDamage | bombDamage | firesMissiles | radius |
  |---|---|---|---|---|---|---|---|---|---|
  | fighter | 30 | 100 | 150 | 0.8 | 4 | 18 | 0 | true | 12 |
  | bomber | 90 | 150 | 110 | 0.4 | 3 | 0 | 60 | false | 20 |
  | leader | 300 | 1000 | 175 | 1.0 | 5 | 20 | 0 | true | 14 |
  | heavyBomber | 600 | 1000 | 95 | 0.3 | 4 | 0 | 120 | false | 34 |

- `difficulty.json`：設計書 6.8 の表のうち、イージー・ノーマル・ハードの3列。
- `tuning.json`
  ```json
  {"flight":{"cruise":160,"min":90,"max":260,"accel":60,"pitchRate":1.1,"turnRate":0.9,"maxBank":1.2,"bankRate":2.5,"autoLevelRate":1.5,"collisionAssistAltitude":60,"groundBounceDamage":10,"areaRadius":4000,"ceiling":2500,"autoReturnAfter":10},
   "gun":{"rate":12,"bulletSpeed":900,"range":1100,"aimAssistRad":0.06},
   "lock":{"coneRad":0.2618,"range":2500,"time":0.8},
   "missile":{"speed":420,"turnRate":2.2,"ttl":8,"damage":60,"enemySpeed":360,"enemyTurnRate":1.6},
   "flare":{"maxCharges":3,"rechargeSec":20,"hardTurnEvadeChance":0.3},
   "enemy":{"baseMissileInterval":8},
   "waveGap":3}
  ```
- ステージ（各ステージの戦闘が3〜5分に収まる量）

  | No. | mission | theme | wingmen | waves | parTime | targetScore | enemyFireInterval | enemyStatMul | その他 |
  |---|---|---|---|---|---|---|---|---|---|
  | 1 | intercept | ocean-day | mio | 戦闘機4（vee）→ 戦闘機6 → boss：leader1＋戦闘機2 | 210 | 1800 | 2.6 | 1.0 | |
  | 2 | defense | harbor-dusk | mio, shota | 爆撃機4＋戦闘機2 → 爆撃機4＋戦闘機4 → boss：heavyBomber1＋戦闘機4 | 240 | 2600 | 2.52 | 1.04 | facility の position は原点、radius 150、protectedHp 800 |
  | 3 | escort | storm-ocean | shota | 戦闘機4（2機は target protected）→ startsAfter 70 で戦闘機6（3機は protected）→ startsAfter 70 で boss：leader1＋戦闘機4 | 230 | 1900 | 2.44 | 1.08 | protectedHp 600、escortSpeed 100、escortPath は全長およそ 22000 の折れ線 |

- [ ] **Step 1: 失敗するテストを書く**（`tests/core/stageSchema.test.ts`）
  - `STAGES` の3件が読み込め、`no` が 1, 2, 3 の順に並ぶ。
  - どの `protectedHp` も 600 以上 1000 以下。
  - どの `enemyFireInterval` も 1.5 以上 2.6 以下で、ステージが進むにつれて増えない。
  - `validateStage({...stage01, mission: 'bogus'})` は `/mission/` に一致する Error を投げる。
  - defense なのに `facility` が無いとき、escort なのに `escortPath` が2点未満のとき、`waves` が空のときも Error を投げる。
  - 各ステージで、全敵の得点の合計に対する `targetScore` の割合が 0.7 以上 0.9 以下。

- [ ] **Step 2:** `npx vitest run tests/core/stageSchema.test.ts` を実行し、FAIL すること（モジュールが無い）。
- [ ] **Step 3:** 型・JSON・`validateStage`・`src/data/index.ts` を実装する。
- [ ] **Step 4:** 同じコマンドで PASS すること。
- [ ] **Step 5: コミット** `git commit -m "Add data types, game data JSON and stage 1-3 definitions"`

### Task 3: 評価と難易度

**Files:**
- Create: `src/core/rank.ts`, `src/core/difficulty.ts`
- Test: `tests/core/rank.test.ts`, `tests/core/difficulty.test.ts`

**Interfaces:**
- Produces:
  ```ts
  interface RankInput { score: number; targetScore: number; hpRatio: number; protectedHpRatio?: number;
    time: number; parTime: number; retries: number }
  interface RankBreakdown { scorePts: number; hpPts: number; timePts: number; retryPenalty: number; total: number; rank: Rank }
  function computeRank(i: RankInput): RankBreakdown
  function rankFromTotal(total: number): Rank     // しきい値の判定だけを行う
  function rankOrder(r: Rank): number            // S=4 … D=0。最高評価の比較に使う
  interface EffectiveEnemy { hp: number; gunDamage: number; missileDamage: number; bombDamage: number;
    fireInterval: number; missileInterval: number }
  function effectiveEnemy(def: EnemyDef, stage: StageDef, diff: Difficulty): EffectiveEnemy
  ```

計算式（設計書 6.10・6.8）:
- `scorePts = 50 × min(1, score / targetScore)`
- `hpPts = 25 × 割合`。割合は、`protectedHpRatio` があれば `(hpRatio + protectedHpRatio) / 2`、無ければ `hpRatio`。
- `timePts = 25 × clamp((2 × par − time) / par, 0, 1)`
- `retryPenalty = 10 × retries`
- `total = max(0, scorePts + hpPts + timePts − retryPenalty)`
- 評価のしきい値は、90 以上が S、75 以上が A、60 以上が B、40 以上が C、それ未満が D。
- `effectiveEnemy` は次のとおり。
  - `hp = def.hp × stage.enemyStatMul × mul.enemyHp`
  - ダメージ3種 ＝ 元の値 × `stage.enemyStatMul` × `mul.enemyDamage`
  - `fireInterval = stage.enemyFireInterval × mul.fireInterval`
  - `missileInterval = TUNING.enemy.baseMissileInterval / mul.missileFreq`

- [ ] **Step 1: 失敗するテストを書く**
  - 満点（`score = target`、hp 1、`time = par`、retries 0）のとき、total は 100 で評価は S。
  - 合計がちょうど 90 になるとき（score 満点、hp 1、`time = 1.4 × par`）は S。`time = 1.41 × par` なら A。
  - `time = 2 × par` なら timePts は 0。`time = 1.5 × par` なら 12.5。
  - `hpRatio 1`・`protectedHpRatio 0.5` なら hpPts は 18.75。
  - retries 2 なら retryPenalty は 20。どんな入力でも total は 0 未満にならない。
  - `rankFromTotal`：90 は S、89.99 は A、75 は A、74.99 は B、60 は B、40 は C、39.9 は D。
  - `effectiveEnemy(fighter, stage01, 'easy')` は `{hp: 24, gunDamage: 2, missileDamage: 9, bombDamage: 0, fireInterval: 3.64, missileInterval: 16}`（小数は `toBeCloseTo`）。
  - `'hard'` で stage02 の戦闘機は `hp ≈ 37.44`、`fireInterval ≈ 2.016`。
- [ ] **Step 2:** `npx vitest run tests/core/rank.test.ts tests/core/difficulty.test.ts` で FAIL すること。
- [ ] **Step 3:** 実装する。
- [ ] **Step 4:** 同じコマンドで PASS すること。
- [ ] **Step 5: コミット** `git commit -m "Add rank formula and difficulty multipliers"`

### Task 4: 設定・セーブ・進行

**Files:**
- Create: `src/core/settings.ts`, `src/core/save.ts`, `src/core/progress.ts`
- Test: `tests/core/settings.test.ts`, `tests/core/save.test.ts`, `tests/core/progress.test.ts`

**Interfaces:**
- Produces:
  ```ts
  type AssistSetting = 'auto' | 'on' | 'off';
  interface Settings { bgmVolume: number; sfxVolume: number; stickSensitivity: number; invertY: boolean;
    pcControl: 'keyboard' | 'mouse'; assist: { aim: AssistSetting; autoLevel: AssistSetting; collision: AssistSetting };
    quality: 'auto' | 'high' | 'medium' | 'low'; autoSpeed: 'slow' | 'normal' | 'fast'; defaultView: 'cockpit' | 'third' }
  interface Assists { aim: boolean; autoLevel: boolean; collision: boolean }
  const DEFAULT_SETTINGS: Settings   // bgm 0.6, sfx 0.8, 感度 1.0, 反転 false, keyboard, アシストはすべて auto, quality auto, autoSpeed normal, cockpit
  function resolveAssists(s: Settings, d: Difficulty): Assists   // auto の場合、easy は3つとも true、それ以外は collision だけ true

  interface StageRecord { bestRank: Rank; bestScore: number; bestTime: number }
  interface SaveData { version: 1; records: Record<string /*stageNo*/, Partial<Record<Difficulty, StageRecord>>>;
    unlockedAircraft: AircraftId[]; settings: Settings; seenDialogue: string[] /* "1:pre" など */ }
  interface KeyValueStore { getItem(k: string): string | null; setItem(k: string, v: string): void }
  const SAVE_KEY = 'ace-of-earth/save';
  const CURRENT_VERSION = 1;
  function createDefaultSave(): SaveData                  // unlockedAircraft: ['EF-01']
  function migrateWith(raw: unknown, migrations: Record<number, (o: any) => any>, current: number): SaveData
  function loadSave(store: KeyValueStore): SaveData        // 例外を投げない
  function writeSave(store: KeyValueStore, data: SaveData): boolean   // 失敗したら false を返す。例外は投げない

  interface StageResult { stageNo: number; difficulty: Difficulty; rank: Rank; score: number; time: number }
  function isStageAvailable(save: SaveData, stageNo: number): boolean   // 1 は常に true。n は n-1 をどれかの難易度でクリア済みなら true
  function applyStageResult(save: SaveData, r: StageResult, aircraft: AircraftDef[]): { save: SaveData; newlyUnlocked: AircraftId[] }
  ```

ルール:
- `migrateWith` は、`raw.version` から `current` まで `migrations[v]` を順に適用する。未知の版や、オブジェクトでない入力には Error を投げる。結果の `settings` は `DEFAULT_SETTINGS` に重ねる（欠けた項目を初期値で埋める）。
- `loadSave` は、JSON の読み込みか変換に失敗したら、元の文字列を `ace-of-earth/save-corrupt-<Date.now()>` に退避し、`createDefaultSave()` を返す。
- `writeSave` は `setItem` が例外を投げたら false を返す。`console.warn` は最初の1回だけ出す。
- `applyStageResult` は元の `save` を書き換えない。
  - 最高評価は `rankOrder` で比べて高い方、最高スコアは大きい方、最短タイムは小さい方を残す。
  - `aircraft.unlockStage === stageNo` の機体を解放する。

- [ ] **Step 1: 失敗するテストを書く**
  - `resolveAssists(DEFAULT_SETTINGS, 'easy')` は3つとも true。`'normal'` は `{aim: false, autoLevel: false, collision: true}`。`aim: 'off'` なら easy でも aim は false。
  - 保存して読み込むと、同じ内容に戻る（`Map` で作った偽のストアを使う）。
  - JSON として読めない文字列を入れて `loadSave` すると、初期値が返り、`save-corrupt-` で始まるキーに元の文字列が残る。
  - `version: 99` は初期値に戻る。
  - `migrateWith({version: 0, foo: 1}, {0: o => ({...o, version: 1, records: {}, unlockedAircraft: ['EF-01'], seenDialogue: []})}, 1)` は version 1 を返し、settings が初期値で埋まる。
  - `settings` が `{bgmVolume: 0.2}` だけのデータを読み込むと、`bgmVolume` は 0.2、ほかは初期値になる。
  - 【Review Focus 5】`setItem` が常に例外を投げるストアでも、`writeSave` は例外を投げずに false を返す。2回呼んでも `console.warn` は1回だけ。
  - `isStageAvailable(初期値, 2)` は false。ステージ1をクリアした後は true。
  - ステージ3の結果を適用すると `newlyUnlocked` は `['EF-02']`。もう一度適用すると `[]`。
  - 評価 A の記録に B の結果を適用しても bestRank は A のまま。bestScore は大きい方、bestTime は小さい方が残る。
  - 記録は難易度ごとに分かれる（hard の結果で normal の記録は変わらない）。
- [ ] **Step 2:** `npx vitest run tests/core/settings.test.ts tests/core/save.test.ts tests/core/progress.test.ts` で FAIL すること。
- [ ] **Step 3:** 実装する。
- [ ] **Step 4:** 同じコマンドで PASS すること。
- [ ] **Step 5: コミット** `git commit -m "Add settings, versioned save with recovery, and progress rules"`

### Task 5: 台本の読み込み・無線・ステージ1〜3の台本

**Files:**
- Create: `src/core/script.ts`, `src/core/radio.ts`, `src/data/script/stage01.txt`〜`stage03.txt`
- Modify: `src/data/index.ts`（`SCRIPTS: Record<number, Script>` を `?raw` で読み込み、`parseScript` に通す）
- Test: `tests/core/script.test.ts`, `tests/core/radio.test.ts`

**Interfaces:**
- Consumes: `CHARACTERS`（alias から CharacterId を引く）
- Produces:
  ```ts
  type Trigger = { type: 'wave'; wave: number } | { type: 'boss' }
    | { type: 'hp'; target: 'player' | 'protected'; below: number /*0..1*/ } | { type: 'time'; at: number };
  interface Line { speaker: CharacterId; text: string }
  interface Script { pre: Line[]; post: Line[]; radio: { trigger: Trigger; lines: Line[] }[] }
  class ScriptError extends Error { line: number }
  function parseScript(src: string, aliases: Record<string, CharacterId>): Script
  type RadioEvent = { type: 'wave'; wave: number } | { type: 'boss' }
    | { type: 'hp'; target: 'player' | 'protected'; ratio: number } | { type: 'time'; t: number };
  class RadioScheduler { constructor(entries: Script['radio']); onEvent(e: RadioEvent): Line[][] }
  ```

書式（設計書 6.15）:
- 見出しは `[pre]`、`[post]`、`[radio wave2]`、`[radio boss]`、`[radio hp player 30]`、`[radio hp protected 50]`、`[radio time 90]`。ウェーブの番号は1から数える。hp の数値は % で書き、`below` には 0〜1 の値にして入れる。
- 本文は1行ごとに `名前: セリフ`。区切りは半角の `:` でも全角の `：` でもよい。
- 空行と `#` で始まる行は無視する。
- 次の場合は `ScriptError` にし、行番号を付ける。
  - 見出しより前に本文がある。
  - 見出しの形がわからない。
  - 名前が alias に無い。
- `RadioScheduler` は、各項目を1回だけ出す。hp は `ratio < below` を最初に満たしたとき、time は `t >= at` を最初に満たしたときに出す。

台本の内容（設計書 6.15）:
- 人物の口調
  - 隼人：まっすぐなエース
  - 澪：冷静な狙撃手
  - 翔太：熱血の若手
  - 橘：重みのある指揮官
  - ひかり：明るい管制官
- 各ステージの量：出撃前 8〜15行、無線の合計 3〜8行、帰還後 5〜10行。
- 各ステージの筋
  - 1：南西諸島沖に反乱軍「ヴァルキリア同盟」の偵察編隊が現れる。開戦の気配。
  - 2：横須賀港への空襲。夕景の港を守る。
  - 3：積乱雲帯で医療物資の輸送機を護衛する。帰還後に EF-02 ツバメが配備される。橘が敵に凄腕のエースがいることを口にする（ヴァイスの名前はまだ出さない）。
- ヴァイスは第1段階では登場させない。離反の理由（軍上層部の隠蔽）は、橘の歯切れの悪さなどで、ほのめかす程度にとどめる。

- [ ] **Step 1: 失敗するテストを書く**
  - 例文（`[pre]` 2行、`[radio wave2]` 1行、`[post]` 1行、全角の `：` を含む）を読み込むと、期待どおりの構造になる。
  - `[radio hp protected 50]` は `{type: 'hp', target: 'protected', below: 0.5}` になる。
  - 名前が「ゼロ」の行では、`ScriptError` の `line` がその行番号になる。
  - `SCRIPTS[1..3]` はすべて読み込める。行数が上の範囲に収まり、無線のきっかけが指すウェーブ番号は、そのステージのウェーブ数以下。
  - `RadioScheduler`：wave 2 のイベントを2回送っても、出るのは1回だけ。hp 0.6 では出ず、0.4 で1回出て、0.3 ではもう出ない。
- [ ] **Step 2:** `npx vitest run tests/core/script.test.ts tests/core/radio.test.ts` で FAIL すること。
- [ ] **Step 3:** 読み込み・無線・3ステージの台本を書く。
- [ ] **Step 4:** 同じコマンドで PASS すること。
- [ ] **Step 5: コミット** `git commit -m "Add script parser, radio scheduler and stage 1-3 scripts"`

### Task 6: ウェーブの進行・チェックポイント・固定刻み

**Files:**
- Create: `src/core/waves.ts`, `src/core/checkpoint.ts`, `src/core/stepper.ts`
- Test: `tests/core/waves.test.ts`, `tests/core/checkpoint.test.ts`, `tests/core/stepper.test.ts`

**Interfaces:**
- Produces:
  ```ts
  type WaveEvent = { type: 'waveStart'; index: number; boss: boolean } | { type: 'spawn'; group: SpawnGroup; wave: number }
    | { type: 'allWavesCleared' };
  class WaveDirector {
    constructor(waves: WaveDef[], gap: number /*TUNING.waveGap*/)
    update(time: number, aliveHostiles: number): WaveEvent[]
    restart(fromWave: number, time: number): WaveEvent[]   // チェックポイントへ戻すとき
    readonly currentWave: number
  }
  interface Checkpoint { waveIndex: number; missiles: number; protectedHp: number | null; escortProgress: number | null }
  function restoreState(cp: Checkpoint, ac: AircraftDef): { playerHp: number; missiles: number;
    protectedHp: number | null; escortProgress: number | null }
  class FixedStepper { constructor(stepMs = 1000 / 60, maxFrameMs = 250); advance(frameMs: number): number /*進める刻み数*/; readonly alpha: number }
  ```

ルール:
- 最初の `update` でウェーブ0を始める。各 `group` は、ウェーブ開始から `delay` 秒後（既定は0）に出す。
- `startsAfter` の無いウェーブは、前のウェーブの敵をすべて出し終え、かつ `aliveHostiles === 0` になってから `gap` 秒後に始まる。
- `startsAfter` があるウェーブは、前のウェーブの開始から `startsAfter` 秒たった時点か、前のウェーブを片付けて `gap` 秒たった時点の、早い方で始まる。
- 最後のウェーブを片付けたら `allWavesCleared` を1回だけ出す。
- `restoreState`：playerHp は `ac.hp`（満タン）、それ以外はチェックポイントの値をそのまま返す。
- `FixedStepper`：1フレームの時間が `maxFrameMs` を超えたら `maxFrameMs` として扱い、余りは `alpha`（0〜1）に入れる。

- [ ] **Step 1: 失敗するテストを書く**
  - stage01 のウェーブで、最初の update は `waveStart 0` と、delay 0 のグループの spawn を出す。
  - 敵が残っている間は次のウェーブが始まらない。0機になってから 3 秒後に `waveStart 1` が出る。
  - ボスのウェーブの `waveStart` では `boss: true`。最後に `allWavesCleared` が1回だけ出る。
  - stage03（startsAfter 70）では、敵が残っていても、t=70 に `waveStart 1` が出る。
  - `restart(1, t)` で `waveStart 1` と、そのウェーブの spawn がもう一度出る。
  - `restoreState` は hp を満タンにし、missiles 12 と protectedHp 430 はそのまま返す。
  - 【Review Focus 1】`advance(16.67)` は 1。`advance(5000)`（タブから戻ったとき）は 14 以上 15 以下で、15 を超えない。
  - 新しい stepper で `advance(10)` は 0 を返して `alpha ≈ 0.6`、続く `advance(10)` は 1 を返して `alpha ≈ 0.2`。
- [ ] **Step 2:** `npx vitest run tests/core/waves.test.ts tests/core/checkpoint.test.ts tests/core/stepper.test.ts` で FAIL すること。
- [ ] **Step 3:** 実装する。
- [ ] **Step 4:** 同じコマンドで PASS すること。
- [ ] **Step 5: コミット** `git commit -m "Add wave director, checkpoint restore and fixed-step timing"`

### Task 7: 飛行とアシスト

**Files:**
- Create: `src/game/input.ts`, `src/game/flight.ts`
- Test: `tests/game/flight.test.ts`

**Interfaces:**
- Consumes: `TUNING.flight`, `AircraftDef`, `Assists`
- Produces:
  ```ts
  interface FlightInput { pitch: number /*-1..1, +は上昇*/; turn: number /*-1..1, +は右*/; throttle: -1 | 0 | 1;
    lookX: number; lookY: number; gun: boolean; missile: boolean /*押した瞬間だけ true*/; flare: boolean /*同じ*/ }
  const NEUTRAL_INPUT: FlightInput
  interface FlightState { position: Vector3; orientation: Quaternion; speed: number; bank: number;
    outOfBoundsTime: number; autoReturn: boolean }
  function createFlightState(position: Vector3, headingRad: number, ac: AircraftDef): FlightState   // 速度は巡航
  interface FlightStepResult { groundHit: boolean; boundaryWarning: boolean }
  function stepFlight(s: FlightState, input: FlightInput, ac: AircraftDef, assists: Assists,
    terrainHeight: (x: number, z: number) => number, dt: number): FlightStepResult   // s を書き換える
  function forwardOf(s: FlightState): Vector3
  ```
  `Vector3` と `Quaternion` は three のもの。

ルール（設計書 6.3・6.7。値は TUNING）:
- 速度は `min × speedMul` から `max × speedMul` の間。throttle 0 のときは `cruise × speedMul` へ `accel` で戻る。
- `turn` は目標のバンク角を `turn × maxBank` にし、`bankRate` で近づける。ヨーの角速度は `turnRate × turnMul × sin(bank)`。
- `pitch` の角速度は `pitch × pitchRate × turnMul`。
- 自動水平復帰が有効で `turn` が 0 のときは、バンク角を `autoLevelRate` で 0 へ戻す。無効なら、そのときのバンク角を保つ。
- 衝突防止が有効で、1.5 秒後の予測高度（いまの高さ＋縦の速度×1.5）が `collisionAssistAltitude` 未満になるときは、`pitch` の入力を上向きの +1 に置き換える。
- 地面より下に入ったら、`groundHit: true` にし、地面＋5 の高さへ戻して、縦の速度を上向きに反転する。ダメージの `groundBounceDamage` は World が与える。
- 高度は `ceiling` を超えないようにする。
- 原点から水平に `areaRadius` より外では `boundaryWarning: true` にし、`outOfBoundsTime` を加算する。`autoReturnAfter` 秒を超えたら `autoReturn` を true にし、原点へ向けて自動で旋回する。区域内に戻ったら、両方とも元に戻す。

- [ ] **Step 1: 失敗するテストを書く**（`dt = 1/60` で N 回進める補助関数を使う）
  - EF-01 で throttle +1 を 10 秒続けると、速度は 260。EF-02 では 299。
  - throttle −1 を 10 秒続けると 90。その後 throttle 0 で 10 秒たつと 160 に戻る。
  - turn +1 を 2 秒続けると、バンク角は 0 より大きく 1.2 以下。機首の向きは右（+x 側。初期の機首が −z の場合）に回る。
  - autoLevel が有効なら、turn 0 で 2 秒たつとバンク角は 0.05 未満。無効なら、2 秒前と同じ。
  - 高さ 200 で機首を 30° 下げ、pitch 0 のまま 5 秒進める。
    - 衝突防止が有効なら、`groundHit` が一度も true にならず、2 秒以内に縦の速度が 0 以上になる。
    - 無効なら、5 秒以内に `groundHit` が true になり、位置は地面より上に戻る。
  - x = 4100 では `boundaryWarning` が true。10 秒を超えると `autoReturn` が true になり、5 秒後には原点との距離が縮んでいる。
- [ ] **Step 2:** `npx vitest run tests/game/flight.test.ts` で FAIL すること。
- [ ] **Step 3:** 実装する。
- [ ] **Step 4:** 同じコマンドで PASS すること。
- [ ] **Step 5: コミット** `git commit -m "Add arcade flight model with assists and area boundary"`

### Task 8: 武装（機関砲・ロックオン・ミサイル・フレア・警報）

**Files:**
- Create: `src/game/weapons.ts`
- Test: `tests/game/weapons.test.ts`

**Interfaces:**
- Consumes: `TUNING.gun / lock / missile / flare`
- Produces:
  ```ts
  type Owner = 'player' | 'wingman' | 'enemy';
  interface Bullet { pos: Vector3; vel: Vector3; owner: Owner; damage: number; ttl: number }
  function fireBullet(pos: Vector3, dir: Vector3, owner: Owner, damage: number): Bullet   // ttl は range / bulletSpeed
  function aimAssistDir(forward: Vector3, shooter: Vector3, targets: Vector3[]): Vector3   // 機首から aimAssistRad 以内でいちばん近い角度の敵へ向ける。無ければ forward
  interface LockState { targetId: number | null; progress: number; locked: boolean }
  function updateLock(lock: LockState, pos: Vector3, forward: Vector3,
    targets: { id: number; pos: Vector3 }[], dt: number): LockState
  interface Missile { id: number; pos: Vector3; vel: Vector3; targetId: number | null; owner: Owner;
    damage: number; ttl: number; speed: number; turnRate: number }
  function stepMissile(m: Missile, targetPos: Vector3 | null, dt: number): void
  interface FlareState { charges: number; recharge: number }
  function tryFlare(f: FlareState): boolean   // 回数を減らす。0 なら false
  function stepFlare(f: FlareState, dt: number): void
  function decoyMissiles(ms: Missile[], victimId: number): number      // victimId を追うミサイルの targetId を null にし、外した数を返す
  function hardTurnEvade(ms: Missile[], victimId: number, victimPos: Vector3, bank: number, turnInput: number, rng: () => number): number
  type Warning = 'none' | 'locked' | 'incoming';
  function computeWarning(enemyLocking: boolean, incoming: number): Warning
  ```

ルール:
- ロックオンの対象になるのは、機首から `coneRad` 以内、かつ `range` 以内の敵。その中で角度がいちばん小さい敵を選ぶ。
  - 同じ敵が円の中にいる間は、`progress` に `dt / lock.time` を足す。1 に達したら `locked` にする。
  - 対象が円から出たら 0 に戻す。別の敵に切り替わったときも 0 から数え直す。
- ミサイルは、目標の方向へ1秒あたり最大 `turnRate` だけ曲がる。`targetId` が null なら直進する。`ttl` が尽きたら消す（消すのは World）。
- フレアは、使うと1回分減る。`recharge` を `dt` ずつ進め、`rechargeSec` に達するごとに1回分回復する。最大は `maxCharges`。満タンの間は `recharge` を 0 に保つ。
- 急旋回での回避は、`|bank| > 1.0` かつ `|turnInput| > 0.8` のとき、300 以内に来ている各ミサイルについて、1発につき1回だけ `hardTurnEvadeChance` の確率で外す。判定を済ませたミサイルは覚えておく。

- [ ] **Step 1: 失敗するテストを書く**
  - 真正面 1000 先の敵に対して、0.8 秒たつと `locked` になり、0.7 秒ではまだならない。
  - 途中で敵が円の外（機首から 30°）に出ると、`progress` が 0 に戻る。
  - 円の中に 5° と 10° の敵がいれば、5° の敵を選ぶ。
  - `aimAssistDir`：2° 先の敵には向きが寄り、10° 先の敵には寄らない。
  - 90° 横にいる目標へ向けて `stepMissile` を 0.5 秒進めても、向きの変化は `2.2 × 0.5` ラジアン以下。
  - フレアは3回使えて、4回目は false。20 秒たつと1回分戻り、60 秒たっても3回を超えない。
  - `decoyMissiles` は、自機を追う2発を外して 2 を返し、僚機を追う1発には触れない。
  - `hardTurnEvade` で rng が常に 0.1 なら、300 以内の1発を外す。同じミサイルは2回判定しない。rng が 0.9 なら外さない。
  - `computeWarning(false, 0)` は `'none'`、`(true, 0)` は `'locked'`、`(true, 1)` は `'incoming'`。
- [ ] **Step 2:** `npx vitest run tests/game/weapons.test.ts` で FAIL すること。
- [ ] **Step 3:** 実装する。
- [ ] **Step 4:** 同じコマンドで PASS すること。
- [ ] **Step 5: コミット** `git commit -m "Add guns, lock-on, missiles, flares and missile warning"`

### Task 9: 敵と僚機の AI

**Files:**
- Create: `src/game/ai.ts`
- Test: `tests/game/ai.test.ts`

**Interfaces:**
- Produces:
  ```ts
  interface AiBody { id: number; pos: Vector3; forward: Vector3; speed: number }
  interface AiCommand { pitch: number; turn: number; throttle: -1 | 0 | 1; fireGun: boolean; fireMissile: boolean }
  interface FighterMemory { mode: 'pursue' | 'breakOff' | 'evade'; modeTime: number; missileCooldown: number; gunCooldown: number }
  function steerToward(body: AiBody, point: Vector3): { pitch: number; turn: number }   // -1..1
  function fighterAi(self: AiBody, mem: FighterMemory, target: AiBody, incomingMissile: boolean,
    fx: EffectiveEnemy, aggressive: boolean, rng: () => number, dt: number): AiCommand
  function bomberAi(self: AiBody, facility: Vector3 | null, transport: AiBody | null): AiCommand
  function wingmanAi(self: AiBody, enemies: AiBody[], player: AiBody): AiCommand & { targetId: number | null }
  ```

ルール【Claudeの判断】:
- **fighterAi**
  - pursue：目標の 1 秒先の位置へ向かう。距離 600 以内で、機首から 8° 以内に目標がいれば `fireGun`。`gunCooldown` は `fx.fireInterval` で、撃ったら加算する。
  - ミサイルが使えて、`missileCooldown` が 0 で、2000 以内かつ 15° 以内なら `fireMissile`。`missileCooldown` は `fx.missileInterval`。
  - 距離 250 以内に入るか、pursue が 6 秒続いたら breakOff にし、3 秒間、目標と逆の方向へ旋回してから pursue に戻る。
  - `incomingMissile` が初めて true になったとき、rng < 0.5 なら evade にし、2 秒間、急旋回と加速を続ける。
  - `aggressive`（leader）のときは、breakOff を 1.5 秒にし、射撃の間隔を 0.7 倍にする。
- **bomberAi**：facility（無ければ transport）の真上、高度 400 を目指してまっすぐ進む。爆撃の判定は World が行う。
- **wingmanAi**：自機から 2000 以内にいる敵のうち、いちばん近い敵を追う。600 以内かつ 8° 以内なら撃つ。敵がいなければ、自機の右後方 80 の位置へ戻る。

- [ ] **Step 1: 失敗するテストを書く**
  - `steerToward`：右前の点に対しては turn > 0、上前の点に対しては pitch > 0、真正面に対しては両方とも絶対値が 0.05 未満。
  - fighter は、目標が正面 500 先なら、最初の呼び出しで `fireGun` が true。`fireInterval` 秒たつまでは再び撃たない。
  - 200 まで近づくと breakOff になり、3 秒後に pursue に戻る。leader では 1.5 秒で戻る。
  - `incomingMissile` が true で rng が 0.3 なら evade になり、rng が 0.7 なら evade にならない。
  - wingman は、自機から 2500 離れた敵は無視し、1500 の敵を `targetId` に選ぶ。
  - bomber は、facility の方向へ向かうコマンドを返す。
- [ ] **Step 2:** `npx vitest run tests/game/ai.test.ts` で FAIL すること。
- [ ] **Step 3:** 実装する。
- [ ] **Step 4:** 同じコマンドで PASS すること。
- [ ] **Step 5: コミット** `git commit -m "Add fighter, bomber and wingman AI"`

### Task 10: World と任務の勝敗

**Files:**
- Create: `src/game/mission.ts`, `src/game/world.ts`
- Test: `tests/game/mission.test.ts`, `tests/game/world.test.ts`

**Interfaces:**
- Consumes: `effectiveEnemy`（Task 3）、`Assists`（Task 4）、`WaveDirector`・`Checkpoint`・`restoreState`（Task 6）、`stepFlight`（Task 7）、武装の関数（Task 8）、AI の関数（Task 9）。無線（`RadioScheduler`）は World ではなく Task 15 の戦闘セッションが扱う。
- Produces:
  ```ts
  type MissionStatus = 'running' | 'won' | 'lost';
  function evaluateMission(type: MissionType, s: { allWavesCleared: boolean; protectedHp: number | null;
    escortProgress: number | null }): MissionStatus   // lost を最優先する。escort は進み具合が 1 以上で won
  type EntityKind = EnemyKind | 'player' | 'wingman' | 'transport' | 'facility';
  interface Entity { id: number; kind: EntityKind; team: 'ally' | 'enemy'; pos: Vector3; quat: Quaternion;
    hp: number; maxHp: number; radius: number; alive: boolean; characterId?: CharacterId }
  type WorldEvent =
    | { type: 'kill'; id: number; kind: EnemyKind; by: Owner; points: number; pos: Vector3 }
    | { type: 'playerHit'; damage: number } | { type: 'protectedHit'; damage: number }
    | { type: 'gun'; owner: Owner } | { type: 'missileLaunch'; owner: Owner } | { type: 'flare' }
    | { type: 'explosion'; pos: Vector3; size: number } | { type: 'groundHit' }
    | { type: 'waveStart'; index: number; boss: boolean } | { type: 'checkpoint' }
    | { type: 'playerDown' } | { type: 'missionEnd'; status: 'won' | 'lost' };
  interface HudState { hp: number; maxHp: number; missiles: number; flares: number; flareRecharge: number;
    speed: number; altitude: number; lock: LockState; warning: Warning; incomingDir: Vector3 | null;
    objective: string; protected: { hp: number; max: number } | null; escortProgress: number | null;
    wave: number; boundary: { warning: boolean; secondsLeft: number }; enemiesLeft: number }
  interface WorldOptions { stage: StageDef; difficulty: Difficulty; aircraft: AircraftDef; assists: Assists; rng?: () => number }
  class World {
    constructor(o: WorldOptions)
    step(input: FlightInput): WorldEvent[]             // 1/60 秒だけ進める
    restoreCheckpoint(): void                          // retries を1増やす
    readonly player: Entity; readonly flight: FlightState
    readonly entities: Entity[]; readonly bullets: Bullet[]; readonly missiles: Missile[]
    readonly score: number; readonly time: number; readonly retries: number; readonly status: MissionStatus
    hud(): HudState
    terrainHeight(x: number, z: number): number         // 海のテーマでは 0
  }
  ```

ルール:
- 自機は原点の南 3000、高度 600 から、北（−z）向きに出る。僚機は `stage.wingmen` の順に自機の左右後方へ置く。
- 敵は `SpawnGroup.position` を中心に、`formation` に沿って 60 間隔で並べる。`target: 'protected'` の敵は facility か transport を狙う。
- 当たり判定は球と球で行う。弾の半径は 0（線分と球の判定でよい）。
- 撃墜の得点は、`by: 'player'` のときだけ `score` に加える。
- 爆撃機は、facility から水平に 250 以内を通るたびに `bombDamage` を1回与え、そのまま 1500 先まで進んでから折り返す。
- 輸送機は `escortPath` の上を `escortSpeed` で進み、`escortProgress` は 0〜1。狙われると対象になり、被弾すると `protectedHit` になる。
- 各ウェーブの開始時にチェックポイントを記録し、`checkpoint` イベントを出す。最初のウェーブでは出さない。
- 自機の HP が 0 になったら `playerDown` を出し、`step` はその後、何もしない。`restoreCheckpoint` は次の流れにする。
  - 敵・弾・ミサイルをすべて消す。
  - `restoreState` を適用する。
  - 自機をチェックポイントのウェーブの開始位置（敵の出現位置から 2500 手前）へ戻す。
  - `WaveDirector.restart` を呼ぶ。`time` は戻さない。
- 守る対象の HP が 0 になったら、`missionEnd lost` を出す。この場合も `restoreCheckpoint` で再開できる。
- 地面に当たったら `groundBounceDamage` を与える。
- 照準アシストが有効なら、自機の弾の向きを `aimAssistDir` で決める。
- フレアの入力があり、`tryFlare` が true なら、`decoyMissiles` を呼んで `flare` イベントを出す。急旋回での回避（`hardTurnEvade`）は毎ステップ判定する。
- 警報の `enemyLocking` は、自機から 2000 以内で、機首から 15° 以内に自機を捉えている敵の戦闘機（pursue 中）が1機でもいれば true にする。`incomingDir` は、自機を追ういちばん近いミサイルの方向にする。

- [ ] **Step 1: 失敗するテストを書く**（rng を固定する）
  - `evaluateMission`
    - intercept：片付いたら won。
    - defense：片付いても protectedHp が 0 なら lost。
    - escort：進み具合 1 なら、ウェーブが残っていても won。HP 0 なら lost。
  - World
    - stage01 で最初の `step` は `waveStart 0` を出し、敵の数は4になる。
    - 自機の正面 400 に戦闘機を1機置き、gun を押し続けると、3 秒以内に `kill`（by player、100点）が出て、`score` は 100 になる。
    - 僚機が撃墜しても `score` は増えない（kill の by が wingman のものを直接作って確かめる）。
    - normal の stage02 で facility の真上を爆撃機が通ると、`protectedHit` が出て、protected の hp が 62.4 減る（60 × stage02 の倍率 1.04）。
    - 自機の hp を 0 にすると `playerDown` が出る。`restoreCheckpoint` の後は、hp が満タン、retries が 1、time が減っていない。
    - stage03 で 10 秒進めると、`escortProgress` は 0 より大きく、`escortSpeed × 10 / 全長` に近い。
- [ ] **Step 2:** `npx vitest run tests/game/mission.test.ts tests/game/world.test.ts` で FAIL すること。
- [ ] **Step 3:** 実装する。
- [ ] **Step 4:** 同じコマンドで PASS すること。`npm test` 全体も PASS すること。
- [ ] **Step 5: コミット** `git commit -m "Add World simulation with missions, scoring and checkpoints"`

### Task 11: 描画（トゥーン・モデル・舞台・エフェクト・画質の自動調整）

**Files:**
- Create: `src/render/toon.ts`, `src/render/models.ts`, `src/render/themes.ts`, `src/render/effects.ts`, `src/render/quality.ts`, `src/render/renderer.ts`
- Test: `tests/render/quality.test.ts`

**Interfaces:**
- Consumes: `World`, `WorldEvent`, `ThemeId`
- Produces:
  ```ts
  function toonMaterial(color: number): THREE.MeshToonMaterial   // 3段階のグラデーションテクスチャを共有する
  function withOutline(mesh: THREE.Mesh, thickness?: number): THREE.Group   // 裏面を黒で描き、輪郭線にする
  type ModelId = AircraftId | 'enemy-fighter' | 'enemy-leader' | 'bomber' | 'heavy-bomber' | 'transport' | 'harbor';
  function buildModel(id: ModelId): THREE.Group   // 機首は −z
  interface ThemeDef { skyTop: number; skyHorizon: number; fog: number; fogNear: number; fogFar: number;
    sunDir: Vec3; sun: number; ambient: number; surface: 'sea' | 'harbor'; storm: boolean }
  const THEMES: Record<ThemeId, ThemeDef>
  type QualityLevel = 'high' | 'medium' | 'low';
  interface QualityProfile { pixelRatioCap: number; particles: number; drawDistance: number; outlines: boolean }
  const QUALITY: Record<QualityLevel, QualityProfile>   // high {2, 1.0, 1.0, true}, medium {1.5, 0.6, 0.8, true}, low {1.0, 0.3, 0.6, false}
  class QualityController { constructor(start: QualityLevel, auto: boolean); sample(frameMs: number, nowSec: number): QualityLevel | null }
  class GameRenderer {
    constructor(canvas: HTMLCanvasElement, theme: ThemeId)
    sync(world: World, alpha: number): void   // id ごとにメッシュを作成・更新・削除する
    onEvents(events: WorldEvent[]): void      // 爆発・発砲炎・ミサイルの煙・フレア
    setView(v: 'cockpit' | 'third'): void; setLook(x: number, y: number): void
    project(p: Vector3): { x: number; y: number; z: number }   // NDC。HUD で使う
    applyQuality(q: QualityLevel): void; resize(w: number, h: number): void
    render(): void; dispose(): void
    readonly drawCalls: number
  }
  ```

ルール:
- **QualityController**
  - 直近 120 フレームの平均を見る。
  - 平均が 20ms を超えた状態が 2 秒続いたら、1段階下げる。
  - 平均が 13ms 未満の状態が 10 秒続いたら、1段階上げる。
  - 変更してから 5 秒間は、次の変更をしない。上の「2 秒」「10 秒」の数え始めも、この 5 秒が明けてからにする。
  - `auto` が false のときは常に null を返す。
- **機体のシルエット**：EF-01 は標準の後退翼、EF-02 は細身の前進翼にする。敵は赤と黒、味方は青と白に塗る。
- **舞台のテーマ**
  - ocean-day：明るい南の海。
  - harbor-dusk：夕焼けの港。クレーンと埠頭を置く。harbor のモデルが facility になる。
  - storm-ocean：暗い海と積乱雲。fogFar を短くし、ときどき雷光で照らす。
- **カメラ**
  - コックピット視点：機首の少し上に置き、計器の縁を簡単に描く。
  - 三人称視点：後方 40、上 10 から追う。
  - 見回しでカメラを最大 ±150°（横）、±60°（縦）回す。

- [ ] **Step 1: 失敗するテストを書く**（quality.test.ts）
  - 以下、`nowSec` は `frameMs / 1000` ずつ進める。
  - 25ms を 3 秒分（120 サンプル）送ると、`'medium'` がちょうど1回返る。
  - 続けて 25ms を 4 秒分送っても、それ以上は変化しない（変更から 5 秒は待つため）。
  - 続けて 10ms を 12 秒分送ると、`'high'` が1回返る。
  - auto が false なら常に null。
- [ ] **Step 2:** `npx vitest run tests/render/quality.test.ts` で FAIL すること。
- [ ] **Step 3:** quality と、描画の各ファイルを実装する。
  - `src/debug.ts` に `?debug=render&theme=<id>` を作り、World を動かさずに、モデルを並べた静止シーンを表示する。
  - `window.__aoe = { drawCalls: () => renderer.drawCalls }` を公開する。
- [ ] **Step 4:** テストが PASS すること。続けて `npm run build`、`npm run smoke` を実行し、次を確かめる。
  - Playwright で `?debug=render&theme=ocean-day`、`harbor-dusk`、`storm-ocean` を開くと、`__aoe.drawCalls()` が 0 より大きい。
  - スクリーンショット（deviceScaleFactor 1）を目で見て、トゥーン表現と輪郭線が出ている。
- [ ] **Step 5: コミット** `git commit -m "Add toon renderer, procedural models, stage themes and auto quality"`

### Task 12: 音（効果音と BGM の合成）

**Files:**
- Create: `src/audio/engine.ts`, `src/audio/sfx.ts`, `src/audio/bgm.ts`
- Test: `tests/audio/engine.test.ts`

**Interfaces:**
- Produces:
  ```ts
  type Sfx = 'gun' | 'missile' | 'lockTick' | 'lockDone' | 'explosion' | 'hit' | 'flare' | 'checkpoint' | 'ui' | 'uiConfirm';
  type Loop = 'engine' | 'warnLock' | 'warnMissile';
  type BgmMood = 'title' | 'sortie' | 'tension' | 'storm' | 'victory';
  class AudioEngine {
    constructor(createContext?: () => AudioContext)
    unlock(): Promise<void>      // 最初の操作のときに呼ぶ。Context を作って resume する
    readonly unlocked: boolean
    play(s: Sfx): void; startLoop(l: Loop): void; stopLoop(l: Loop): void; setEngine(speedRatio: number): void
    playBgm(m: BgmMood): void; stopBgm(): void; setVolumes(bgm: number, sfx: number): void
    suspend(): void; resume(): void   // タブが裏に回ったとき・戻ったとき
  }
  ```

ルール:
- unlock する前は、すべてのメソッドが何もしない（Context を作らない）。
- 効果音はオシレーターとノイズで合成する。
- BGM は、気分ごとのコード進行・ベース・ドラムを、16分音符単位のシーケンサーで鳴らし、ループさせる。
  - title・sortie：高揚感のある長調。
  - tension：短調。
  - storm：低音を強める。
  - victory：短いファンファーレ。
- ステージと BGM の対応は、1 が sortie、2 が tension、3 が storm。

- [ ] **Step 1: 失敗するテストを書く**
  - 偽の Context の作成関数を渡し、unlock する前に `play('gun')`・`playBgm('title')` を呼んでも、作成関数が呼ばれない。
  - unlock の後は1回だけ呼ばれ、`resume()` が呼ばれる。
  - `setVolumes(0, 0)` の後は、偽の Context の BGM 用と効果音用のゲインがどちらも 0 になる。
- [ ] **Step 2:** `npx vitest run tests/audio/engine.test.ts` で FAIL すること。
- [ ] **Step 3:** 実装する。
- [ ] **Step 4:** 同じコマンドで PASS すること。
- [ ] **Step 5: コミット** `git commit -m "Add synthesized SFX and BGM engine"`

### Task 13: 操作（タッチ・キーボード・マウス操縦）

**Files:**
- Create: `src/ui/input/stick.ts`, `src/ui/input/touchRouter.ts`, `src/ui/input/touchControls.ts`, `src/ui/input/keyboard.ts`, `src/ui/input/mouseFlight.ts`, `src/ui/input/inputManager.ts`
- Test: `tests/ui/stick.test.ts`, `tests/ui/touchRouter.test.ts`, `tests/ui/keyboard.test.ts`, `tests/ui/mouseFlight.test.ts`

**Interfaces:**
- Consumes: `FlightInput`, `FlightState`, `Settings`, `steerToward`（Task 9）
- Produces:
  ```ts
  function stickVector(origin: {x: number; y: number}, cur: {x: number; y: number}, radius: number): { x: number; y: number }
    // 単位円の中に収める。デッドゾーンは 0.12。y は上が +（画面の座標とは向きが逆）
  type Control = 'leftStick' | 'lookStick' | 'gun' | 'missile' | 'flare' | 'accel' | 'decel' | 'view' | 'pause';
  class TouchRouter {
    constructor(hitTest: (x: number, y: number) => Control | null, width: () => number)
    down(id: number, x: number, y: number): void; move(id: number, x: number, y: number): void
    up(id: number): void; cancel(id: number): void
    state(): { left: {x: number; y: number} | null; look: {x: number; y: number} | null; held: Set<Control>; pressed: Set<Control> /*読み出すと空になる*/ }
  }
  function keyboardInput(keys: ReadonlySet<string>): Pick<FlightInput, 'pitch' | 'turn' | 'throttle' | 'lookX' | 'gun'>
  class MouseFlight {
    onMove(dx: number, dy: number): void; reset(): void; setLocked(locked: boolean): void
    steer(state: FlightState): { pitch: number; turn: number }
  }
  class InputManager {
    constructor(root: HTMLElement, settings: Settings, mode: 'touch' | 'pc')
    read(state: FlightState): FlightInput   // 感度と上下反転をかける。missile・flare は押した瞬間だけ true
    onPause: () => void; onView: () => void; dispose(): void
  }
  ```

ルール:
- **TouchRouter**
  - 指が置かれた時点で `hitTest` を見て、担当を決める。ボタンでなければ、画面の左半分なら leftStick、右半分なら lookStick にする。
  - 担当は指を離すまで変えない（左で始まった指が右へ滑っても leftStick のまま）。
  - スティックの原点は、触れた位置にする（フローティング式）。半径は画面の高さの 0.12 倍。
- **キーボード**（キーは `KeyboardEvent.code` で扱う。例：`KeyW`, `ArrowUp`, `ShiftLeft`, `ControlLeft`, `Space`）
  - W または ↑：pitch +1。S または ↓：pitch −1。D または →：turn +1。A または ←：turn −1。
  - Shift：throttle +1。Ctrl：throttle −1。
  - Q：lookX −1。E：lookX +1。
  - Space または J：gun。
  - ミサイル（F・K・右クリック）、フレア（X）、視点（C）、ポーズ（Esc）は、InputManager がキーを押した瞬間のイベントとして扱う。
- **MouseFlight**
  - マウスの移動量で、仮想の照準方向（ヨーとピッチ）を動かす。ピッチは ±60° に制限する。
  - `steer` は、機体をその方向へ向ける入力を、`steerToward` で求めて返す。
  - ポインタの固定が外れたら（`setLocked(false)`）、照準をそのときの機首方向へ戻し、入力は 0 を返す。
- 上下反転は pitch の符号を反転し、感度は pitch と turn に掛けて ±1 に収める。

- [ ] **Step 1: 失敗するテストを書く**
  - `stickVector`：半径 100 で 50 右なら `{x: 0.5, y: 0}`、200 右でも x は 1 を超えない。5 だけ動かしたときは `{0, 0}`。上へ 100 なら y は +1。
  - 【Review Focus 2】TouchRouter
    - 左の指（id 1）、右の空いた場所の指（id 2）、gun ボタンの指（id 3）を同時に置くと、left と look が null でなく、held に gun が入る。
    - id 3 を離すと gun は外れるが、left と look は残る。
    - id 1 を右半分まで動かしても left のまま。
    - `cancel(2)` で look だけ null になる。
    - missile ボタンを置くと、最初の `state()` の pressed に1回だけ入る。
  - `keyboardInput(new Set(['KeyW', 'KeyD', 'ShiftLeft', 'Space']))` は `{pitch: 1, turn: 1, throttle: 1, gun: true, lookX: 0}`。
  - 【Review Focus 4】MouseFlight
    - 右へ動かすと turn > 0。
    - 上へ動かす（dy が負）と pitch > 0。
    - `setLocked(false)` の後の `steer` は `{0, 0}`。
    - 再び固定したときは、機首方向から始まる。
- [ ] **Step 2:** `npx vitest run tests/ui` で FAIL すること。
- [ ] **Step 3:** 実装する。touchControls は、ボタンを DOM で並べる。
  - 各要素に `data-control="<Control>"` を付ける（Task 17 の重なり検査で使う）。
  - ボタンは指で押しやすいよう 56px 以上にし、`touch-action: none` を付ける。
- [ ] **Step 4:** 同じコマンドで PASS すること。
- [ ] **Step 5: コミット** `git commit -m "Add touch, keyboard and mouse-flight input"`

### Task 14: HUD（レーダー・画面外の矢印・表示・無線字幕）

**Files:**
- Create: `src/ui/hud/radar.ts`, `src/ui/hud/offscreen.ts`, `src/ui/hud/hud.ts`, `src/ui/hud/radio.ts`
- Modify: `src/ui/styles.css`
- Test: `tests/ui/radar.test.ts`, `tests/ui/offscreen.test.ts`, `tests/ui/radio.test.ts`

**Interfaces:**
- Consumes: `HudState`, `GameRenderer.project`, `Line`, `CHARACTERS`
- Produces:
  ```ts
  type BlipKind = 'enemy' | 'boss' | 'ally' | 'protected' | 'missile';
  function radarBlips(player: { pos: Vector3; forward: Vector3 }, objs: { pos: Vector3; kind: BlipKind }[],
    range: number /*3000*/): { x: number; y: number; kind: BlipKind; clamped: boolean }[]
    // 自機中心で −1..1。機首方向が上（y が負）。range より外は縁に寄せて clamped にする
  function offscreenArrow(ndc: { x: number; y: number; z: number }, margin: number):
    { onScreen: boolean; x: number; y: number; angle: number }   // z > 1 はカメラの後ろなので、向きを反転する
  class Hud { constructor(root: HTMLElement); update(s: HudState, arrows: ReturnType<typeof offscreenArrow>[], blips: ReturnType<typeof radarBlips>, noseNdc: {x: number; y: number} | null): void; toast(text: string): void; dispose(): void }
  class RadioPanel { constructor(root: HTMLElement); push(lines: Line[]): void; update(dt: number): void; readonly current: Line | null }
    // 1行の表示時間は max(2.5, 文字数 × 0.09) 秒。順番に出す
  ```

ルール（設計書 6.9）:
- 表示するもの：
  - HP のバー、MSL の数、FLR の数（回復の進み具合も）、速度、高度、目標（「敵 残り N」「施設 HP」「輸送機 HP・残り距離」）
  - ロックオンの照準（ロック中は円、完了したら赤の菱形）
  - 機首マーカー（見回し中だけ、黄色）
  - ミサイル警報（画面の縁を赤くし、方向の矢印と「MISSILE」の文字を出す）
  - チェックポイントの通知、区域外の警告（「戦闘区域外 — N秒後に自動で戻ります」）
- レーダーの形：敵は三角、ボスは大きい三角、味方は丸、守る対象は四角、ミサイルは点。
- 各要素には `data-hud="<名前>"` を付ける。
- 配置は設計書 6.9 の略図のとおり。`env(safe-area-inset-*)` を足して、ノッチを避ける。
- 無線字幕は左上に、顔アイコン（`face-<id>.webp`）、名前、セリフを出す。

- [ ] **Step 1: 失敗するテストを書く**
  - `radarBlips`：真正面 1500 は `(0, −0.5)`。右 1500 は `(0.5, 0)`。前方 6000 は `(0, −1)` で clamped。
  - `offscreenArrow`
    - `{x: 0.2, y: 0.1, z: 0.5}` は onScreen。
    - `{x: 3, y: 0, z: 0.5}` は onScreen でなく、`x = 1 − margin`、angle 0。
    - `{x: 0.2, y: 0, z: 1.5}`（後ろ）は onScreen でなく、矢印は左の縁を指す。
  - `RadioPanel`：2行を push すると、1行目が出る。表示時間が過ぎると2行目、全部終わると current は null。
- [ ] **Step 2:** `npx vitest run tests/ui/radar.test.ts tests/ui/offscreen.test.ts tests/ui/radio.test.ts` で FAIL すること。
- [ ] **Step 3:** 実装する。
- [ ] **Step 4:** 同じコマンドで PASS すること。
- [ ] **Step 5: コミット** `git commit -m "Add HUD with radar, off-screen arrows and radio subtitles"`

### Task 15: 戦闘セッション（ループ・ポーズ・撃墜・失敗・勝利）

**Files:**
- Create: `src/battle/session.ts`, `src/ui/screens/overlays.ts`
- Modify: `src/debug.ts`（`?debug=battle&stage=1&difficulty=normal&aircraft=EF-01`）, `scripts/smoke.mjs`

**Interfaces:**
- Consumes: `World`, `GameRenderer`, `QualityController`, `FixedStepper`, `InputManager`, `Hud`, `RadioPanel`, `RadioScheduler`, `AudioEngine`, `resolveAssists`, `SCRIPTS`
- Produces:
  ```ts
  type BattleOutcome =
    | { kind: 'won'; score: number; time: number; retries: number; hpRatio: number; protectedHpRatio: number | null }
    | { kind: 'restart' } | { kind: 'withdraw' };
  interface BattleContext { root: HTMLElement; audio: AudioEngine; settings: Settings; onSettings: () => Promise<Settings> }
  function runBattle(ctx: BattleContext, stage: StageDef, difficulty: Difficulty, aircraft: AircraftDef): Promise<BattleOutcome>
  type OverlayChoice = 'resume' | 'settings' | 'checkpoint' | 'restart' | 'withdraw';
  function showOverlay(root: HTMLElement, kind: 'pause' | 'downed' | 'failed'): Promise<OverlayChoice>
    // pause は resume・settings・checkpoint・withdraw、downed と failed は checkpoint・restart・withdraw を出す
  ```

ルール（設計書 6.1・6.14）:
- **ループ**：`requestAnimationFrame` の各フレームで、`FixedStepper` の刻み数だけ `world.step` を呼び、`alpha` を使って描画する。各フレームのイベントは次へ渡す。
  - renderer：エフェクトを出す。
  - audio：効果音を鳴らし、警報のループを切り替える。
  - RadioScheduler：`waveStart`、hp の割合、経過時間を伝え、返ってきた行を RadioPanel に流す。
- **ポーズ画面**：「再開／設定／チェックポイントからやり直す／ステージ選択へ」。
- **撃墜されたとき**：「撃墜された」と出し、「チェックポイントから再開／最初から／撤退」を選ばせる。チェックポイントからなら `restoreCheckpoint`、最初からなら `restart`、撤退なら `withdraw`。
- **任務失敗のとき**：「任務失敗」と出し、選択肢は撃墜と同じにする。
- **勝利のとき**：「MISSION COMPLETE」を 2.5 秒表示してから `won` を返す。`hpRatio` は自機の残り HP の割合。
- 【Review Focus 1】`document.visibilitychange` で裏に回ったら、自動でポーズし、`audio.suspend()` を呼ぶ。
- 【Review Focus 3】タッチ端末で縦向きになったら、自動でポーズし、横向きにする案内を出す。`resize` のたびに `renderer.resize` を呼ぶ。
- 【Review Focus 4】`pointerlockchange` で固定が外れたら、自動でポーズする。再開するときに、もう一度固定を求める。
- `checkpoint` イベントで `Hud.toast('チェックポイント')` を出し、効果音 `checkpoint` を鳴らす。
- 視点ボタンと C キーで視点を切り替える。初期の視点は `settings.defaultView`。
- 画質は、`settings.quality` が auto なら `QualityController` に任せ、そうでなければ固定する。

- [ ] **Step 1: スモークテストに検査を足す**
  - `?debug=battle&stage=1` を開いて 3 秒待つ。
  - `[data-hud=hp]` が表示され、`__aoe.drawCalls()` が 0 より大きく、コンソールエラーが無い。
  - `__aoe.world.time` が 2 以上に進んでいる（`window.__aoe.world` を debug のときだけ公開する）。
- [ ] **Step 2:** `npm run build && npm run smoke` で、足した検査が FAIL すること。
- [ ] **Step 3:** `runBattle` とオーバーレイを実装する。
- [ ] **Step 4:** `npm run build && npm run smoke` で PASS すること。続けて手で確かめる。
  - `npm run dev` を起動し、Playwright を Pixel 7 の横画面でエミュレートして、ステージ1を 60 秒ほど自動で操作する（gun を押しっぱなしで、軽く旋回させる）。
  - そのスクリーンショットを見て、HUD・レーダー・無線字幕・爆発が出ていることを確かめる。
  - `page.evaluate` で visibilitychange を発生させ、ポーズ画面が出ることを確かめる。
- [ ] **Step 5: コミット** `git commit -m "Add battle session loop with pause, downed, failure and victory flow"`

### Task 16: 画面と画面遷移（タイトル〜結果）

**Files:**
- Create: `src/app.ts`, `src/ui/screens/title.ts`, `menu.ts`, `stageSelect.ts`, `aircraftSelect.ts`, `dialogue.ts`, `result.ts`, `settings.ts`, `howto.ts`
- Modify: `src/main.ts`, `src/ui/styles.css`, `scripts/smoke.mjs`

**Interfaces:**
- Consumes: すべての core モジュール、`runBattle`、`AudioEngine`、`STAGES`、`AIRCRAFT`、`CHARACTERS`、`SCRIPTS`
- Produces:
  ```ts
  type Route = { name: 'title' } | { name: 'menu' } | { name: 'stageSelect' }
    | { name: 'aircraftSelect'; stageNo: number; difficulty: Difficulty }
    | { name: 'sortie'; stageNo: number; difficulty: Difficulty; aircraft: AircraftId }   // 出撃前の会話→戦闘→帰還後の会話→結果
    | { name: 'settings'; back: Route } | { name: 'howto' };
  class App { constructor(root: HTMLElement, store: KeyValueStore); go(r: Route): Promise<void>; save: SaveData }
  function showDialogue(root: HTMLElement, lines: Line[], opts: { seen: boolean; autoSpeed: Settings['autoSpeed'] }): Promise<'done' | 'skipped'>
  ```

画面の仕様（設計書 6.1・6.15・6.17）:
- **タイトル**
  - 最初のタップかクリックで、次のことを行い、メニューへ進む。
    - `audio.unlock()` を呼ぶ。
    - タッチ端末では `requestFullscreen` を試す。失敗しても無視する。
  - 画面には「タップしてスタート」と表示する。
- **縦向きの案内**（v1.0）：タッチ端末で縦向きのときは、どの画面でも「横向きにしてください」を重ねて表示する（CSS の `orientation: portrait` と `pointer: coarse`）。
- **メニュー**：「ストーリー」「遊び方」「設定」。
- **ステージ選択**
  - `STAGES` を並べ、解放済みかどうか（`isStageAvailable`）を見せる。
  - ステージごとに、各難易度の最高評価を表示する。
  - 難易度は3つのボタンで選ぶ。最初はノーマルを選んだ状態にし、「初めての方はイージーがおすすめ」と添える。
- **機体選択**
  - 5機を並べる。未解放の機体は灰色にし、「ステージNクリアで解放」と出す。
  - 選んだ機体の性能を、HP・ミサイル・機関砲・速度・旋回のバーで比べられるようにする。
- **会話**
  - 下に名前とセリフ、上に立ち絵（`portrait-<id>.webp`）を出す。文字は1字ずつ出し、タップで送る。
  - 「オート」：送りの速さは、slow が1字 80ms＋1.5 秒、normal が 50ms＋1.0 秒、fast が 25ms＋0.6 秒。
  - 「ログ」：それまでのセリフを読み返す。
  - 「スキップ」：まだ読んでいない会話（`seenDialogue` に `"<stageNo>:pre"` などが無い）のときだけ、確認を出す。
  - 会話を最後まで読んだか、スキップしたら、`seenDialogue` に記録する。
- **sortie の流れ**：出撃前の会話 → `runBattle` → 結果によって分ける。
  - `won`：帰還後の会話 → 結果画面。
  - `restart`：もう一度 `runBattle`。
  - `withdraw`：ステージ選択へ戻る。
- **結果画面**
  - `computeRank` の評価を大きく出し、内訳（スコア・HP・タイム・再開の減点）、スコア、タイムと基準タイムを表示する。
  - 新しく解放した機体を「EF-02 ツバメが使えるようになった」のように知らせる。
  - 選択肢は「次のステージへ」（次のステージがあれば）、「もう一度」、「ステージ選択」。
  - `applyStageResult` → `writeSave` の順に保存する。
- **設定**：設計書 6.17 の全項目。変えたらすぐ保存し、音量はすぐ反映する。
- **遊び方**：ツインスティック、ロックオン、フレアと警報、視点の切り替え、評価のしくみ（6.10 の式を言葉で）、PC のキー一覧。

- [ ] **Step 1: スモークテストに、画面を順に進める検査を足す**
  1. タイトルをタップ → ストーリー → ステージ1 → 機体選択で EF-01 → 出撃。
  2. 会話でスキップを押し、確認に答える。
  3. 戦闘の `[data-hud=hp]` が表示される。
  4. ステージ2が未解放と表示されている。
- [ ] **Step 2:** `npm run build && npm run smoke` で FAIL すること。
- [ ] **Step 3:** 画面と App を実装する。
- [ ] **Step 4:** `npm run build && npm run smoke` で PASS すること。
  - debug の命令で world を勝利させる（`__aoe.forceWin()` を debug のときだけ公開する）。
  - 結果画面に評価が出て、ステージ2が選べるようになったことを確かめる。
- [ ] **Step 5: コミット** `git commit -m "Add screens and app flow from title to results"`

### Task 17: 仕上げ（重なり検査・調整・受け入れ確認・公開）

**Files:**
- Modify: `scripts/smoke.mjs`, `src/data/stages/*.json`, `src/data/tuning.json`（調整で変えた値）, `src/ui/styles.css`, `README.md`

- [ ] **Step 1: 重なり検査を足す（Review Focus 3）。** `?debug=battle&stage=2` を3つの画面サイズで開く。
  - 667×375（hasTouch、isMobile）
  - 844×390（hasTouch、isMobile。ノッチを想定し、safe-area を CSS 変数で 47px にする）
  - 1280×720（PC）

  `[data-hud]` と `[data-control]` のうち表示中のもの全部について、次を確かめる。
  - どの2つの矩形も重ならない（2px の余裕を持たせる）。
  - すべて画面の中に収まる。

  タッチ端末で縦向き（375×667）にしたときは、ポーズして案内が出ることを確かめる。
- [ ] **Step 2:** `npm run build && npm run smoke` を実行する。重なりがあれば `styles.css` を直し、PASS するまで繰り返す。
- [ ] **Step 3: 調整のために自動で遊ばせる。** 自機を無敵にする debug のパラメータ `&god=1` で、ステージ1〜3を最後まで動かす。gun を押しっぱなしにし、最寄りの敵へ `steerToward` で向かう自動操縦にする。各難易度について、次を記録する。
  - 戦闘の長さ
  - 防衛と護衛の対象の残り HP
  - ミサイルが足りたか

  そのうえで、次を満たすように `stages/*.json` と `tuning.json` を調整する。
  - 3〜5分に収まる（設計書 6.12）。
  - イージーの自動操縦でもクリアできる（アンチゴール：初心者が1面をクリアできない）。
- [ ] **Step 4: 受け入れ基準を確かめる（設計書 第9章の第1段階）。** 次をすべて実行し、結果を README の「第1段階の確認結果」に書く。
  - `npm run typecheck && npm test && npm run build && npm run smoke` がすべて成功すること。
  - 難易度ごとの敵の強さの違いは、`effectiveEnemy` のテストで確認済みであること。
  - ブラウザを閉じて開き直しても進捗が残っていること（スモークで、ページを読み直した後にステージ2が解放されたままか確かめる）。
- [ ] **Step 5: README を書く。** 遊び方の URL、開発の手順（`npm ci` / `npm run dev` / `npm test` / `npm run smoke`）、PC のキー、ディレクトリの構成、台本ファイルの書き方を載せる。
- [ ] **Step 6: コミットしてプッシュする。** `git commit -m "Tune stages 1-3, add overlap checks and README"` のあと `git push`。PR の CI が通ることを確かめる。
- [ ] **Step 7: 依頼者に、実機で遊んで確かめてもらう。**
  - GitHub Pages を有効にしてもらう（Settings → Pages → Source を「GitHub Actions」）。
  - 公開は、PR を main にマージした後の CI で行われる。マージするかどうかは依頼者が決める。
  - 公開された `https://enbi0001713000.github.io/ace-of-earth/` をスマートフォンと PC で開き、操作感を確かめてもらう。
