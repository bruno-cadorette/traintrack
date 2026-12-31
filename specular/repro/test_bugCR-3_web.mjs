/*
 * CR-3 in a real browser: the unmodified web build, driven with the mouse and
 * the Escape key. Usage: node test_bugCR-3_web.mjs <exported web folder>
 * Only 127.0.0.1 is reachable: the leaderboard is a stub inside this script.
 */
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const root = path.resolve(process.argv[2]);
const KEY = '@traintrack/progress-v2';
const LEVEL = 'campaign-01';
const log = (line) => console.log(`[CR-3 web] ${line}`);

const types = { '.html': 'text/html', '.js': 'text/javascript', '.ico': 'image/x-icon', '.wav': 'audio/wav' };
const server = http.createServer((request, response) => {
  const file = path.join(root, new URL(request.url, 'http://x').pathname);
  const target = file.startsWith(root) && fs.existsSync(file) && fs.statSync(file).isFile() ? file : path.join(root, 'index.html');
  response.writeHead(200, { 'Content-Type': types[path.extname(target)] ?? 'application/octet-stream' });
  fs.createReadStream(target).pipe(response);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/`;

const browser = await chromium.launch();

/** A stored save like the one a player has after the tutorial. */
function startingSave(playerName = '') {
  return {
    version: 2,
    settings: { language: 'fr', vibrationEnabled: true, soundEnabled: false, playerName },
    completedCampaignIds: [], campaignDrafts: {}, dailyDraft: null, completedDaily: {},
    dailyBestTimes: {}, tutorialSeen: true, seenAchievements: [],
    seenTerrains: ['obstacle', 'station', 'ice', 'bridge'],
    ...(playerName ? { playerId: 'importedplayer0000000001' } : {}),
  };
}

async function openApp(save) {
  const context = await browser.newContext({ viewport: { width: 420, height: 900 } });
  const sent = [];
  await context.route('**/*', async (route) => {
    const request = route.request();
    const target = request.url();
    if (target.startsWith(url)) return route.continue();
    if (!target.startsWith('http://127.0.0.1:18090')) return route.abort();
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (request.method() === 'POST') sent.push(request.postDataJSON());
    if (request.method() === 'GET') return route.fulfill({ status: 404, headers, json: {} });
    return route.fulfill({ status: 200, headers, json: {} });
  });
  await context.addInitScript(([key, text]) => {
    if (localStorage.getItem(key) === null) localStorage.setItem(key, text);
  }, [KEY, JSON.stringify(save)]);
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  await page.goto(url);
  const button = (name) => page.getByRole('button', { name }).last();
  const stored = async () => JSON.parse(await page.evaluate((key) => localStorage.getItem(key), KEY));
  return { page, button, stored, sent };
}

const brief = (d) =>
  `completed=${JSON.stringify(d.completedCampaignIds)} stars=${JSON.stringify(d.campaignStars ?? {})} name=${d.settings.playerName}`;

async function exportCode(save) {
  const { page, button } = await openApp(save);
  await button('Configuration').click();
  await button('Exporter').click();
  const code = await page.getByLabel('Code de sauvegarde').inputValue();
  await page.context().close();
  return code;
}

async function run(label, code, fromGame) {
  const { page, button, stored, sent } = await openApp(startingSave());
  try {
    await button(/campagne/i).click();
    await page.waitForTimeout(800);
    await button(/^Niveau 1,/).click();
    const play = page.getByRole('button', { name: /^jouer/i });
    if (await play.count()) await play.last().click();
    const hint = button('Indice');
    await hint.waitFor();
    for (let press = 0; press < 60 && !(await stored()).completedCampaignIds.includes(LEVEL); press += 1) {
      await hint.click();
      await page.waitForTimeout(150);
    }
    await page.getByText('Chemin terminé').waitFor();
    const before = await stored();
    // The dialog listens for Escape only once it has faded in.
    const result = page.getByText('Chemin terminé');
    for (let press = 0; press < 20 && (await result.count()); press += 1) {
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
    }
    await result.waitFor({ state: 'detached' });
    if (!fromGame) {
      await button('Retour à l’écran précédent').click();
      await page.waitForTimeout(800);
      await button(/^retour au menu/i).click();
      await page.waitForTimeout(800);
    }
    await button('Configuration').click();
    await button('Importer').click();
    await page.getByLabel('Code de sauvegarde').fill(code);
    // A name typed after the code was pasted: the click on the next button takes the focus away.
    await page.getByLabel('Ton nom').fill('Typed');
    await button('Importer ce code').click();
    await button('Remplacer').click();
    await page.waitForTimeout(1000);
    const after = await stored();
    await page.waitForTimeout(3500);
    await page.reload();
    await page.waitForTimeout(1500);
    const reloaded = await stored();
    const last = sent[sent.length - 1] ?? {};
    log(label);
    log(`    before the import      : ${brief(before)}`);
    log(`    stored after the import: ${brief(after)}`);
    log(`    after reloading the page: ${brief(reloaded)}`);
    log(`    sent to the leaderboard: name=${last.name} stars=${last.stars} levels=${last.levels} tickets=${last.tickets}`);
    return after.completedCampaignIds.length === 0;
  } catch (error) {
    throw new Error(`${label}: ${error.message}`);
  }
}

let status = 0;
try {
  const code = await exportCode(startingSave('Zoe'));
  log(`imported save, exported by the app: completed=[] stars={} name=Zoe (${code.slice(0, 12)}…)`);
  const [won, control] = await Promise.all([
    run('import from the won board of level 1', code, true),
    run('CONTROL: same win, import from outside the game', code, false),
  ]);
  log(`imported save kept: from the won board=${won}, control=${control}`);
  status = won ? 0 : 1;
} catch (error) {
  console.error(String(error).split('\n').slice(0, 12).join('\n'));
  status = 2;
} finally {
  await browser.close();
  server.close();
}
process.exit(status);
