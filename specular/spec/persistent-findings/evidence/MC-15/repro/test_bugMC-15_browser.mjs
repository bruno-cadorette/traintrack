// MC-15 in a real browser: the shipped web build (npx expo export --platform web),
// Chrome, mouse input only, and a controlled clock. Nothing is injected in the
// storage: the three earlier days are really played, each on its own date.
//
// Usage: node test_bugMC-15_browser.mjs <web export dir> [screenshot dir]
import http from 'node:http';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, extname, normalize } from 'node:path';

const require = createRequire('/opt/node22/lib/node_modules/');
const { chromium } = require('playwright');

const [webDir, shotDir] = process.argv.slice(2);
if (shotDir) mkdirSync(shotDir, { recursive: true });

// Each day's own route ([row, column], entry first), from generatePuzzleWithRoute
// with that date as seed. A wrong route would not solve the board and fail the run.
const ROUTES = {"2026-12-21":[[4,5],[4,4],[3,4],[3,5],[2,5],[2,4],[1,4],[1,5],[0,5],[0,4],[0,3],[0,2],[1,2],[1,1],[0,1],[0,0],[1,0],[2,0],[2,1],[2,2],[3,2],[4,2],[5,2]],"2026-12-22":[[3,0],[2,0],[2,1],[1,1],[0,1],[0,2],[0,3]],"2026-12-23":[[4,4],[3,4],[3,3],[3,2],[4,2],[4,1],[4,0],[3,0],[2,0],[1,0],[0,0]],"2026-12-24":[[3,5],[2,5],[1,5],[1,4],[2,4],[2,3],[3,3],[3,4],[4,4],[4,5],[5,5],[5,4],[5,3],[5,2],[4,2],[3,2],[3,1],[4,1],[5,1],[5,0],[4,0],[3,0],[2,0],[2,1],[1,1],[0,1]]};
const PLAYED = ['2026-12-21', '2026-12-22', '2026-12-23'];
const MISSED = '2026-12-24';
const KEY = '@traintrack/progress-v2';

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon', '.wav': 'audio/wav', '.mp3': 'audio/mpeg' };
const server = http.createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
  const file = join(webDir, path === '/' ? 'index.html' : path);
  if (!file.startsWith(webDir) || !existsSync(file)) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}/`;

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
let failed = 0;
const started = Date.now();
const progress = (text) => console.error(`[${((Date.now() - started) / 1000).toFixed(1)} s] ${text}`);

async function player(at, storageState) {
  const context = await browser.newContext({ viewport: { width: 420, height: 900 }, timezoneId: 'America/Toronto', locale: 'fr-CA', colorScheme: 'light', reducedMotion: 'reduce', ...(storageState ? { storageState } : {}) });
  await context.route('**/*', (route) => route.request().url().startsWith(base) ? route.continue() : route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  await page.clock.install({ time: new Date(at) });
  const button = (name) => page.getByRole('button', { name }).last();
  const wait = (ms) => page.clock.runFor(ms);
  const p = {
    page, context, button, wait,
    async launch(when) { await page.clock.setSystemTime(new Date(when)); await page.goto(base); await button('Puzzle du jour').or(button('Retour à l’écran précédent')).waitFor(); await wait(600); },
    async press(name) { await button(name).click(); await wait(600); },
    async stroke(date) {
      const center = async (id) => { const b = await page.getByTestId(id).last().boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
      const points = [];
      for (const [row, column] of ROUTES[date]) points.push([(await center(`column-clue-${column}`))[0], (await center(`row-clue-${row}`))[1]]);
      await page.mouse.move(...points[0]); await page.mouse.down();
      for (const point of points.slice(1)) await page.mouse.move(...point, { steps: 3 });
      await page.mouse.up(); await wait(600);
    },
    save: () => page.evaluate((key) => { const d = JSON.parse(localStorage.getItem(key)); return { completedDaily: Object.keys(d.completedDaily).sort(), archiveBestTimes: Object.keys(d.archiveBestTimes).sort() }; }, KEY),
    async stats() { await p.press('Statistiques'); return page.getByLabel(/^Série actuelle : /).last().getAttribute('aria-label'); },
    async shot(name) { if (shotDir) await page.screenshot({ path: join(shotDir, name) }); },
    clock: () => page.evaluate(() => new Date().toString().slice(0, 21)),
  };
  return p;
}

/** Plays the three earlier dailies on their own dates; the save it leaves is what every scenario starts from. */
async function playEarlierDays() {
  const p = await player(`${PLAYED[0]}T12:00:00-05:00`);
  for (const date of PLAYED) {
    await p.launch(`${date}T12:00:00-05:00`);
    if (date === PLAYED[0]) await p.press('Retour à l’écran précédent'); // tutorial of the first launch
    await p.press('Puzzle du jour');
    await p.stroke(date);
    progress(`played ${date}`);
  }
  const save = await p.save();
  if (save.completedDaily.join() !== PLAYED.join()) throw new Error(`setup: ${JSON.stringify(save)}`);
  const state = await p.context.storageState();
  await p.context.close();
  return state;
}

const TODAY_LABEL = `${MISSED} : Aujourd’hui`;
const LATE = `${MISSED}T23:59:50-05:00`;

/** Opens the archive ten seconds before midnight and leaves it alone until 00:00:10. */
async function archiveOverMidnight(state) {
  const p = await player(LATE, state);
  await p.launch(`${MISSED}T23:59:45-05:00`);
  await p.press('Archives');
  await p.wait(25_000);
  return p;
}

const SCENARIOS = {
  async '1. BUG: archive left open over midnight'(state, log, check) {
    const p = await archiveOverMidnight(state);
    log(`clock ${await p.clock()} | save ${JSON.stringify(await p.save())}`);
    check(await p.button(TODAY_LABEL).isVisible(), 'the 24th is still marked as today on the 25th');
    await p.shot('1-archive-after-midnight.png');
    await p.press(TODAY_LABEL);
    await p.stroke(MISSED);
    log(`save after the solve ${JSON.stringify(await p.save())}`);
    await p.launch('2026-12-25T09:00:00-05:00');
    const stats = await p.stats();
    await p.shot('2-statistics-after-reload.png');
    log(`statistics after a reload at 09:00 on the 25th: "${stats}"`);
    check((await p.save()).completedDaily.includes(MISSED), 'the past day is stored as solved on its day');
    check(stats === 'Série actuelle : 4 jours', 'the streak shown is 4');
  },
  async '2. BUG: device asleep overnight on the archive'(state, log, check) {
    const p = await player(`${MISSED}T21:00:00-05:00`, state);
    await p.launch(`${MISSED}T21:00:00-05:00`);
    await p.press('Archives');
    // A wake from sleep: the clock jumps and each due timer fires at most once.
    await p.page.clock.fastForward(11 * 3600 * 1000);
    await p.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await p.wait(1000);
    log(`clock ${await p.clock()}`);
    check(await p.button(TODAY_LABEL).isVisible(), 'the 24th is still marked as today after waking up');
    await p.press(TODAY_LABEL);
    await p.stroke(MISSED);
    log(`save after the solve ${JSON.stringify(await p.save())}`);
    check((await p.save()).completedDaily.includes(MISSED), 'the past day is stored as solved on its day');
  },
  async '3. CONTROL: same night, archive closed and opened again after midnight'(state, log, check) {
    const p = await archiveOverMidnight(state);
    await p.press('Retour au menu');
    await p.press('Archives');
    await p.press(`${MISSED} : à jouer`);
    await p.stroke(MISSED);
    log(`save after the solve ${JSON.stringify(await p.save())}`);
    await p.launch('2026-12-25T09:00:00-05:00');
    const stats = await p.stats();
    log(`statistics after a reload at 09:00 on the 25th: "${stats}"`);
    check((await p.save()).archiveBestTimes.includes(MISSED), 'the past day is stored as an archive solve');
    check(stats === 'Série actuelle : 0 jours', 'the streak shown is 0');
  },
  async '4. LIMIT: a redraw after midnight hides the bug (automatic dark mode)'(state, log, check) {
    const p = await archiveOverMidnight(state);
    const labels = () => p.page.getByRole('button', { name: /^2026-12-2[45]/ }).evaluateAll((cells) => cells.map((cell) => cell.getAttribute('aria-label')));
    const before = await labels();
    await p.page.emulateMedia({ colorScheme: 'dark' });
    await p.button('2026-12-25 : Aujourd’hui').waitFor(); // the theme event is delivered in real time
    const after = await labels();
    log(`${JSON.stringify(before)} -> ${JSON.stringify(after)}`);
    check(before.join() === TODAY_LABEL, 'stale until the redraw');
    check(after.join() === `${MISSED} : à jouer,2026-12-25 : Aujourd’hui`, 'right after the redraw');
  },
};

try {
  const state = await playEarlierDays();
  const reports = await Promise.all(Object.entries(SCENARIOS).map(async ([title, run]) => {
    const lines = [title];
    const check = (ok, text) => { lines.push(`  ${ok ? 'ok  ' : 'FAIL'} ${text}`); if (!ok) failed += 1; };
    try {
      await run(state, (text) => lines.push(`  ${text}`), check);
    } catch (error) {
      check(false, `stopped: ${String(error.message).split('\n').slice(0, 4).join(' / ')}`);
    }
    progress(`done: ${title}`);
    return lines.join('\n');
  }));
  console.log(reports.join('\n'));
} finally {
  await browser.close();
  server.close();
}
console.log(failed ? `${failed} check(s) failed` : 'all checks passed: MC-15 reproduced in the browser');
process.exit(failed ? 1 : 0);
