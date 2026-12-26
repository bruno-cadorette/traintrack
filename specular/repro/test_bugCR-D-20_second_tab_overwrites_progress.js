// CR-D-20: on the web, a second tab overwrites the progress of the first.
//
// Level 0 (pure black box): the UNMODIFIED web export runs in real Chromium.
// Two real tabs of one browser profile share the real window.localStorage.
// Every action is a click or typing in the real UI. No source patch, no state
// injection, no fake timers, no added delay in the app. The script only READS
// localStorage. The leaderboard is an in-memory PocketBase-like stub (PATCH,
// 404 -> POST, as docs/leaderboard-api.md says); all other hosts are blocked.
//
// Build first, in the worktree:
//   EXPO_OFFLINE=1 npx expo export --platform web --output-dir dist/web
//   node scripts/build-single-html.mjs dist/web dist/index.html
// Run: timeout 3m node test_bugCR-D-20_second_tab_overwrites_progress.js
// Exit 0 = bug triggered and both controls clean; 1 = not triggered.
const fs = require('fs');
const http = require('http');
const path = require('path');
const { pathToFileURL } = require('url');
const { chromium } = require(process.env.PLAYWRIGHT || '/opt/node22/lib/node_modules/playwright');

const TREE = process.env.TRAINTRACK_DIR
  || path.resolve(__dirname, '../confirmation/CR-D-20/worktree');
const WEB = path.join(TREE, 'dist/web');
const SINGLE = path.join(TREE, 'dist/index.html');
const KEY = '@traintrack/progress-v2';
const LEADERBOARD = 'http://127.0.0.1:18090';

function serve() {
  const server = http.createServer((req, res) => {
    let file = path.join(WEB, decodeURIComponent(req.url.split('?')[0]));
    if (!file.startsWith(WEB) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      file = path.join(WEB, 'index.html');
    }
    const type = { '.js': 'text/javascript', '.html': 'text/html' }[path.extname(file)];
    res.setHeader('content-type', type || 'application/octet-stream');
    res.end(fs.readFileSync(file));
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server)));
}

/** One browser profile: shared localStorage, own leaderboard stub, own log. */
async function profile(browser, name, url) {
  const lines = [];
  const records = new Map();
  const writes = [];
  const log = (text) => lines.push(`[${name}] ${text}`);
  const context = await browser.newContext({ viewport: { width: 430, height: 900 }, locale: 'fr-CA', reducedMotion: 'reduce' });
  context.setDefaultTimeout(15000);
  const appOrigin = new URL(url).origin;
  await context.route('**/*', async (route) => {
    const request = route.request();
    const target = request.url();
    if (target.startsWith('data:') || target.startsWith('blob:') || target === url
      || (appOrigin !== 'null' && target.startsWith(appOrigin))) {
      return route.continue();
    }
    if (!target.startsWith(LEADERBOARD)) return route.abort();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    const reply = (status, body) => route.fulfill({ status, headers: cors, json: body });
    const method = request.method();
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (method === 'GET') return reply(200, { items: [...records.values()] });
    const body = request.postDataJSON();
    const id = method === 'PATCH' ? target.split('/').pop() : body.id;
    if (method === 'PATCH' && !records.has(id)) return reply(404, {});
    records.set(id, { ...records.get(id), ...body, id });
    writes.push({ id, stars: body.stars, levels: body.levels, tickets: body.tickets });
    return reply(200, records.get(id));
  });

  const open = async (tab) => {
    const page = await context.newPage();
    page.label = tab;
    page.on('pageerror', (error) => log(`${tab}: page error ${error.message}`));
    await page.goto(url);
    await button(page, 'Jouer la campagne').waitFor();
    // The menu buttons are disabled until ProgressProvider has hydrated.
    await page.waitForFunction(() => !document.querySelector('[aria-label="Jouer la campagne"][aria-disabled="true"]'));
    await page.waitForTimeout(500);
    return page;
  };
  return { name, lines, log, context, records, writes, open };
}

const button = (page, name) => page.getByRole('button', { name }).last();
const stored = (page) => page.evaluate((key) => {
  const doc = JSON.parse(localStorage.getItem(key));
  return { completed: doc.completedCampaignIds, stars: doc.campaignStars, sound: doc.settings.soundEnabled, playerId: doc.playerId };
}, KEY);
const show = (doc) => `completed=${JSON.stringify(doc.completed)} stars=${JSON.stringify(doc.stars)} sound=${doc.sound}`;

async function firstRun(page, playerName) {
  await button(page, 'Passer le tutoriel').click();
  await button(page, 'Configuration').click();
  if (playerName) await page.getByLabel('Ton nom').last().fill(playerName);
  await button(page, 'Fermer les paramètres').click();
  await page.waitForTimeout(400);
}

/** Back to the map: the back arrow, or the result dialog once it covers it. */
async function leaveLevel(page) {
  const hint = page.getByRole('button', { name: 'Indice' });
  const dialog = button(page, 'Retour à la campagne');
  for (let attempt = 0; attempt < 15 && await hint.count() > 0; attempt += 1) {
    const exit = await dialog.isVisible() ? dialog : button(page, 'Retour à l’écran précédent');
    await exit.click({ timeout: 1000 }).catch(() => undefined);
    await page.waitForTimeout(500);
  }
  if (await hint.count() > 0) throw new Error('could not leave the level');
}

async function winLevel(page, level) {
  if (await page.getByRole('button', { name: /^Niveau \d+,/ }).count() === 0) {
    await button(page, 'Jouer la campagne').click();
  }
  await page.getByRole('button', { name: new RegExp(`^Niveau ${level},`) }).last().click();
  await button(page, 'Indice').waitFor();
  await page.waitForTimeout(500);
  const id = `campaign-${String(level).padStart(2, '0')}`;
  for (let press = 0; press < 80; press += 1) {
    await button(page, 'Indice').click();
    await page.waitForTimeout(60);
    if ((await stored(page)).completed.includes(id)) break;
  }
  if (!(await stored(page)).completed.includes(id)) throw new Error(`${id} was not won`);
  await leaveLevel(page);
}

async function toggleSound(page) {
  await button(page, 'Configuration').click();
  await page.getByRole('switch', { name: 'Effets sonores' }).last().click();
  await page.waitForTimeout(250);
  await button(page, 'Fermer les paramètres').click();
  await page.waitForTimeout(400);
}

const warned = (page) => page.evaluate(() => /sauvegard(é|e)e|indisponible|illisible/i.test(document.body.innerText));

/** What the player sees on the campaign map in a newly opened tab. */
async function campaignMap(page) {
  await button(page, 'Jouer la campagne').click();
  await page.getByRole('button', { name: /^Niveau 1,/ }).last().waitFor();
  return page.evaluate(() => {
    const labels = [...document.querySelectorAll('[role=button]')].map((e) => e.getAttribute('aria-label') || '');
    const levels = labels.filter((label) => /^Niveau [123],/.test(label));
    const counter = document.body.innerText.match(/\b\d+\/\d{2,}\b/g) || [];
    return { levels, counter: counter.pop() };
  });
}

async function closeAllAndReopen(p) {
  for (const page of p.context.pages()) await page.close();
  return p.open('new tab');
}

// Harm 1: tab 2 (opened earlier) changes one setting after tab 1 won a level.
async function settingInOldTab(p) {
  const tab1 = await p.open('tab 1');
  await firstRun(tab1);
  const tab2 = await p.open('tab 2');
  p.log('tab 1 and tab 2 are open; nothing is won yet');
  await winLevel(tab1, 1);
  const won = await stored(tab1);
  p.log(`tab 1 wins level 1      -> localStorage ${show(won)}`);
  await toggleSound(tab2);
  const after = await stored(tab2);
  p.log(`tab 2 turns sound off   -> localStorage ${show(after)}`);
  p.log(`any save warning shown?    tab 1: ${await warned(tab1)}, tab 2: ${await warned(tab2)}`);
  const again = await closeAllAndReopen(p);
  await again.waitForTimeout(2500);
  const final = await stored(again);
  const map = await campaignMap(again);
  p.log(`all tabs closed, reopened -> localStorage ${show(final)}`);
  p.log(`campaign map shows ${map.counter}; ${map.levels[0]}`);
  return won.completed.length === 1 && final.completed.length === 0 && / JOUER$/.test(map.levels[0]);
}

// Harm 2: both tabs win levels. Neither write order keeps both, and the
// leaderboard record goes down.
async function bothTabsPlay(p) {
  const tab1 = await p.open('tab 1');
  await firstRun(tab1, 'Testeur');
  const tab2 = await p.open('tab 2');
  await tab2.waitForTimeout(2600);
  await winLevel(tab1, 1);
  await winLevel(tab1, 2);
  await tab1.waitForTimeout(2600);
  p.log(`tab 1 wins levels 1, 2  -> localStorage ${show(await stored(tab1))}`);
  const high = p.writes.at(-1);
  p.log(`leaderboard record      -> ${JSON.stringify(high)}`);
  await winLevel(tab2, 3);
  await tab2.waitForTimeout(2600);
  const afterTab2 = await stored(tab2);
  const low = p.writes.at(-1);
  p.log(`tab 2 wins level 3      -> localStorage ${show(afterTab2)}`);
  p.log(`leaderboard record      -> ${JSON.stringify(low)}   (3 levels were won)`);
  await button(tab1, 'Retour au menu').click();
  await tab1.waitForTimeout(400);
  await toggleSound(tab1);
  const afterTab1 = await stored(tab1);
  p.log(`tab 1 turns sound off   -> localStorage ${show(afterTab1)}`);
  const again = await closeAllAndReopen(p);
  await again.waitForTimeout(2600);
  const map = await campaignMap(again);
  p.log(`all tabs closed, reopened -> campaign map shows ${map.counter}; ${map.levels.join(' | ')}`);
  p.log(`leaderboard record      -> ${JSON.stringify(p.writes.at(-1))}`);
  return high.levels === 2 && low.levels === 1 && high.id === low.id
    && afterTab2.completed.length === 1 && afterTab1.completed.length === 2
    && / JOUER$/.test(map.levels[2]);
}

// Control A: the same actions in ONE tab lose nothing.
async function controlOneTab(p) {
  const tab = await p.open('tab 1');
  await firstRun(tab);
  await winLevel(tab, 1);
  await button(tab, 'Retour au menu').click();
  await tab.waitForTimeout(400);
  await toggleSound(tab);
  const again = await closeAllAndReopen(p);
  const map = await campaignMap(again);
  p.log(`one tab: win, sound off, reopen -> ${show(await stored(again))}; map ${map.counter}; ${map.levels[0]}`);
  return / VICTOIRE$/.test(map.levels[0]);
}

// Control B: tab 2 opened AFTER the win has the current document: no loss.
async function controlFreshTab(p) {
  const tab1 = await p.open('tab 1');
  await firstRun(tab1);
  await winLevel(tab1, 1);
  const tab2 = await p.open('tab 2');
  await toggleSound(tab2);
  const again = await closeAllAndReopen(p);
  const map = await campaignMap(again);
  p.log(`tab 2 opened after the win, sound off, reopen -> ${show(await stored(again))}; map ${map.counter}; ${map.levels[0]}`);
  return / VICTOIRE$/.test(map.levels[0]);
}

(async () => {
  const server = await serve();
  const site = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();
  console.log(`Chromium ${browser.version()}, app from ${TREE}`);
  const cases = [
    ['HARM-1 setting in old tab', settingInOldTab, site],
    ['HARM-2 both tabs play', bothTabsPlay, site],
    ['HARM-1 on dist/index.html (file://)', settingInOldTab, pathToFileURL(SINGLE).href],
    ['CONTROL-A one tab', controlOneTab, site],
    ['CONTROL-B tab opened after', controlFreshTab, site],
  ];
  // Three profiles at a time: they share nothing, and the machine stays responsive.
  const results = new Array(cases.length);
  const runCase = async (index) => {
    const [name, run, url] = cases[index];
    const p = await profile(browser, name, url);
    let ok = false;
    try { ok = await run(p); } catch (error) { p.log(`ERROR ${error.message.split('\n').slice(0, 4).join(' / ')}`); }
    await p.context.close();
    results[index] = { name, ok, lines: p.lines };
  };
  let next = 0;
  const worker = async () => { while (next < cases.length) await runCase(next++); };
  await Promise.all([worker(), worker(), worker()]);
  await browser.close();
  server.close();
  for (const { name, ok, lines } of results) {
    console.log(`\n${lines.join('\n')}`);
    console.log(`=> ${name}: ${name.startsWith('HARM') ? (ok ? 'PROGRESS LOST (bug triggered)' : 'not triggered') : (ok ? 'progress kept (as expected)' : 'UNEXPECTED LOSS')}`);
  }
  const all = results.every(({ ok }) => ok);
  console.log(`\n${all ? 'BUG TRIGGERED: CR-D-20' : 'NOT ALL CONDITIONS MET'}`);
  process.exit(all ? 0 : 1);
})();
