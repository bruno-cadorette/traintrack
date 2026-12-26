// CR-D-31, part A - level 0, black box.
// The unmodified web export of the app in Chrome, against a real PocketBase.
// A new player opens the leaderboard, picks a name, and reads the rank shown
// next to it. The real rank is asked from the same server.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { RECORDS, call, reset, realRank, otherPlayer } = require('./test_bugCR-D-31_server.cjs');

const [webDir, shotDir, counts] = process.argv.slice(2);
const OTHERS = counts.split(',').map(Number);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };
const BOARDS = [['Étoiles', 'stars'], ['Niveaux', 'levels'], ['Billets', 'tickets'], ['Aujourd’hui', 'dayTickets']];

const site = http.createServer((request, response) => {
  let file = path.join(webDir, decodeURIComponent(new URL(request.url, 'http://x').pathname));
  if (!file.startsWith(webDir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(webDir, 'index.html');
  response.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(response);
});

const localDay = () => {
  const now = new Date();
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
};

/** The same two calls as the app's submitScore: PATCH, then POST on a 404. */
async function submitLikeTheApp({ playerId, ...fields }) {
  const id = playerId.slice(0, 15);
  const patched = await call(fetch, 'PATCH', `${RECORDS}/${id}`, fields);
  if (patched.status === 404) {
    const made = await call(fetch, 'POST', RECORDS, { id, ...fields });
    if (made.status !== 200) throw new Error(JSON.stringify(made));
  } else if (patched.status !== 200) throw new Error(JSON.stringify(patched));
}

async function ownRow(page) {
  const row = page.locator('[aria-label*="(toi)"]:visible');
  await row.waitFor({ timeout: 15000 });
  const label = await row.getAttribute('aria-label');
  const rows = await page.locator('[role="list"]:visible > *').count();
  const badge = (await row.innerText()).split('\n')[0].trim();
  return { label, badge, rank: Number(label.split('.')[0]), rows };
}

async function run(browser, others) {
  await reset(fetch);
  const day = localDay();
  for (let index = 1; index <= others; index += 1) await submitLikeTheApp(otherPlayer(index, day));

  const context = await browser.newContext({ viewport: { width: 420, height: 860 } });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const requests = [];
  page.on('request', (request) => { if (request.url().includes('/api/')) requests.push(`${request.method()} ${decodeURIComponent(request.url())}`); });
  await page.goto('http://127.0.0.1:8099/');
  await page.getByRole('button', { name: 'Passer le tutoriel' }).click(); // shown on a first launch
  await page.getByRole('button', { name: 'Ouvrir le classement' }).click();
  await page.getByRole('button', { name: 'Choisir mon nom' }).click();
  await page.getByRole('textbox', { name: 'Ton nom' }).fill('Bruno');
  await page.getByRole('button', { name: 'Fermer les paramètres' }).click();
  const before = await ownRow(page);

  // Wait until the server has the player's own record, then open the board again:
  // nothing is "not heard of yet" any more.
  const playerId = await page.evaluate(() => {
    const key = Object.keys(localStorage).find((name) => name.includes('traintrack/progress'));
    return JSON.parse(localStorage.getItem(key)).playerId;
  });
  let stored;
  for (let tries = 0; tries < 60 && stored?.status !== 200; tries += 1) {
    await page.waitForTimeout(250);
    stored = await call(fetch, 'GET', `${RECORDS}/${playerId.slice(0, 15)}`);
  }
  if (stored.status !== 200) throw new Error('the app never sent the player record');
  await page.getByRole('button', { name: 'Retour au menu' }).click();
  await page.getByRole('button', { name: 'Ouvrir le classement' }).click();

  const result = { others, before, boards: [] };
  for (const [tab, field] of BOARDS) {
    await page.getByRole('tab', { name: tab }).click();
    await page.waitForTimeout(400);
    const shown = await ownRow(page);
    result.boards.push({ field, shown, real: await realRank(fetch, field, stored.body[field], day) });
    if (field === 'stars') {
      await page.locator('[aria-label*="(toi)"]:visible').scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(shotDir, `others-${others}.png`) });
    }
  }
  result.boardRequest = requests.find((line) => line.includes('sort=-stars'));
  await context.close();
  return result;
}

(async () => {
  await new Promise((resolve) => site.listen(8099, '127.0.0.1', resolve));
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  console.log(`Chrome ${browser.version()}`);
  let wrong = 0, controlsOk = true;
  for (const others of OTHERS) {
    const result = await run(browser, others);
    if (others === OTHERS[0]) console.log(`board request: ${result.boardRequest}`);
    console.log(`\n${others} other players. On first opening the row reads "${result.before.label}" (${result.before.rows} rows)`);
    for (const { field, shown, real } of result.boards) {
      const ok = shown.rank === real;
      if (others <= 50) controlsOk = controlsOk && ok; else if (!ok) wrong += 1;
      console.log(`  ${field.padEnd(10)} shown "${shown.label}" badge ${shown.badge}  real rank ${real}  ${ok ? 'right' : 'WRONG'}`);
    }
  }
  await browser.close();
  site.close();
  const reproduced = controlsOk && wrong === 4 * OTHERS.filter((others) => others > 50).length && wrong > 0;
  console.log(`\ncontrols (50 others or fewer) right: ${controlsOk}; wrong ranks with more than 50 others: ${wrong}`);
  console.log(reproduced ? 'CR-D-31 PART A: BUG REPRODUCED' : 'CR-D-31 PART A: NOT REPRODUCED');
  process.exit(reproduced ? 0 : 1);
})().catch((error) => { console.error(error); process.exit(2); });
