// MC-6 in the real web build, in Chrome, by clicks only.
//   npx expo export --platform web --output-dir /tmp/mc6-web   (in the checkout)
//   node test_bugMC-6_browser.mjs /tmp/mc6-web
// The leaderboard is a stub inside the browser; every other host is blocked.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? '/opt/node22/lib/node_modules/playwright');
const root = path.resolve(process.argv[2] ?? '/tmp/mc6-web');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.ico': 'image/x-icon' };
const server = createServer(async (request, response) => {
  const name = decodeURIComponent(new URL(request.url, 'http://x').pathname);
  const file = path.join(root, name === '/' ? 'index.html' : name);
  try {
    const body = await readFile(file);
    response.writeHead(200, { 'Content-Type': types[path.extname(file)] ?? 'application/octet-stream' });
    response.end(body);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const context = await browser.newContext({
  viewport: { width: 420, height: 900 },
  reducedMotion: 'reduce', // a normal system setting; the train arrives at once
});
const sent = [];
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' };
await context.route('**/*', async (route) => {
  const request = route.request();
  if (request.url().startsWith(origin) || /^(data|blob):/.test(request.url())) return route.continue();
  if (request.url().startsWith('http://127.0.0.1:18090')) {
    if (request.postData()) sent.push(JSON.parse(request.postData()).tickets);
    return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: '{"items":[]}' });
  }
  return route.abort();
});
const page = await context.newPage();
page.setDefaultTimeout(8000);
const document = () =>
  page.evaluate(() => {
    const key = Object.keys(localStorage).find((name) => /"freeSolves"/.test(localStorage.getItem(name)));
    return key ? { key, ...JSON.parse(localStorage.getItem(key)) } : null;
  });
const click = async (name) => {
  await page.getByRole('button', { name, exact: true }).filter({ visible: true }).last().click();
  await page.waitForTimeout(350);
};
const report = async (step) => {
  await page.waitForTimeout(300);
  const { freeSolves, freeLastSolvedId } = await document();
  console.log(`${step}: freeSolves=${JSON.stringify(freeSolves)} last=${freeLastSolvedId}`);
  return Object.values(freeSolves).reduce((sum, count) => sum + count, 0);
};
const solve = async () => {
  const card = page.getByText('Chemin terminé').filter({ visible: true });
  for (let count = 0; count < 150 && !(await card.count()); count += 1) {
    await page.getByRole('button', { name: 'Indice', exact: true }).filter({ visible: true }).last()
      .click({ timeout: 1500 }).catch(() => undefined);
  }
  await card.last().waitFor();
};
let failed = true;
try {
  // First start writes a save; then mark the tutorial and ground cards as seen, and set a name.
  await page.goto(origin);
  await page.waitForFunction(() => Object.values(localStorage).some((text) => /"playerId":"/.test(text)));
  await page.waitForTimeout(500);
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((name) => /"freeSolves"/.test(localStorage.getItem(name)));
    const save = JSON.parse(localStorage.getItem(key));
    save.tutorialSeen = true;
    save.seenTerrains = ['obstacle', 'station', 'ice', 'bridge'];
    save.settings.playerName = 'Test';
    localStorage.setItem(key, JSON.stringify(save));
  });
  await page.reload();
  await click('Voyage libre');
  await click('En voiture !');
  await solve();
  await report('1. solved A');
  await click('Changer les réglages');
  await click('En voiture !');
  await solve();
  const before = await report('2. solved B');
  await click('Changer les réglages');
  await click('Retour au menu');
  await click('Retour à l’écran précédent');
  await click('Retour au menu');
  await click('Configuration');
  await click('Réinitialiser le niveau');
  await click('Réinitialiser');
  await solve();
  const after = await report('3. back to A, reset, solved again');
  await page.waitForTimeout(2600);
  console.log(`tickets sent to the leaderboard stub: ${sent.join(', ')}`);
  console.log(`RESULT: 2 boards solved, ${after} counted`);
  failed = after !== before;
} catch (error) {
  console.log(`SCRIPT ERROR: ${error.message}`);
  await page.screenshot({ path: '/tmp/mc6-error.png' });
} finally {
  await browser.close();
  server.close();
}
process.exit(failed ? 1 : 0);
