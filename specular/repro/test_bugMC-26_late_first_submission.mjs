// MC-26: a first submission (the creating POST) that the server carries out late.
//
// Real parts: the unmodified web build of the app in Chromium, driven through its UI, and a stock
// PocketBase set up as docs/leaderboard-api.md says (one per scenario). Level 1, timing only: either
// a TCP relay stalls ONE connection for a while (as TCP does when it backs off after lost packets),
// or another process holds SQLite's write lock (a slow server; the network is then left alone).
// Nothing is dropped, reordered within a connection, rewritten or answered by the test.
//
// env: DIST (web build), PB_BIN (pocketbase), WORK (scratch directory)
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';

const { chromium } = createRequire('/opt/node22/lib/node_modules/playwright/')('playwright');
const { DIST, PB_BIN, WORK } = process.env;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise((done) => {
  const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)); });
});

function site() {
  const types = { '.html': 'text/html', '.js': 'text/javascript' };
  return new Promise((done) => {
    const server = http.createServer((req, res) => {
      let file = path.join(DIST, decodeURIComponent(req.url.split('?')[0]));
      if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST, 'index.html');
      res.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' });
      fs.createReadStream(file).pipe(res);
    }).listen(0, '127.0.0.1', () => done(server));
  });
}

async function pocketbase() {
  const dir = fs.mkdtempSync(path.join(WORK, 'data-'));
  const port = await freePort();
  const url = `http://127.0.0.1:${port}`;
  // Its own migrations folder too: by default PocketBase shares one between neighbouring data folders.
  const own = ['--dir', dir, '--migrationsDir', path.join(dir, 'migrations')];
  spawnSync(PB_BIN, ['superuser', 'upsert', 'admin@example.test', 'testpass1234', ...own]);
  const child = spawn(PB_BIN, ['serve', '--http', `127.0.0.1:${port}`, ...own], { stdio: 'ignore' });
  for (let i = 0; i < 100 && !(await fetch(`${url}/api/health`).catch(() => null))?.ok; i += 1) await sleep(100);
  const post = async (p, body, headers = {}) => (await fetch(url + p, {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) })).json();
  const { token } = await post('/api/collections/_superusers/auth-with-password', { identity: 'admin@example.test', password: 'testpass1234' });
  const fields = [['name', 'text'], ['day', 'text'], ...['stars', 'levels', 'tickets', 'dayTickets', 'rev'].map((n) => [n, 'number'])];
  const created = await post('/api/collections', { name: 'scores', type: 'base', listRule: '', viewRule: '', createRule: '',
    updateRule: '@request.body.rev > rev', deleteRule: null, fields: fields.map(([name, type]) => ({ name, type })) }, { Authorization: token });
  if (created.name !== 'scores') throw new Error(`the collection was not created: ${JSON.stringify(created)}`);
  const stored = async () => (await (await fetch(`${url}/api/collections/scores/records`)).json()).items
    .map(({ name, rev }) => `${name} (rev ${rev})`).join(', ') || 'no record';
  return { dir, port, stored, close: () => child.kill() };
}

/** The network: `oneWay` ms each way; the first connection that carries `stall.method` stops for `stall.ms`. */
function link(target, { oneWay = 0, stall }, note) {
  let stalled = !stall;
  return new Promise((done) => {
    const server = net.createServer({ allowHalfOpen: true }, (client) => {
      const upstream = net.connect({ port: target, host: '127.0.0.1', allowHalfOpen: true });
      const state = { heldUntil: 0, hungUp: false, current: null };
      const pump = (from, to, up) => {
        let queue = Promise.resolve();
        const forward = (deliver) => {
          const due = Date.now() + oneWay;
          queue = queue.then(async () => {
            for (let left; (left = Math.max(due, up ? state.heldUntil : 0) - Date.now()) > 0;) await sleep(left);
            deliver();
          });
        };
        from.on('data', (chunk) => {
          const text = chunk.toString('latin1');
          if (up && !stalled && text.startsWith(`${stall.method} `)) {
            stalled = true;
            state.heldUntil = Date.now() + stall.ms;
            note(`link: this ${stall.method}'s connection stalls for ${stall.ms / 1000} s; others work`);
          }
          forward(() => {
            const request = up && /^(GET|POST|PATCH) (\S+)/.exec(text);
            if (request) state.current = { method: request[1], list: request[2].includes('?'), text: '' };
            if (up && state.current) state.current.text += chunk.toString('utf8');
            const status = !up && /^HTTP\/1\.1 (\d+)/.exec(text);
            if (status && state.current && !state.current.list) {
              const name = /"name":"([^"]*)"/.exec(state.current.text)?.[1];
              note(`server answered ${state.current.method}${name === undefined ? '' : ` name="${name}"`} -> ${status[1]}${state.hungUp ? '  (the app had given up on it)' : ''}`);
            }
            if (status) state.current = null;
            if (!to.destroyed) to.write(chunk);
          });
        });
        from.on('end', () => { if (up) state.hungUp = true; forward(() => to.end()); });
        from.on('error', () => { if (up) state.hungUp = true; forward(() => to.end()); });
      };
      pump(client, upstream, true);
      pump(upstream, client, false);
    }).listen(0, '127.0.0.1', () => done(server));
  });
}

/** Holds SQLite's write lock like a slow writer or a backup: reads go on, writes wait. */
function lockWrites(dir) {
  const code = "import sqlite3,sys\nd=sqlite3.connect(sys.argv[1],isolation_level=None,timeout=5)\nd.execute('BEGIN IMMEDIATE')\nprint('locked',flush=True)\nsys.stdin.read()\nd.execute('ROLLBACK')";
  const child = spawn('python3', ['-I', '-c', code, path.join(dir, 'data.db')], { stdio: ['pipe', 'pipe', 'inherit'] });
  return new Promise((done) => child.stdout.once('data', () => done(() => child.stdin.end())));
}

async function openPage(context, base) {
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  await page.goto(base);
  return page;
}
async function openContext(browser) {
  const context = await browser.newContext({ viewport: { width: 420, height: 860 } });
  await context.clock.install({ time: new Date('2026-12-28T12:00:00') }); // runs in real time until it is moved forward
  return context;
}
async function typeName(page, name) {
  const input = page.getByLabel('Ton nom');
  await input.click();
  await input.fill(name);
  await input.press('Enter');
}
async function boardRows(page) {
  await page.getByLabel('Ouvrir le classement').click();
  await page.getByText('Personne pour l’instant').or(page.locator('[role=list]')).first().waitFor();
  return page.evaluate(() => [...document.querySelectorAll('[aria-label]')]
    .map((e) => e.getAttribute('aria-label')).filter((l) => /^\d+\. .+, \d+$/.test(l)));
}

async function run({ steps, lock, wanted, ...network }) {
  const out = [];
  let start = null;
  const note = (text) => { start ??= Date.now(); out.push(`  ${((Date.now() - start) / 1000).toFixed(1).padStart(5)}s ${text}`); };
  const pb = await pocketbase();
  const wire = await link(pb.port, network, note);
  const web = await site();
  const base = `http://127.0.0.1:${web.address().port}/`;
  const browser = await chromium.launch({ args: [`--host-resolver-rules=MAP 127.0.0.1:18090 127.0.0.1:${wire.address().port}`] });
  try {
    const context = await openContext(browser);
    let page = await openPage(context, base);
    let sent = 0;
    const watch = () => page.on('request', (q) => { if (q.url().includes('/records') && q.method() !== 'OPTIONS') sent += 1; });
    watch();
    await page.getByLabel('Passer le tutoriel').click();
    await page.getByLabel('Configuration').click();
    const until = async (text, limit = 30_000) => {
      for (const end = Date.now() + limit; Date.now() < end; await sleep(50)) if (out.some((l) => l.includes(text))) return;
      throw new Error(`never saw: ${text}\n${out.join('\n')}`);
    };
    const reload = async () => { await page.close(); page = await openPage(context, base); watch(); note('player: closed and reopened the app'); };
    await steps({
      name: async (name) => { await typeName(page, name); note(`player: ${name ? `name = "${name}"` : 'cleared the name'}`); },
      until, reload, sleep, note, lock: () => lockWrites(pb.dir),
    });
    note(`stored: ${await pb.stored()}`);

    // Does anything repair it? One more hour with the app open, ten minutes at a time (the longest retry delay).
    await page.evaluate(() => { window.__beats = 0; const beat = () => { window.__beats += 1; setTimeout(beat, 1000); }; beat(); });
    const before = sent;
    for (let i = 0; i < 6; i += 1) { await context.clock.fastForward(600_000); await sleep(400); }
    note(`app open 1 h more (its clock moved on, ${await page.evaluate(() => window.__beats)} timer beats): ${sent - before} requests sent; stored: ${await pb.stored()}`);
    const left = await pb.stored();

    const other = await openPage(await openContext(browser), base);
    await other.getByLabel('Passer le tutoriel').click();
    const seen = await boardRows(other);
    await reload();
    await sleep(3500 + 10 * (network.oneWay ?? 0)); // 2 s of debounce, then a GET, a preflight and a write over the same link
    const relaunched = await pb.stored();
    const own = await boardRows(page);
    note(`another player's board: ${JSON.stringify(seen)}; the player's own board: ${JSON.stringify(own)}`);
    note(`after closing and reopening the app: ${relaunched}`);
    const wrong = !wanted.test(left);
    return { wrong, repaired: wrong && wanted.test(relaunched), out };
  } finally {
    await browser.close(); wire.close(); web.close(); pb.close();
  }
}

const REMOVED = /^(-  ?\(rev \d+\)|no record)$/;
const LOU = /^Lou \(/;
const scenarios = [
  { id: 'B1', title: 'name cleared, stalled POST (path b, the counterexample)', bug: true, wanted: REMOVED, stall: { method: 'POST', ms: 18_000 },
    steps: async (p) => { await p.name('Ann'); await p.until('stalls'); await p.sleep(3000); await p.name(''); await p.until('(the app had given up'); } },
  { id: 'B2', title: 'name cleared, healthy network, server too busy to write (path b)', bug: true, wanted: REMOVED,
    steps: async (p) => { const unlock = await p.lock(); await p.name('Ann'); await p.until('GET -> 404'); p.note('server: a long write is under way, new writes wait'); await p.sleep(3000); await p.name(''); await p.sleep(11_000); unlock(); p.note('server: the long write is over'); await p.until('(the app had given up'); } },
  { id: 'B3', title: 'name cleared, app reopened, no timeout involved (restart path)', bug: true, wanted: REMOVED, stall: { method: 'POST', ms: 8000 },
    steps: async (p) => { await p.name('Ann'); await p.until('stalls'); await p.sleep(500); await p.name(''); await p.sleep(1000); await p.reload(); await p.until('(the app had given up'); } },
  { id: 'A1', title: 'name changed, stalled POST lands between the next GET and POST (path a)', bug: true, wanted: LOU, oneWay: 600, stall: { method: 'POST', ms: 10_000 },
    steps: async (p) => { await p.name('Ann'); await p.until('stalls'); await p.sleep(3000); await p.name('Lou'); await p.until('POST name="Lou"'); } },
  { id: 'L0', title: 'LEVEL 0 no delay: name, changed, cleared', bug: false, wanted: REMOVED,
    steps: async (p) => { await p.name('Ann'); await p.until('POST name="Ann" -> 200'); await p.name('Lou'); await p.until('PATCH name="Lou" -> 200'); await p.name(''); await p.until('PATCH name="-" -> 200'); } },
  { id: 'C1', title: 'CONTROL same stall as B1, but on an update (it has a revision)', bug: false, wanted: REMOVED, stall: { method: 'PATCH', ms: 18_000 },
    steps: async (p) => { await p.name('Ann'); await p.until('POST name="Ann" -> 200'); await p.name('Lou'); await p.until('stalls'); await p.sleep(3000); await p.name(''); await p.until('(the app had given up'); } },
];
const only = process.argv.slice(2);
const results = await Promise.all(scenarios.filter((s) => !only.length || only.includes(s.id)).map(async (s, i) => {
  await sleep(i * 700);
  return run(s).then((r) => ({ ...s, ...r }), (e) => ({ ...s, error: String(e.stack ?? e).slice(0, 2500) }));
}));
let ok = true;
for (const r of results) {
  if (r.error) { ok = false; console.log(`${r.id} ${r.title}: ERROR ${r.error}\n`); continue; }
  console.log(`${r.id} ${r.title}: ${r.wrong ? `WRONG RECORD, ${r.repaired ? 'repaired only by reopening the app' : 'not repaired by reopening the app'}` : 'correct'}\n${r.out.join('\n')}\n`);
  if (r.wrong !== r.bug) ok = false;
}
console.log(ok ? 'RESULT: BUG REPRODUCED (every bug run ends wrong, both controls end right)' : 'RESULT: NOT AS EXPECTED');
process.exit(ok ? 0 : 1);
