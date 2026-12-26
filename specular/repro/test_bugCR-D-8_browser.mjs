// CR-D-8, Level 0 (black box): the unmodified web export in a real browser.
// Everything is done through the UI, on blank profiles; no state is injected.
//
//   node test_bugCR-D-8_browser.mjs <web export dir>
//
// The leaderboard (http://127.0.0.1:18090 in this checkout) is answered inside
// the browser by a small PocketBase stub. Every other host is blocked.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const require = createRequire('/opt/node22/lib/node_modules/');
const { chromium } = require('playwright');

const root = path.resolve(process.argv[2]);
const KEY = '@traintrack/progress-v2';
const BOARD = 'http://127.0.0.1:18090';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.wav': 'audio/wav', '.ico': 'image/x-icon' };

const server = http.createServer((request, response) => {
  let file = path.join(root, decodeURIComponent(new URL(request.url, 'http://x').pathname));
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(root, 'index.html');
  response.setHeader('content-type', TYPES[path.extname(file)] ?? 'application/octet-stream');
  response.end(fs.readFileSync(file));
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const origin = `http://127.0.0.1:${server.address().port}`;

let differences = 0;
/** Scenarios run side by side: each one keeps its lines and prints them at its end. */
function report(title) {
  const lines = [title];
  return {
    log: (line) => lines.push(`  ${line}`),
    check(label, actual, expected) {
      const ok = JSON.stringify(actual) === JSON.stringify(expected);
      lines.push(`  ${ok ? 'ok  ' : 'DIFF'} ${label}: ${JSON.stringify(actual)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
      if (!ok) differences += 1;
    },
    text: () => lines.join('\n'),
  };
}

/** One device: its own storage, its own view of the shared leaderboard records. */
async function device(browser, records, { log }) {
  const context = await browser.newContext({ locale: 'fr-CA', viewport: { width: 420, height: 900 } });
  const sent = [];
  await context.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === origin) return route.continue();
    if (url.origin !== BOARD) {
      log(`blocked ${request.method()} ${url.origin}`);
      return route.abort();
    }
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*',
      'access-control-allow-methods': '*',
    };
    const answer = (status, body) =>
      route.fulfill({ status, headers, contentType: 'application/json', body: JSON.stringify(body) });
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const id = url.pathname.split('/records/')[1];
    if (request.method() === 'GET') return answer(200, { items: [...records.values()] });
    const body = request.postDataJSON();
    const key = id ?? body.id;
    const status = request.method() === 'PATCH' && !records.has(key) ? 404 : 200;
    sent.push({ method: request.method(), id: key, name: body.name, status });
    if (status === 200) records.set(key, { ...records.get(key), ...body, id: key });
    return answer(status, records.get(key) ?? {});
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  page.on('pageerror', (error) => log(`pageerror ${error.message}`));
  await page.goto(origin);
  await page.getByRole('button', { name: 'Passer le tutoriel' }).click();
  await page.waitForTimeout(800);
  const stored = async () => {
    const document = JSON.parse(await page.evaluate((key) => localStorage.getItem(key), KEY));
    return { name: document.settings.playerName, playerId: document.playerId };
  };
  const nameField = page.getByLabel('Ton nom').first();
  const close = () => page.getByRole('button', { name: 'Fermer les paramètres' }).click();
  const openSettings = async () => {
    await page.getByRole('button', { name: 'Configuration', exact: true }).click();
    await nameField.waitFor();
    await page.waitForTimeout(400);
  };
  const importCode = async (code) => {
    await page.getByRole('button', { name: 'Importer', exact: true }).click();
    await page.getByLabel('Code de sauvegarde').fill(code);
    await page.getByRole('button', { name: 'Importer ce code' }).click();
    await page.getByRole('button', { name: 'Remplacer', exact: true }).click();
    await page.getByText('Partie importée !').waitFor();
    await page.waitForTimeout(400);
  };
  const focused = () =>
    page.evaluate(() => {
      const element = document.activeElement;
      return element?.getAttribute('aria-label') || element?.innerText?.slice(0, 40) || element?.tagName;
    });
  return { context, page, sent, stored, nameField, close, openSettings, importCode, focused };
}

const browser = await chromium.launch();
try {
  // Device A: a player called Alice, on the leaderboard, exports a save code.
  const first = report('device A: name Alice, export');
  const firstRecords = new Map();
  const a = await device(browser, firstRecords, first);
  await a.openSettings();
  await a.nameField.fill('Alice');
  await a.nameField.press('Tab');
  await a.page.waitForTimeout(2600);
  await a.page.getByRole('button', { name: 'Exporter', exact: true }).click();
  const code = await a.page.getByLabel('Code de sauvegarde').inputValue();
  const alice = await a.stored();
  const aliceRecord = alice.playerId.slice(0, 15);
  first.log(`stored ${JSON.stringify(alice)}, save code of ${code.length} characters`);
  first.check('leaderboard record of A', firstRecords.get(aliceRecord)?.name, 'Alice');
  await a.context.close();
  console.log(first.text());

  /** Device B imports A's code, `act` follows in the same dialog, then the app is reloaded. */
  const scenario = async (title, oldName, act) => {
    const out = report(`\n${title}`);
    const records = new Map([[aliceRecord, { id: aliceRecord, name: 'Alice', stars: 0 }]]);
    const b = await device(browser, records, out);
    await b.openSettings();
    if (oldName) {
      await b.nameField.fill(oldName);
      await b.nameField.press('Tab');
      await b.page.waitForTimeout(200);
    }
    out.log(`device B before the import: ${JSON.stringify(await b.stored())}`);
    await b.importCode(code);
    out.check('stored right after the import', await b.stored(), alice);
    b.sent.length = 0;
    await act(b, out);
    await b.page.waitForTimeout(2900);
    await b.page.reload();
    await b.page.waitForTimeout(1200);
    out.check('stored after closing and reloading the app', await b.stored(), alice);
    out.log(`leaderboard writes after the import: ${JSON.stringify(b.sent)}`);
    out.check("name on Alice's leaderboard record", records.get(aliceRecord).name, 'Alice');
    await b.page.getByRole('button', { name: 'Ouvrir le classement' }).click();
    await b.page.waitForTimeout(800);
    const banner = await b.page.getByText('Choisis un nom pour apparaître dans le classement.').count();
    out.check('leaderboard screen asks for a name', banner > 0, false);
    await b.context.close();
    return out.text();
  };
  const clickAndClose = async (b, out) => {
    out.check('name field after the import', await b.nameField.inputValue(), 'Alice');
    await b.nameField.click();
    await b.close();
  };

  const results = await Promise.all([
    scenario('control 1: import, close without touching the name field', 'Bob', (b) => b.close()),
    scenario('control 2: import, close, reopen, click the name field, close', 'Bob', async (b, out) => {
      await b.close();
      await b.page.waitForTimeout(400);
      await b.openSettings();
      await clickAndClose(b, out);
    }),
    scenario('trigger 1: import, click the name field, close (old name Bob)', 'Bob', clickAndClose),
    scenario('trigger 2: import, click the name field, close (no old name)', '', clickAndClose),
    scenario('trigger 3: import, Tab through the dialog past the name field, close', 'Bob', async (b, out) => {
      let presses = 0;
      let seen = false;
      while (presses < 40 && !(seen && (await b.focused()) !== 'Ton nom')) {
        await b.page.keyboard.press('Tab');
        presses += 1;
        seen ||= (await b.focused()) === 'Ton nom';
      }
      out.log(`${presses} Tab presses from the end of the import to the element after the name field`);
      await b.close();
    }),
  ]);
  console.log(results.join('\n'));
} finally {
  await browser.close();
  server.close();
}
console.log(`\n${differences} difference(s) from the expected behaviour`);
process.exit(differences ? 1 : 0);
