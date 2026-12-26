/**
 * MC-10: after a load that failed, a save the player imports and confirms with
 * "Remplacer" is never written, although storage takes writes.
 *
 * Drives the unmodified web export of the app in Chromium, through its own
 * screens, on the browser's real localStorage. One launch = one new page.
 *
 *   node test_bugMC-10_import_not_stored.mjs <expo web export dir> [screenshot dir]
 *
 * The only thing that is not a player action is the storage fault itself:
 *   - "read rejected": the first getItem of the save throws once (counterexample
 *     MC_hunt_s4_load_bfs.out, state 2, MCHydrateReadFail);
 *   - "unreadable" / "incompatible": the stored text is damaged before launch
 *     (MC_var_s4_bad_save_bfs.out, state 1, disk.kind = "bad").
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const { chromium } = createRequire('/opt/node-tools/node_modules/')('playwright');
const [root, shots] = process.argv.slice(2);
const KEY = '@traintrack/progress-v2';
const SAVED = 'Partie importée !';
const NOT_SAVED = 'Partie chargée, mais elle n’a pas pu être enregistrée sur cet appareil.';

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.wav': 'audio/wav', '.ico': 'image/x-icon' };
const server = http.createServer((request, response) => {
  const wanted = path.join(root, decodeURIComponent(new URL(request.url, 'http://x').pathname));
  const file = fs.existsSync(wanted) && fs.statSync(wanted).isFile() ? wanted : path.join(root, 'index.html');
  response.setHeader('content-type', MIME[path.extname(file)] ?? 'application/octet-stream');
  response.end(fs.readFileSync(file));
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const URL_ = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch();

const button = (page, name) => page.getByRole('button', { name, exact: true }).locator('visible=true').last();

async function newDevice() {
  const context = await browser.newContext({ viewport: { width: 420, height: 860 } });
  context.setDefaultTimeout(12000);
  // Nothing may leave the machine; the leaderboard address is a dead local port.
  await context.route((url) => !url.href.startsWith(URL_) && !/^(blob|data):/.test(url.href), (route) => route.abort());
  return context;
}

/** Starts the app; `failFirstRead` makes the one read of the save throw, once. */
async function launch(device, { failFirstRead = false } = {}) {
  const page = await device.newPage();
  await page.addInitScript(
    ({ key, fail }) => {
      const { getItem, setItem } = Storage.prototype;
      window.__io = { reads: 0, rejected: 0, writes: 0 };
      Storage.prototype.getItem = function (name) {
        if (name === key) {
          window.__io.reads += 1;
          if (fail && window.__io.reads === 1) {
            window.__io.rejected += 1;
            throw new Error('storage read failed');
          }
        }
        return getItem.call(this, name);
      };
      Storage.prototype.setItem = function (name, value) {
        if (name === key) window.__io.writes += 1;
        return setItem.call(this, name, value);
      };
    },
    { key: KEY, fail: failFirstRead },
  );
  await page.goto(URL_);
  // An empty game opens the tutorial by itself, over the menu; the player skips it.
  const skip = button(page, 'Passer le tutoriel');
  await button(page, 'Jouer la campagne').or(skip).first().waitFor();
  if (await skip.waitFor({ timeout: 1500 }).then(() => true, () => false)) {
    await skip.click();
    await skip.waitFor({ state: 'hidden' });
  }
  await button(page, 'Jouer la campagne').waitFor();
  return page;
}

const stored = (page) => page.evaluate((key) => Object.getOwnPropertyDescriptor(localStorage, key)?.value ?? null, KEY);
const io = (page) => page.evaluate(() => ({ ...window.__io }));
const warning = async (page) => {
  for (const text of ['indisponible pour le moment', 'illisible et n’a pas été remplacée', 'ne sont pas compatibles']) {
    const found = page.getByText(text).locator('visible=true');
    if (await found.count()) return found.first().innerText();
  }
  return null;
};
/** Does storage itself take a write of the same size right now? */
const storageTakesWrites = (page, text) =>
  page.evaluate((value) => {
    localStorage.setItem('probe', value);
    const same = Object.getOwnPropertyDescriptor(localStorage, 'probe').value === value;
    localStorage.removeItem('probe');
    return same;
  }, text);

/** Leaves the screens on top until the home menu shows. */
async function goHome(page) {
  const home = button(page, 'Jouer la campagne');
  const back = page.getByRole('button', { name: /^(Retour au menu|Retour à l’écran précédent)$/ }).locator('visible=true').last();
  for (let step = 0; step < 5; step += 1) {
    await home.or(back).first().waitFor();
    if (await home.count()) return;
    await back.click();
    await page.waitForTimeout(400);
  }
}

async function solveLevel(page, level) {
  await button(page, 'Jouer la campagne').click();
  await page.getByRole('button', { name: new RegExp(`^Niveau ${level},`) }).locator('visible=true').click();
  const hint = button(page, 'Indice');
  const done = button(page, 'Retour à la campagne');
  await hint.waitFor();
  for (let step = 0; step < 80 && !(await done.count()); step += 1) {
    await hint.click({ timeout: 1000 }).catch(() => undefined);
  }
  await done.waitFor({ timeout: 15000 });
  await done.click();
  await page.waitForTimeout(400);
  await goHome(page);
}

/** What the player sees on the campaign map. */
async function stations(page) {
  await button(page, 'Jouer la campagne').click();
  const label = page.getByLabel(/stations visitées/).locator('visible=true').first();
  await label.waitFor();
  const text = await label.getAttribute('aria-label');
  await goHome(page);
  return text;
}

async function exportCode(page) {
  await button(page, 'Configuration').click();
  await button(page, 'Exporter').click();
  const code = await page.locator('textarea').locator('visible=true').inputValue();
  await button(page, 'Fermer les paramètres').click();
  return code;
}

/** Settings > Importer > paste > Importer ce code > Remplacer. Returns the message shown. */
async function importCode(page, code, shot) {
  await button(page, 'Configuration').click();
  await button(page, 'Importer').click();
  await page.locator('textarea').locator('visible=true').fill(code);
  await button(page, 'Importer ce code').click();
  await button(page, 'Remplacer').click();
  const message = page.getByText(/^Partie (importée|chargée)/).locator('visible=true').first();
  await message.waitFor();
  const text = await message.innerText();
  if (shots && shot) {
    await message.scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(shots, `${shot}.png`) });
  }
  await button(page, 'Fermer les paramètres').click();
  await page.waitForTimeout(400);
  return text;
}

const lines = [];
let failed = 0;
function scenario(name) {
  const out = [];
  lines.push({ name, out });
  return {
    log: (text) => out.push(`   ${text}`),
    check: (text, ok) => {
      if (!ok) failed += 1;
      out.push(`   ${ok ? '[ok]  ' : '[FAIL]'} ${text}`);
    },
  };
}
const ids = (text) => (text === null ? null : JSON.parse(text).completedCampaignIds);

// The save to move: made by playing on another device, then Exporter.
const source = await newDevice();
const sourcePage = await launch(source);
await solveLevel(sourcePage, 1);
const code = await exportCode(sourcePage);
const sourceMap = await stations(sourcePage);
await source.close();
console.log(`save code made by playing level 1 on another device: ${code.length} characters, map shows "${sourceMap}"\n`);

async function control() {
  const s = scenario('CONTROL (level 0): normal load, then import');
  const device = await newDevice();
  let page = await launch(device);
  const message = await importCode(page, code);
  s.log(`message: "${message}"; storage calls ${JSON.stringify(await io(page))}`);
  await page.close();
  page = await launch(device);
  const map = await stations(page);
  s.log(`after a restart: map "${map}", stored ids ${JSON.stringify(ids(await stored(page)))}`);
  s.check('import stored and still there after a restart', message === SAVED && map.startsWith('1 /'));
  await device.close();
}

async function readRejected({ ownSave }) {
  const s = scenario(
    ownSave
      ? 'READ REJECTED ONCE, device has its own save (levels 2 and 3 solved)'
      : 'READ REJECTED ONCE, nothing stored yet (the counterexample)',
  );
  const device = await newDevice();
  let page;
  if (ownSave) {
    page = await launch(device);
    await solveLevel(page, 2);
    await solveLevel(page, 3);
    await page.close();
  }
  page = await launch(device, { failFirstRead: true });
  const before = await stored(page);
  s.log(`launch 1: warning "${await warning(page)}"; stored ids ${JSON.stringify(ids(before))}`);
  const message = await importCode(page, code, ownSave ? 'read-rejected-own-save' : 'read-rejected');
  s.log(`import confirmed with Remplacer: "${message}"`);
  s.log(`map in this session: "${await stations(page)}"`);
  await solveLevel(page, 4);
  s.log(`then solved level 4: map "${await stations(page)}"`);
  const calls = await io(page);
  const healthy = await storageTakesWrites(page, code);
  s.log(`storage calls for the save: ${JSON.stringify(calls)}; storage takes a write of the same size: ${healthy}`);
  const after = await stored(page);
  await page.close();
  page = await launch(device);
  const map = await stations(page);
  s.log(`launch 2, reads work again: warning ${await warning(page)}, map "${map}", stored ids ${JSON.stringify(ids(await stored(page)))}`);
  s.check('BUG: no write was even tried after the confirmed import', calls.writes === 0 && calls.rejected === 1);
  s.check('BUG: storage was working and still holds the old content', healthy && after === before);
  s.check('BUG: imported level 1 and new level 4 are gone after a restart', map.startsWith(ownSave ? '2 /' : '0 /') && message === NOT_SAVED);
  await device.close();
}

async function badDocument(kind, damage, launches) {
  const s = scenario(`${kind} STORED DOCUMENT, ${launches} launches, import confirmed each time`);
  const device = await newDevice();
  let page = await launch(device);
  await solveLevel(page, 2);
  const good = await stored(page);
  await page.close();
  page = await device.newPage();
  await page.route('**/*', (route) => route.fulfill({ contentType: 'text/html', body: '<p>' }));
  await page.goto(URL_);
  const bad = damage(good);
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [KEY, bad]);
  await page.close();
  let refused = 0;
  for (let run = 1; run <= launches; run += 1) {
    page = await launch(device);
    const seen = await warning(page);
    const mapBefore = await stations(page);
    const message = await importCode(page, code, run === 1 ? kind.toLowerCase() : undefined);
    const calls = await io(page);
    const same = (await stored(page)) === bad;
    if (message === NOT_SAVED && calls.writes === 0 && same && mapBefore.startsWith('0 /')) refused += 1;
    s.log(`launch ${run}: warning "${seen}", map "${mapBefore}"; import: "${message}"; writes ${calls.writes}; stored text unchanged: ${same}`);
    await page.close();
  }
  s.check(`BUG: refused at every launch (${refused}/${launches}), no write tried`, refused === launches);
  // The only way out is outside the game: clear its data.
  page = await launch(device);
  await page.evaluate(() => localStorage.clear());
  await page.close();
  page = await launch(device);
  const message = await importCode(page, code);
  await page.close();
  page = await launch(device);
  const map = await stations(page);
  s.log(`after clearing the site data: import "${message}", restart, map "${map}"`);
  s.check('same import is stored once the data is cleared by hand', message === SAVED && map.startsWith('1 /'));
  await device.close();
}

const results = await Promise.allSettled([
  control(),
  readRejected({ ownSave: false }),
  readRejected({ ownSave: true }),
  badDocument('UNREADABLE', (text) => text.slice(0, Math.floor(text.length / 2)), 3),
  badDocument('INCOMPATIBLE', (text) => JSON.stringify({ ...JSON.parse(text), version: 3 }), 2),
]);
for (const { name, out } of lines) console.log(`== ${name}\n${out.join('\n')}\n`);
for (const result of results) {
  if (result.status === 'rejected') {
    failed += 1;
    console.log(`scenario stopped: ${result.reason?.stack ?? result.reason}`);
  }
}
await browser.close();
server.close();
console.log(failed === 0 ? 'RESULT: MC-10 reproduced (every check above holds)' : `RESULT: ${failed} check(s) did not hold`);
process.exit(failed === 0 ? 0 : 1);
