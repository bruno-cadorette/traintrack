// CR-D-3, Level 0 (black box): real web build of TrainTrack in real Chromium.
//
// Only what a player can do is used: taps, one drag on the board, page reload, waiting.
// Nothing is mocked in the app, no clock is faked, storage is only READ by this test.
//
//   stale-reset  : solve today's daily, open Settings > Reset while the train runs, let the
//                  daily summary replace the game, then confirm Reset. Later press "Rejouer".
//   control      : the same steps, but the leftover confirmation is answered with "Annuler".
//   no-dialog    : (second control) no dialog at all: solve, summary, wait, "Rejouer".
//
// Usage: node test_bugCR-D-3_stale_reset.mjs <worktree> <web export dir>
// Exit code 1 = bug observed, 0 = not observed, 2 = the test itself failed.
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, resolve } from 'node:path';

const [worktree, webDir] = process.argv.slice(2).map((p) => resolve(p));
const { chromium } = createRequire('/opt/node-tools/node_modules/')('playwright');
const WAIT_ON_SUMMARY_MS = 20000;
const STORAGE_KEY = '@traintrack/progress-v2';

// ---- today's route, from the app's own generator (what a player finds by thinking) ----
const wreq = createRequire(join(worktree, 'package.json'));
const ts = wreq('typescript');
wreq.extensions['.ts'] = (module, filename) =>
  module._compile(
    ts.transpileModule(readFileSync(filename, 'utf8'), {
      compilerOptions: { module: 'commonjs', target: 'es2022', esModuleInterop: true },
    }).outputText,
    filename,
  );
const { findPuzzleSolutions } = wreq('./src/content/solutionValidator.ts');
const { getDailyPuzzle } = wreq('./src/content/daily.ts');
const { getLocalDateKey } = wreq('./src/game/daily.ts');
const today = getLocalDateKey(new Date());
const puzzle = getDailyPuzzle(today);
const route = findPuzzleSolutions(puzzle, undefined, 1)[0].map((step) => step.position);

// ---- static server for the exported app ----
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.ico': 'image/x-icon', '.wav': 'audio/wav', '.mp3': 'audio/mpeg' };
const server = createServer((req, res) => {
  const path = join(webDir, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  const file = existsSync(path) && statSync(path).isFile() ? path : join(webDir, 'index.html');
  res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
  res.end(readFileSync(file));
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const origin = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch();
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

async function play(name, answer) {
  const lines = [];
  const log = (text) => lines.push(`[${name}] ${text}`);
  const context = await browser.newContext({ viewport: { width: 420, height: 900 } });
  // No request may leave this machine; the leaderboard is simply offline.
  await context.route('**/*', (r) => (r.request().url().startsWith(origin) ? r.continue() : r.abort()));
  const page = await context.newPage();
  page.on('pageerror', (error) => log(`pageerror ${error.message}`));
  const button = (label) => page.getByRole('button', { name: label, exact: true }).last();
  const saved = () =>
    page.evaluate((key) => {
      const body = JSON.parse(localStorage.getItem(key) ?? 'null');
      return { dailyDraft: body?.dailyDraft ?? null, completedDaily: body?.completedDaily, dailyBestTimes: body?.dailyBestTimes };
    }, STORAGE_KEY);
  const show = (s) =>
    JSON.stringify({ ...s, dailyDraft: s.dailyDraft && { ...s.dailyDraft, grid: `<${s.dailyDraft.grid.length} cells>` } });
  const timer = async () => {
    const label = await page.getByLabel(/^Temps écoulé : /).last().getAttribute('aria-label');
    const [m, s] = label.replace('Temps écoulé : ', '').split(':').map(Number);
    return m * 60 + s;
  };
  const drawSolution = async () => {
    const cells = [];
    for (const { row, column } of route) {
      const box = await page
        .getByRole('button', { name: new RegExp(`^Ligne ${row + 1}, colonne ${column + 1}(,|$)`, 'i') })
        .last()
        .boundingBox();
      cells.push([box.x + box.width / 2, box.y + box.height / 2]);
    }
    await page.mouse.move(...cells[0]);
    await page.mouse.down();
    for (const cell of cells.slice(1)) {
      await page.mouse.move(...cell, { steps: 4 });
    }
    await page.mouse.up();
    await page.getByTestId('train-run').waitFor({ timeout: 5000 });
  };

  // First launch opens the tutorial once; a restart of the app then shows the menu.
  await page.goto(origin);
  await sleep(2500);
  await page.reload();
  await button('Puzzle du jour').click();
  await page.getByLabel(/^Temps écoulé : /).last().waitFor();
  await sleep(8000); // the player thinks
  await drawSolution();
  log('daily solved, the train is running');

  if (answer) {
    await button('Configuration').click();
    await button('Réinitialiser le niveau').click();
    await page.getByText('Réinitialiser le niveau ?').waitFor();
    log(`confirmation open; train still running: ${await page.getByTestId('train-run').isVisible()}`);
  }
  await page.getByText('Chemin terminé').waitFor({ timeout: 15000 });
  await sleep(800); // the replaced game screen is gone
  const gameScreens = await page.getByLabel(/^Temps écoulé : /).count();
  const before = await saved();
  log(`summary shown; game screens still in the page: ${gameScreens}; saved: ${show(before)}`);
  if (answer) {
    log(`confirmation still open over the summary: ${await page.getByText('Réinitialiser le niveau ?').isVisible()}`);
    await button(answer).click();
    await sleep(500);
  }
  const after = await saved();
  log(`after ${answer ? `"${answer}"` : 'no dialog'}: ${show(after)}`);
  log(`what the player sees: summary still on screen = ${await page.getByText('Chemin terminé').isVisible()}`);

  await sleep(WAIT_ON_SUMMARY_MS); // reads the summary; no game is open
  await page.reload(); // app closed and reopened
  const homeBadge = await page.getByText('Terminé', { exact: true }).first().isVisible().catch(() => false);
  await button('Puzzle du jour').click();
  await page.getByText('Chemin terminé').waitFor();
  log(`after an app restart, Home shows the daily as done (${homeBadge}) and opens the summary`);

  const replayPressedAt = Date.now();
  await button('Rejouer').click();
  await page.getByLabel(/^Temps écoulé : /).last().waitFor();
  const timerAtOpen = await timer();
  await page.screenshot({ path: join(process.env.OUT_DIR ?? '.', `CR-D-3_${name}_replay.png`) });
  await drawSolution();
  const realPlaySeconds = (Date.now() - replayPressedAt) / 1000;
  await page.getByText('Chemin terminé').waitFor({ timeout: 15000 });
  await sleep(500);
  const end = await saved();
  log(`REPLAY timer when the board opens: ${timerAtOpen} s`);
  log(`REPLAY really lasted ${realPlaySeconds.toFixed(1)} s from the "Rejouer" tap to the solved board`);
  log(`best time ${before.dailyBestTimes[today]} ms before the replay, ${end.dailyBestTimes[today]} ms after`);
  await context.close();
  console.log(lines.join('\n'));
  return {
    draftAfterAnswer: after.dailyDraft !== null,
    completedKept: Boolean(after.completedDaily[today]),
    timerAtOpen,
    realPlaySeconds,
    firstBest: before.dailyBestTimes[today],
    finalBest: end.dailyBestTimes[today],
  };
}

let code = 2;
try {
  console.log(`daily ${today}: ${puzzle.rows}x${puzzle.columns}, route of ${route.length} cells`);
  // Three separate browser profiles, side by side, so the run stays under a minute.
  const [stale, control, noDialog] = await Promise.all([
    play('stale-reset', 'Réinitialiser'),
    play('control', 'Annuler'),
    play('no-dialog', null),
  ]);
  console.log(JSON.stringify({ stale, control, noDialog }, null, 2));
  const clean = [control, noDialog].every(
    (r) => !r.draftAfterAnswer && r.timerAtOpen <= 1 && r.finalBest < r.firstBest,
  );
  const bug =
    stale.draftAfterAnswer &&
    stale.timerAtOpen >= WAIT_ON_SUMMARY_MS / 1000 &&
    stale.realPlaySeconds * 1000 < stale.firstBest &&
    stale.finalBest === stale.firstBest;
  console.log(`controls behave (no draft, replay starts at 0, faster replay becomes the best time): ${clean}`);
  console.log(
    bug
      ? 'BUG OBSERVED: the late Reset saved a draft for the finished day; the replay clock was already running and the faster replay was not recorded as the best time.'
      : 'BUG NOT OBSERVED',
  );
  code = clean ? (bug ? 1 : 0) : 2;
} catch (error) {
  console.error(error);
} finally {
  await browser.close();
  server.close();
}
process.exit(code);
