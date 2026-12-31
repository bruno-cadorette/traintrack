/**
 * MC-17 end to end: the exported web app in Chrome, two players, nothing mocked.
 *   node test_bugMC-17_browser.mjs <web export folder>     (start it with test_bugMC-17_run.sh browser)
 *
 * Ann solves today's puzzle while her browser is offline for a few seconds. The one
 * request the app makes fails. The network comes back; nothing is sent again, and Lou
 * keeps seeing Ann with 0 tickets while Ann's own screen shows her real total.
 * Exit code 0: the wrong outcome happened.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';

const web = process.argv[2];
const APP = 'http://127.0.0.1:18092';
const COLLECTION = '/api/collections/scores/records';
const QUIET_MS = 90_000; // 45 x the 2 s send delay, 9 x the 10 s request timeout
const shots = process.env.SHOTS ?? join(import.meta.dirname, '..', 'confirmation', 'MC-17', 'shots');
mkdirSync(shots, { recursive: true });
const started = Date.now();
const say = (text) => console.log(`${((Date.now() - started) / 1000).toFixed(1).padStart(6)} s  ${text}`);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// --- the leaderboard server: PocketBase's records API, always up --------------------------------
const records = new Map();
const saves = [];
const board = http.createServer(async (request, response) => {
  let text = '';
  for await (const chunk of request) text += chunk;
  const url = new URL(request.url, 'http://server');
  const reply = (status, body) => {
    if (request.method === 'PATCH' || request.method === 'POST') {
      saves.push({ at: Date.now(), name: JSON.parse(text).name, status });
      say(`server: ${request.method} ${text} -> ${status}`);
    }
    response.writeHead(status, {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'content-type',
      'Access-Control-Allow-Methods': 'GET, POST, PATCH',
    });
    response.end(body === undefined ? '' : JSON.stringify(body));
  };
  if (request.method === 'OPTIONS') return reply(204);
  if (request.method === 'GET') {
    const day = /day='([^']+)'/.exec(url.searchParams.get('filter') ?? '')?.[1];
    const items = [...records].map(([id, fields]) => ({ id, ...fields }));
    return reply(200, { items: items.filter((item) => !day || item.day === day) });
  }
  const { id: newId, ...fields } = JSON.parse(text);
  const id = request.method === 'PATCH' ? url.pathname.slice(COLLECTION.length + 1) : newId;
  if (request.method === 'PATCH' && !records.has(id)) return reply(404, {});
  records.set(id, { ...records.get(id), ...fields });
  return reply(200, records.get(id));
});
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.wav': 'audio/wav', '.ico': 'image/x-icon' };
const files = http.createServer((request, response) => {
  const { pathname } = new URL(request.url, APP);
  const path = join(web, normalize(pathname));
  const file = extname(pathname) && existsSync(path) ? path : join(web, 'index.html');
  response.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
  response.end(readFileSync(file));
});
await Promise.all([
  new Promise((resolve) => board.listen(18090, '127.0.0.1', resolve)),
  new Promise((resolve) => files.listen(18092, '127.0.0.1', resolve)),
]);

// --- Chrome --------------------------------------------------------------------------------------
const profile = mkdtempSync(join(tmpdir(), 'mc17-chrome-'));
const chrome = spawn('google-chrome', [
  '--headless=new', '--no-sandbox', '--no-first-run', '--mute-audio', '--disable-gpu', '--remote-debugging-port=0',
  '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding',
  `--user-data-dir=${profile}`, 'about:blank',
], { stdio: 'ignore' });
const portFile = join(profile, 'DevToolsActivePort');
for (let i = 0; i < 100 && !existsSync(portFile); i += 1) await sleep(200);
await sleep(200);
const [port, path] = readFileSync(portFile, 'utf8').trim().split('\n');
const socket = new WebSocket(`ws://127.0.0.1:${port}${path}`);
await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
let nextId = 1;
const waiting = new Map();
const listeners = [];
socket.onmessage = ({ data }) => {
  const message = JSON.parse(data);
  if (message.id) {
    const { resolve, reject } = waiting.get(message.id);
    waiting.delete(message.id);
    if (message.error) reject(new Error(message.error.message)); else resolve(message.result);
  } else listeners.forEach((listen) => listen(message));
};
const cdp = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  const id = nextId++;
  waiting.set(id, { resolve, reject });
  socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
});

/** One player: a browser profile of their own, driven by mouse and keyboard. */
async function player(who) {
  const { browserContextId } = await cdp('Target.createBrowserContext');
  const { targetId } = await cdp('Target.createTarget', { url: 'about:blank', browserContextId, width: 420, height: 900 });
  const { sessionId } = await cdp('Target.attachToTarget', { targetId, flatten: true });
  const send = (method, params) => cdp(method, params, sessionId);
  await send('Page.enable');
  await send('Network.enable');
  const failed = [];
  const urls = new Map();
  listeners.push((message) => {
    if (message.sessionId !== sessionId) return;
    if (message.method === 'Network.requestWillBeSent') urls.set(message.params.requestId, message.params.request);
    if (message.method === 'Network.loadingFailed') {
      const request = urls.get(message.params.requestId);
      if (request?.url.includes(COLLECTION)) {
        failed.push(request.method);
        say(`${who}'s browser: ${request.method} ${request.postData ?? ''} failed, ${message.params.errorText}`);
      }
    }
  });
  const run = async (expression) => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  /** Centre of the topmost visible element with this label or text. */
  const find = (label) => run(`(() => {
    const label = ${JSON.stringify(label)};
    const all = [...document.querySelectorAll('[aria-label], [role], div, span')].filter((el) =>
      el.getAttribute('aria-label') === label || (el.childElementCount === 0 && el.textContent === label));
    for (const el of all.reverse()) {
      el.scrollIntoView({ block: 'center' });
      const { x, y, width, height } = el.getBoundingClientRect();
      const at = [x + width / 2, y + height / 2];
      const top = document.elementFromPoint(...at);
      if (width && top && (el.contains(top) || top.contains(el))) return at;
    }
    return null;
  })()`);
  const tap = async (label, tries = 40) => {
    for (let i = 0; i < tries; i += 1) {
      const at = await find(label);
      if (at) {
        const mouse = { x: at[0], y: at[1], button: 'left', clickCount: 1 };
        await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...mouse });
        await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...mouse });
        await sleep(60);
        return;
      }
      await sleep(250);
    }
    await shot(`stuck-${who}`);
    throw new Error(`${who}: nothing on screen reads "${label}"`);
  };
  const shot = async (name) => {
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(shots, `${name}.png`), Buffer.from(data, 'base64'));
  };
  const document = () => run(`JSON.parse(localStorage.getItem('@traintrack/progress-v2') ?? 'null')`);
  /** Cuts this player's connection: requests fail, navigator.onLine and the `online` event follow. */
  const offline = (on) => send('Network.emulateNetworkConditions', { offline: on, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  const open = async () => { await send('Page.navigate', { url: APP }); await sleep(2500); };
  const enter = async (label, text) => {
    await tap(label);
    await send('Input.insertText', { text });
    for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: type === 'keyDown' ? '\r' : undefined });
    await sleep(300);
  };
  const rows = () => run(`[...document.querySelectorAll('[aria-label]')].map((el) => el.getAttribute('aria-label')).filter((label) => /^\\d+\\. /.test(label))`);
  /** Home > trophy > Today, and what the board reads. */
  const todayBoard = async (name) => {
    await tap('Ouvrir le classement');
    await tap('Aujourd’hui');
    await sleep(1500);
    await shot(name);
    const seen = await rows();
    say(`${who} opens the Today board and reads: ${seen.join(' | ')}`);
    return seen;
  };
  return { who, run, tap, shot, document, offline, open, enter, todayBoard, failed };
}

/** First visit: skip the tutorial, choose a name; the app creates the record. */
async function join_(name) {
  const someone = await player(name);
  await someone.open();
  await someone.tap('Passer le tutoriel');
  await sleep(800);
  await someone.tap('Configuration');
  await someone.enter('Ton nom', name);
  await someone.tap('Fermer les paramètres');
  await sleep(4000);
  assert.ok([...records.values()].some((record) => record.name === name), `${name} has a record`);
  return someone;
}
const ticketsOf = (rows, name) => Number(rows.find((row) => row.includes(`. ${name}`))?.split(', ').pop());

let code = 1;
try {
  const ann = await join_('Ann');
  const lou = await join_('Lou');
  const today = [...records.values()][0].day;

  await ann.tap('Puzzle du jour');
  await sleep(1500);
  await ann.run(`window.onlineEvents = 0; addEventListener('online', () => { window.onlineEvents += 1; }); true`);
  assert.equal(await ann.run('navigator.onLine'), true);
  await ann.offline(true);
  say(`Ann goes offline (navigator.onLine = ${await ann.run('navigator.onLine')})`);
  const savesBefore = saves.length;
  for (let taps = 0; taps < 300 && !(await ann.document()).completedDaily[today]; taps += 1) await ann.tap('Indice');
  assert.ok((await ann.document()).completedDaily[today]);
  say('Ann solves the daily puzzle; it is saved on her device');
  await sleep(4000);
  await ann.offline(false);
  const online = Date.now();
  await sleep(500);
  const events = await ann.run('window.onlineEvents');
  say(`Ann is online again (navigator.onLine = ${await ann.run('navigator.onLine')}, "online" events: ${events}); failed so far: ${ann.failed.join(', ')}`);
  assert.equal(events, 1);
  assert.equal(await ann.run('navigator.onLine'), true);
  assert.equal(ann.failed.length, 1);

  // The page keeps running: its own timer ticks through the quiet time.
  await ann.run('window.ticks = 0; setInterval(() => { window.ticks += 1; }, 1000); true');
  await sleep(QUIET_MS);
  const quiet = Math.round((Date.now() - online) / 1000);
  say(`${quiet} s later: ${saves.length - savesBefore} saves reached the server, page timers ran ${await ann.run('window.ticks')} times`);
  assert.equal(saves.length, savesBefore);
  const mine = await (async () => { await ann.tap('Retour au menu'); await sleep(1000); return ann.todayBoard('1-ann-sees'); })();
  await sleep(5000);
  const theirs = await lou.todayBoard('2-lou-sees');
  assert.equal(saves.length, savesBefore, 'Ann reaching the server did not send her record');
  assert.ok(ticketsOf(mine, 'Ann') > 0);
  assert.equal(ticketsOf(theirs, 'Ann'), 0);

  // Control: the record is only wrong because nothing sent it.
  await ann.open();
  say('control: Ann reloads the page');
  await sleep(4000);
  assert.equal(saves.length, savesBefore + 1);
  await lou.tap('Retour au menu');
  await sleep(1000);
  assert.equal(ticketsOf(await lou.todayBoard('3-lou-after-reload'), 'Ann'), ticketsOf(mine, 'Ann'));
  say(`REPRODUCED: with a working network, Ann's ${ticketsOf(mine, 'Ann')} tickets were missing from the board until she reloaded`);
  code = 0;
} catch (error) {
  console.error(error);
} finally {
  socket.close();
  chrome.kill('SIGKILL');
  await sleep(300);
  rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
  process.exit(code);
}
