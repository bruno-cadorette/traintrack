// MC-16: an older score submission is applied last while the app believes the newest one is current.
//
// Real parts: the unmodified web build of the app in Chromium, driven through its own buttons and board,
// and a real PocketBase server holding the collection of docs/leaderboard-api.md.
// Started by test_bugMC-16_run.sh in its own network namespace: 127.0.0.1:18090 is private to this run and
// nothing outside can be reached.
//
//   node test_bugMC-16_older_submission_wins.mjs control|wins|name|late
//
//   control  two wins in a row on a healthy network
//   wins     same, but the connection drops for a few seconds when the first win is sent (packets are
//            dropped by the kernel; nothing in the app, the browser or the server is changed)
//   name     same outage, with two name changes: the exact steps of the counterexample
//   late     the first request spends 12 s on its way (a slow hop between the phone and the server): the app
//            gives up on it after its own 10 s, and the server receives it afterwards
//
// EXPECT=fixed tries the proposed fix instead (test_bugMC-16_fix.patch in the app, plus a `rev` field and an
// update rule on the server): every scenario must then end with the newest record.
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import net from 'node:net';
import path from 'node:path';

const scenario = process.argv[2];
const fixed = process.env.EXPECT === 'fixed';
const { WEB_DIR, POCKETBASE, WORK_DIR, NODE_TOOLS } = process.env;
const { chromium } = createRequire(`${NODE_TOOLS}/`)('playwright');
const API = 'http://127.0.0.2:18090'; // the test's own way to the server, never cut
const RECORDS = '/api/collections/scores/records';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const t0 = Date.now();
const log = (text) => console.log(`[${scenario}] ${((Date.now() - t0) / 1000).toFixed(2).padStart(6)}s  ${text}`);
const show = (r) => (r ? `name=${r.name} stars=${r.stars} levels=${r.levels} tickets=${r.tickets} dayTickets=${r.dayTickets}` : 'none');
const FIELDS = ['name', 'day', 'stars', 'levels', 'tickets', 'dayTickets'];
const same = (a, b) => FIELDS.every((field) => a[field] === b[field]);
async function until(what, check, ms = 15000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(20)) {
    const value = await check();
    if (value) return value;
  }
  throw new Error(`timeout: ${what}`);
}

// --- the server: PocketBase, set up as docs/leaderboard-api.md says -----------------------------------------
const behindHop = scenario === 'late';
// A folder of its own: PocketBase writes migrations next to its data and replays them at the next start.
const pbHome = path.join(WORK_DIR, `pb-${fixed ? 'fixed-' : ''}${scenario}`);
const pbData = path.join(pbHome, 'data');
fs.rmSync(pbHome, { recursive: true, force: true });
fs.mkdirSync(pbHome, { recursive: true });
execFileSync(POCKETBASE, ['superuser', 'upsert', 'root@example.test', 'password123', '--dir', pbData, '--dev=false'], { stdio: 'ignore' });
const pocketbase = spawn(POCKETBASE, ['serve', '--http', behindHop ? '127.0.0.2:18090' : '0.0.0.0:18090', '--dir', pbData, '--dev=false'], { stdio: 'ignore' });
process.on('exit', () => pocketbase.kill('SIGKILL'));
const json = (method, body, headers = {}) => ({ method, body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', ...headers } });
await until('PocketBase', () => fetch(`${API}/api/health`).then((r) => r.ok, () => false));
const { token } = await (await fetch(`${API}/api/collections/_superusers/auth-with-password`, json('POST', { identity: 'root@example.test', password: 'password123' }))).json();
const number = (name) => ({ name, type: 'number' });
const created = await fetch(`${API}/api/collections`, json('POST', {
  name: 'scores', type: 'base', listRule: '', viewRule: '', createRule: '', updateRule: fixed ? '@request.body.rev > rev' : '', deleteRule: null,
  fields: [{ name: 'name', type: 'text', min: 1, max: 16 }, { name: 'day', type: 'text' }, ...['stars', 'levels', 'tickets', 'dayTickets', ...(fixed ? ['rev'] : [])].map(number)],
}, { Authorization: token }));
if (!created.ok) throw new Error(await created.text());

// --- the network ------------------------------------------------------------------------------------------
const rules = [['OUTPUT', '-p', 'tcp', '-d', '127.0.0.1', '--dport', '18090', '-j', 'DROP'], ['OUTPUT', '-p', 'tcp', '-s', '127.0.0.1', '--sport', '18090', '-j', 'DROP']];
const cutNetwork = () => { rules.forEach((rule) => execFileSync('iptables', ['-I', ...rule])); log('-- connection lost (packets to and from the server are dropped)'); };
const restoreNetwork = () => { rules.forEach((rule) => execFileSync('iptables', ['-D', ...rule])); log('-- connection back'); };

/** For `late`: passes every byte on unchanged; the PATCH picked by `holdNext` waits 12 s first. */
let holdNext = false;
if (behindHop) {
  net.createServer({ allowHalfOpen: true }, (client) => {
    const server = net.connect({ port: 18090, host: '127.0.0.2', allowHalfOpen: true });
    let queue = Promise.resolve();
    client.on('data', (bytes) => {
      const hold = holdNext && bytes.toString('latin1').startsWith('PATCH ');
      if (hold) { holdNext = false; log('-- the hop holds this PATCH for 12 s'); }
      queue = queue.then(async () => {
        if (hold) { await sleep(12000); log('-- the hop now delivers the held PATCH to the server'); }
        server.write(bytes);
      });
    });
    client.on('end', () => { queue = queue.then(() => server.end()); });
    server.on('data', (bytes) => client.writable && client.write(bytes));
    server.on('end', () => client.end());
    client.on('error', () => undefined);
    server.on('error', () => undefined);
  }).listen(18090, '127.0.0.1');
}

// --- the app ------------------------------------------------------------------------------------------------
http.createServer((request, response) => {
  const wanted = path.join(WEB_DIR, new URL(request.url, 'http://app').pathname);
  const file = fs.existsSync(wanted) && fs.statSync(wanted).isFile() ? wanted : path.join(WEB_DIR, 'index.html');
  response.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : file.endsWith('.html') ? 'text/html' : 'application/octet-stream');
  fs.createReadStream(file).pipe(response);
}).listen(8088, '127.0.0.1');

const browser = await chromium.launch();
/** A phone of its own: own storage, own app. Reduced motion is the system setting; it skips the train ride. */
async function device() {
  const context = await browser.newContext({ viewport: { width: 420, height: 860 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto('http://127.0.0.1:8088/');
  await page.getByLabel('Passer le tutoriel').click();
  return page;
}
const sent = [];
function watchSubmissions(page) {
  page.on('request', (request) => {
    if (request.url().includes(RECORDS) && request.method() !== 'GET') {
      const entry = { method: request.method(), body: request.postDataJSON(), request, outcome: 'waiting' };
      sent.push(entry);
      entry.id = sent.length;
      log(`app  -> #${entry.id} ${entry.method} ${show(entry.body)}`);
    }
  });
  const finish = (request, outcome) => {
    const entry = sent.find((item) => item.request === request);
    if (entry) { entry.outcome = outcome; log(`app  <- #${entry.id} ${outcome}`); }
  };
  page.on('response', (response) => finish(response.request(), String(response.status())));
  page.on('requestfailed', (request) => finish(request, request.failure()?.errorText ?? 'failed'));
}
async function rename(page, name) {
  await page.getByLabel('Ton nom').fill(name);
  await page.keyboard.press('Enter');
  log(`player: name is now "${name}"`);
}
async function solve(page, level, route) {
  const centers = [];
  for (const [row, column] of route) {
    const box = await page.locator(`[aria-label^="Ligne ${row + 1}, colonne ${column + 1},"]:visible`).last().boundingBox();
    centers.push([box.x + box.width / 2, box.y + box.height / 2]);
  }
  await page.mouse.move(...centers[0]);
  await page.mouse.down();
  for (const point of centers.slice(1)) await page.mouse.move(...point, { steps: 6 });
  await page.mouse.up();
  await page.getByText('Niveau suivant').last().waitFor();
  log(`player: level ${level} solved`);
}
const LEVEL_1 = [[0, 2], [0, 1], [1, 1], [1, 2], [2, 2], [2, 1], [2, 0]];
const LEVEL_2 = [[2, 3], [1, 3], [1, 2], [2, 2], [2, 1], [2, 0], [1, 0], [0, 0]];
/** What the leaderboard screen lists, on every tab. */
async function readBoards(page) {
  await page.getByLabel('Ouvrir le classement').click();
  const boards = {};
  for (const [tab, field] of [['Étoiles', 'stars'], ['Niveaux', 'levels'], ['Billets', 'tickets'], ['Aujourd’hui', 'dayTickets']]) {
    if (field !== 'stars') {
      const answer = page.waitForResponse((response) => response.url().includes(`sort=-${field}`) && response.request().method() === 'GET');
      await page.getByRole('tab', { name: tab }).click();
      await answer;
    }
    await sleep(250); // the rows of the tab before stay for one frame
    boards[field] = await page.locator('[aria-label^="1. "]').getAttribute('aria-label');
  }
  return boards;
}

const page = await device();
watchSubmissions(page);
await page.getByLabel('Configuration').click();
await rename(page, 'Ann');
const first = await until('first record', () => sent.find((entry) => entry.method === 'POST' && entry.outcome === '200'));
const recordId = first.body.id;
const record = () => fetch(`${API}${RECORDS}/${recordId}`).then((r) => (r.ok ? r.json() : null));
let watching = true;
const history = [];
void (async () => {
  for (; watching; await sleep(25)) {
    const now = await record().catch(() => null);
    if (now && (history.length === 0 || !same(history.at(-1), now))) { history.push(now); log(`server record: ${show(now)}`); }
  }
})();

// --- two ranked changes -------------------------------------------------------------------------------------
const before = sent.length;
const olderSent = () => until('older submission', () => sent.slice(before).find((entry) => entry.method === 'PATCH'));
let olderChange;
let newerChange;
if (scenario === 'name') {
  olderChange = () => rename(page, 'Anna');
  newerChange = async () => { await sleep(2200); await rename(page, 'Bob'); };
} else {
  await page.getByLabel('Fermer les paramètres').last().click();
  await page.getByLabel('Jouer la campagne').click();
  await page.locator('[aria-label^="Niveau 1, "]').click();
  olderChange = () => solve(page, 1, LEVEL_1);
  newerChange = async () => {
    await page.getByText('Niveau suivant').last().click();
    await page.locator('[aria-label^="Ligne 1, colonne 4,"]:visible').waitFor(); // level 2 has a fourth column
    await sleep(1200);
    await solve(page, 2, LEVEL_2);
  };
}
holdNext = behindHop;
await olderChange();
const outage = scenario === 'wins' || scenario === 'name';
if (outage) { await sleep(1500); cutNetwork(); }
await olderSent();
await newerChange();
if (outage) { await sleep(1500); restoreNetwork(); }
const newer = await until('newer submission', () => sent.slice(before).filter((entry) => entry.method === 'PATCH')[1]);
const older = sent.slice(before).find((entry) => entry.method === 'PATCH');
await until('both requests over', () => older.outcome !== 'waiting' && newer.outcome !== 'waiting', 20000);
if (behindHop) await until('held request delivered', () => history.length >= 3, 6000).catch(() => undefined);

// --- the network is fine from here on: does the record converge? ----------------------------------------------
const QUIET_MS = 15000; // send delay 2 s, request timeout 10 s
const count = sent.length;
log(`everything is answered; waiting ${QUIET_MS / 1000} s more in the running app`);
await sleep(QUIET_MS);
const atEnd = await record();
log(`submissions sent during the wait: ${sent.length - count}`);
log(`newest state the app sent : ${show(newer.body)} (answer: ${newer.outcome})`);
log(`server record             : ${show(atEnd)}`);
const other = await device();
const theirs = await readBoards(other);
log(`another player's screen   : ${JSON.stringify(theirs)}`);
if (scenario === 'name') {
  await page.getByLabel('Fermer les paramètres').last().click();
  log(`the player's own screen   : ${JSON.stringify(await readBoards(page))}`);
}

// --- what repairs it: only a new launch (or another ranked change) ---------------------------------------------
await page.reload();
await until('submission after relaunch', () => sent.length > count, 8000);
await sleep(700);
watching = false;
log(`after closing and reopening the app the record is ${same(await record(), newer.body) ? 'the newest again' : 'still old'}`);

const stale = same(atEnd, older.body) && !same(atEnd, newer.body) && newer.outcome === '200';
log(`RESULT ${stale ? 'OLDER SUBMISSION WON' : same(atEnd, newer.body) ? 'record is current' : 'unexpected'}`);
const seen = Object.entries(theirs).every(([field, row]) => row === `1. ${atEnd.name}, ${atEnd[field]}`);
if (!seen) log('the other screen does not match the server record');
await browser.close();
process.exit((scenario === 'control' || fixed ? same(atEnd, newer.body) : stale) && seen ? 0 : 1);
