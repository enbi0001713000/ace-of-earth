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
  if (errors.length) throw new Error(`errors in the flow:\n${errors.join('\n')}`);
  console.log(`     flow: stage 1 cleared with rank ${rank}`);
  await page.close();
}

export const CHECKS = [['title', checkTitle], ['render', checkRender], ['audio', checkAudio], ['battle', checkBattle], ['flow', checkFlow]];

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
