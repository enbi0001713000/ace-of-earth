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

export const CHECKS = [['title', checkTitle], ['render', checkRender], ['audio', checkAudio]];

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
