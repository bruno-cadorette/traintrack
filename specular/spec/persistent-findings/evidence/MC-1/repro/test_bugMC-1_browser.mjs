/**
 * MC-1 in a real browser: the exported web build, played with its on-screen buttons only.
 *   node test_bugMC-1_browser.mjs <dist folder of `expo export --platform web`> undo|control [screenshot folder]
 * `control` takes the same path without the one move on the old screen.
 * Exit 0: newer draft kept, 1: newer draft lost, 2: the script could not play the path.
 */
import { createReadStream, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire('/opt/node22/lib/node_modules/');
const { chromium } = require('playwright');
const [dist, mode, shots] = process.argv.slice(2);
const KEY = '@traintrack/progress-v2';

const server = createServer((request, response) => {
  const file = path.join(dist, decodeURIComponent(new URL(request.url, 'http://x').pathname));
  const found = existsSync(file) && path.extname(file) ? file : path.join(dist, 'index.html');
  const types = { '.html': 'text/html', '.js': 'text/javascript' };
  response.setHeader('content-type', types[path.extname(found)] ?? 'application/octet-stream');
  createReadStream(found).pipe(response);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/`;

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
page.setDefaultTimeout(10000);
// Only this page's own files: the leaderboard (127.0.0.1:18090 here) and everything else is offline.
await page.route('**/*', (route) => (route.request().url().startsWith(url) ? route.continue() : route.abort()));

const button = (name) => page.getByRole('button', { name }).locator('visible=true').last();
const tap = async (name) => {
  await button(name).click();
  await page.waitForTimeout(450); // the slide animation
};
const draft = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)).archiveDraft, KEY);
const describe = (d) => (d ? `${d.puzzleId}, ${d.grid.filter((cell) => cell.kind !== 'unknown').length} filled cells` : 'none');
const board = () =>
  page.getByRole('button', { name: /^Ligne \d+, colonne \d+/ }).locator('visible=true')
    .evaluateAll((cells) => cells.map((cell) => cell.getAttribute('aria-label')));
const shot = (name) => (shots ? page.screenshot({ path: path.join(shots, `${name}.png`) }) : undefined);
const closeCards = async () => {
  const start = page.getByRole('button', { name: 'C’est parti !' }).locator('visible=true');
  for (let i = 0; i < 4 && (await start.count()) > 0; i += 1) {
    await start.last().click();
    await page.waitForTimeout(400);
  }
};

const day = (offset) => {
  const date = new Date(Date.now() - offset * 86400000);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};
const [solvedDay, newerDay] = [day(1), day(2)];
let lost = true;
try {
  await page.goto(url);
  await tap('Passer le tutoriel'); // the tutorial of the first launch
  await tap('Archives');
  await tap(new RegExp(`^${solvedDay} : `));
  await closeCards();
  for (let i = 0; i < 150 && (await page.getByText('Retour aux archives').locator('visible=true').count()) === 0; i += 1) {
    if (await button('Indice').isEnabled()) await button('Indice').click({ timeout: 1500 }).catch(() => undefined);
    await page.waitForTimeout(40);
    if (await page.evaluate(([key, date]) => JSON.parse(localStorage.getItem(key)).archiveBestTimes[date] !== undefined, [KEY, solvedDay])) {
      await page.getByText('Retour aux archives').locator('visible=true').waitFor({ timeout: 20000 });
    }
  }
  await page.getByText('Retour aux archives').locator('visible=true').click();
  await page.waitForTimeout(450);
  console.log(`archive ${solvedDay} solved, "Retour aux archives"`);
  await tap(new RegExp(`^${newerDay} : `));
  await closeCards();
  for (let i = 0; i < 12; i += 1) {
    await button('Indice').click();
    await page.waitForTimeout(40);
  }
  const before = await board();
  if (before.length < 16) throw new Error(`only ${before.length} board cells found`);
  console.log(`${newerDay} opened, 12 moves; stored archive draft: ${describe(await draft())}`);
  await shot('1-newer-draft');
  await tap(/^Retour à l.écran précédent/);
  await tap(/^Retour au menu/);
  console.log(`back arrow, then the archive's "Retour au menu" arrow; on screen: ${(await page.getByText(solvedDay, { exact: true }).locator('visible=true').count()) > 0 ? `the solved ${solvedDay} board` : 'something else'}`);
  await shot('2-old-screen');
  if (mode === 'undo') await tap('Annuler');
  console.log(`${mode === 'undo' ? '"Annuler" (undo)' : 'no move'}; stored archive draft: ${describe(await draft())}`);
  await page.reload();
  await tap('Archives');
  await tap(new RegExp(`^${newerDay} : `));
  await closeCards();
  const after = await board();
  if (after.length !== before.length) throw new Error(`${after.length} cells, expected ${before.length}`);
  await shot('3-after-reload');
  const differ = before.filter((text, index) => text !== after[index]).length;
  console.log(`page reloaded, ${newerDay} opened: ${differ} of ${before.length} cells differ from the board that was left`);
  lost = differ > 0;
  console.log(lost ? 'LOST: the newer draft is gone' : 'kept');
} catch (error) {
  await shot('error');
  console.log(String(error).slice(0, 600));
  process.exitCode = 2;
} finally {
  await browser.close();
  server.close();
}
process.exitCode ??= lost ? 1 : 0;
