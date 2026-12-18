// Smoke test: serve the production build and drive it with the pre-installed Playwright.
// Usage: npm run build && npm run smoke
import { createRequire } from 'node:module';
import { preview } from 'vite';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const PORT = 4173;
const BASE = `http://localhost:${PORT}/ace-of-earth/`;

/** Collect console errors and page errors for a page. */
function watchErrors(page) {
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  return errors;
}

async function checkTitle(browser) {
  const page = await browser.newPage();
  const errors = watchErrors(page);
  await page.goto(BASE);
  const text = (await page.locator('[data-testid=title]').textContent())?.trim();
  if (text !== 'ACE OF EARTH') throw new Error(`title text was ${JSON.stringify(text)}`);
  if (errors.length) throw new Error(`errors on title:\n${errors.join('\n')}`);
  await page.close();
}

const SHOTS = process.env.SMOKE_SHOTS; // optional directory for screenshots

async function checkRender(browser) {
  for (const theme of ['ocean-day', 'harbor-dusk', 'storm-ocean']) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    const errors = watchErrors(page);
    await page.goto(`${BASE}?debug=render&theme=${theme}`);
    await page.waitForFunction(() => window.__aoe && window.__aoe.drawCalls() > 0, null, { timeout: 20000 });
    const calls = await page.evaluate(() => window.__aoe.drawCalls());
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/render-${theme}.png` });
    if (errors.length) throw new Error(`errors on ${theme}:\n${errors.join('\n')}`);
    console.log(`     ${theme}: ${calls} draw calls`);
    await page.close();
  }
}

async function checkAudio(browser) {
  const page = await browser.newPage();
  const errors = watchErrors(page);
  await page.goto(`${BASE}?debug=audio`);
  await page.click('[data-testid=audio-run]');
  await page.waitForFunction(() => document.querySelector('[data-testid=audio-state]')?.textContent === 'done', null, { timeout: 10000 });
  await page.waitForTimeout(500);
  if (errors.length) throw new Error(`errors in audio:\n${errors.join('\n')}`);
  await page.close();
}

async function checkBattle(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const errors = watchErrors(page);
  await page.goto(`${BASE}?debug=battle&stage=1&difficulty=normal&aircraft=EF-01`);
  await page.waitForTimeout(3000);
  if (!(await page.locator('[data-hud=hp]').isVisible())) throw new Error('HUD hp bar is not visible');
  const calls = await page.evaluate(() => (window.__aoe ? window.__aoe.drawCalls() : 0));
  if (!(calls > 0)) throw new Error(`draw calls were ${calls}`);
  const time = await page.evaluate(() => (window.__aoe && window.__aoe.world ? window.__aoe.world.time : -1));
  if (!(time >= 2)) throw new Error(`world time was ${time} after 3 s`);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/battle.png` });
  // Downed -> "checkpoint" brings the player back with full HP and the clock running.
  await page.evaluate(() => { window.__aoe.world.player.hp = 0; });
  await page.locator('[data-overlay=downed]').waitFor({ timeout: 5000 });
  await page.click('[data-choice=checkpoint]');
  await page.waitForTimeout(800);
  const back = await page.evaluate(() => ({ hp: window.__aoe.world.player.hp, max: window.__aoe.world.player.maxHp, t: window.__aoe.world.time, retries: window.__aoe.world.retries }));
  if (back.hp !== back.max || back.retries !== 1 || !(back.t > time)) throw new Error(`checkpoint restore went wrong: ${JSON.stringify(back)}`);
  if (errors.length) throw new Error(`errors in battle:\n${errors.join('\n')}`);
  console.log(`     battle: ${calls} draw calls, t=${time.toFixed(1)}s`);
  await page.close();
}

async function checkFlow(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const errors = watchErrors(page);
  await page.goto(`${BASE}?debug=app`);
  await page.click('[data-testid=title]');
  await page.click('[data-menu=story]');
  // Stage 2 is still locked before stage 1 is cleared.
  const stage2 = page.locator('[data-stage="2"]');
  if (!(await stage2.isDisabled())) throw new Error('stage 2 should be locked at first');
  if (!(await stage2.textContent()).includes('ステージ1をクリアすると解放')) throw new Error('stage 2 does not say how to unlock it');
  await page.click('[data-stage="1"]');
  await page.click('[data-aircraft="EF-01"]');
  await page.click('[data-action=sortie]');
  await page.click('[data-dialogue-action=skip]');
  await page.click('[data-confirm=yes]');
  await page.locator('[data-hud=hp]').waitFor({ state: 'visible', timeout: 10000 });
  // Win at once, skip the debrief and read the result.
  await page.waitForFunction(() => window.__aoe && typeof window.__aoe.forceWin === 'function');
  await page.evaluate(() => window.__aoe.forceWin());
  await page.locator('[data-dialogue-action=skip]').click({ timeout: 10000 });
  await page.click('[data-confirm=yes]');
  const rank = (await page.locator('[data-rank]').textContent({ timeout: 10000 }))?.trim();
  if (!/^[SABCD]$/.test(rank ?? '')) throw new Error(`result rank was ${JSON.stringify(rank)}`);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/result.png` });
  await page.click('[data-result=stages]');
  if (await page.locator('[data-stage="2"]').isDisabled()) throw new Error('stage 2 should open after clearing stage 1');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('ace-of-earth/save')));
  if (!saved.records['1']) throw new Error('the stage 1 record was not saved');
  // Progress survives closing and reopening the page (design doc chapter 9, phase 1).
  await page.reload();
  await page.click('[data-testid=title]');
  await page.click('[data-menu=story]');
  if (await page.locator('[data-stage="2"]').isDisabled()) throw new Error('stage 2 should stay open after a reload');
  if (errors.length) throw new Error(`errors in the flow:\n${errors.join('\n')}`);
  console.log(`     flow: stage 1 cleared with rank ${rank}; stage 2 still open after a reload`);
  await page.close();
}

/** HUD parts and touch buttons in view: none overlap (2 px gap) and all stay on screen (Review Focus 3). */
const DYNAMIC = new Set(['root', 'vignette', 'arrows', 'toast', 'lock', 'nose', 'missile-arrow', 'warning', 'boundary']);
async function checkOverlap(browser) {
  const sizes = [
    { name: '667x375', viewport: { width: 667, height: 375 }, touch: true },
    { name: '844x390 notch', viewport: { width: 844, height: 390 }, touch: true, safe: true },
    { name: '1280x720', viewport: { width: 1280, height: 720 }, touch: false },
  ];
  for (const size of sizes) {
    const ctx = await browser.newContext({ viewport: size.viewport, hasTouch: size.touch, isMobile: size.touch, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const errors = watchErrors(page);
    await page.goto(`${BASE}?debug=battle&stage=2`);
    await page.locator('[data-hud=hp]').waitFor({ state: 'visible', timeout: 20000 });
    if (size.safe) await page.addStyleTag({ content: ':root { --safe-left: 47px !important; --safe-right: 47px !important; --safe-bottom: 21px !important; }' });
    // The longest kind of radio line, so the subtitle panel is part of the check.
    await page.evaluate(() => window.__aoe.radio.push([{ speaker: 'tachibana', text: '全機に告ぐ。港湾施設が落ちれば、この海域の補給線は断たれる。何としても守り抜け。爆撃機を最優先で叩け！' }]));
    await page.waitForTimeout(500);
    const boxes = await page.evaluate((dynamic) => {
      const out = [];
      for (const el of document.querySelectorAll('[data-hud], [data-control]')) {
        const name = el.getAttribute('data-hud') ?? `control:${el.getAttribute('data-control')}`;
        if (dynamic.includes(name)) continue;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
        const r = el.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) continue;
        out.push({ name, el, l: r.left, t: r.top, r: r.right, b: r.bottom });
      }
      const problems = [];
      for (const a of out) {
        if (a.l < 0 || a.t < 0 || a.r > innerWidth || a.b > innerHeight) problems.push(`${a.name} is off screen (${Math.round(a.l)},${Math.round(a.t)})-(${Math.round(a.r)},${Math.round(a.b)})`);
      }
      for (let i = 0; i < out.length; i++) {
        for (let j = i + 1; j < out.length; j++) {
          const a = out[i], b = out[j];
          if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
          if (a.l < b.r + 2 && b.l < a.r + 2 && a.t < b.b + 2 && b.t < a.b + 2) problems.push(`${a.name} overlaps ${b.name}`);
        }
      }
      return { problems, names: out.map((o) => o.name) };
    }, [...DYNAMIC]);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/overlap-${size.viewport.width}.png` });
    if (errors.length) throw new Error(`errors at ${size.name}:\n${errors.join('\n')}`);
    if (boxes.problems.length) throw new Error(`${size.name}: ${boxes.problems.join('; ')}`);
    console.log(`     ${size.name}: ${boxes.names.length} parts, no overlap`);
    await ctx.close();
  }
  // Upright phone: the battle pauses and asks to rotate.
  const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.goto(`${BASE}?debug=battle&stage=2`);
  await page.locator('[data-overlay=pause]').waitFor({ timeout: 20000 });
  if (!(await page.locator('.portrait-notice').isVisible())) throw new Error('portrait notice is not shown on an upright phone');
  console.log('     375x667 portrait: paused with the rotate notice');
  await ctx.close();
}

export const CHECKS = [['title', checkTitle], ['render', checkRender], ['audio', checkAudio], ['battle', checkBattle], ['flow', checkFlow], ['overlap', checkOverlap]];

async function main() {
  const server = await preview({ preview: { port: PORT, strictPort: true }, logLevel: 'warn' });
  const browser = await chromium.launch();
  let failed = 0;
  try {
    for (const [name, fn] of CHECKS) {
      try {
        await fn(browser);
        console.log(`ok   ${name}`);
      } catch (e) {
        failed++;
        console.log(`FAIL ${name}: ${e.message}`);
      }
    }
  } finally {
    await browser.close();
    await new Promise((r) => server.httpServer.close(r));
  }
  console.log(failed ? `${failed} check(s) failed` : 'all smoke checks passed');
  process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
