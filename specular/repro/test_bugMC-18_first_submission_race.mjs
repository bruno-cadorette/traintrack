// MC-18: two overlapping FIRST score submissions leave the older values on the server.
//
// Real parts: the unmodified web build of the app in Chromium, driven only through its UI, and a
// stock PocketBase set up as docs/leaderboard-api.md says. The only aid (Level 1, timing) is a TCP
// relay between them that delays bytes like a slow or briefly dead link. It never drops, reorders
// or rewrites anything. Level 0 is the same test with no delay.
//
// env: DIST (app build), DIST_SERIAL (control build, submissions wait for each other), PB (PocketBase URL)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';

const { chromium } = createRequire('/opt/node22/lib/node_modules/playwright/')('playwright');
const { DIST, DIST_SERIAL, PB } = process.env;
const RECORDS = `${PB}/api/collections/scores/records`;
const WATCH_MS = 30_000; // 15 x SEND_DELAY_MS (2 s), 3 x TIMEOUT_MS (10 s)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function serve(root) {
  const types = { '.html': 'text/html', '.js': 'text/javascript' };
  return new Promise((done) => {
    const server = http.createServer((req, res) => {
      let file = path.join(root, decodeURIComponent(req.url.split('?')[0]));
      if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(root, 'index.html');
      res.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' });
      fs.createReadStream(file).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => done(server));
  });
}

/**
 * One link: `oneWay` ms each way, and `stall` ms during which nothing passes once the first save is sent.
 * Each direction is a single first-in-first-out queue over all connections, so requests always reach the
 * server in the order they were sent.
 */
function link({ oneWay = 0, stall = 0 }) {
  const log = [];
  let deadUntil = 0;
  let stalled = false;
  let t0 = null;
  const target = new URL(PB);
  const at = () => ((Date.now() - (t0 ?? Date.now())) / 1000).toFixed(2).padStart(5);
  const describe = (text) => {
    const m = /^(PATCH|POST) \S+/.exec(text);
    if (!m) return null;
    const body = text.slice(text.indexOf('\r\n\r\n') + 4);
    try { const b = JSON.parse(body); return { method: m[1], name: b.name, tickets: b.tickets, dayTickets: b.dayTickets, day: b.day }; }
    catch { return { method: m[1] }; }
  };
  const queue = { up: Promise.resolve(), down: Promise.resolve() };
  return new Promise((done) => {
    const server = net.createServer((client) => {
      const upstream = net.connect(+target.port, target.hostname);
      let current = null;
      const pump = (from, to, way, onRelease) => {
        from.on('data', (chunk) => {
          const arrived = Date.now();
          const text = chunk.toString('latin1');
          if (from === client && /^(OPTIONS|PATCH|POST) /.test(text)) {
            t0 ??= arrived;
            if (stall && !stalled) { stalled = true; deadUntil = arrived + stall; }
          }
          queue[way] = queue[way].then(async () => {
            const due = Math.max(arrived, deadUntil) + oneWay;
            if (due > Date.now()) await sleep(due - Date.now());
            onRelease(chunk);
            if (!to.destroyed) to.write(chunk);
          });
        });
        from.on('end', () => { queue[way] = queue[way].then(() => { to.end(); }); });
        from.on('error', () => to.destroy());
      };
      pump(client, upstream, 'up', (chunk) => {
        const req = describe(chunk.toString('utf8'));
        if (req) { current = { ...req, t: at() }; log.push(current); }
      });
      pump(upstream, client, 'down', (chunk) => {
        const m = /^HTTP\/1\.1 (\d+)/.exec(chunk.toString('latin1'));
        if (m && current) { current.status = +m[1]; current = null; }
      });
    });
    server.listen(0, '127.0.0.1', () => done({ port: server.address().port, log, close: () => server.close() }));
  });
}

const stored = async (names) => {
  const { items } = await (await fetch(`${RECORDS}?perPage=200`)).json();
  return items.find((r) => names.includes(r.name)) ?? null;
};

async function openApp(browser, base, tomorrow) {
  const context = await browser.newContext({ viewport: { width: 420, height: 860 } });
  return { context, page: await openPage(context, base, tomorrow) };
}
async function openPage(context, base, time) {
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  if (time) await page.clock.install({ time });
  await page.goto(base);
  return page;
}
const skipTutorial = (page) => page.getByLabel('Passer le tutoriel').click();
async function typeName(page, name) {
  const input = page.getByLabel('Ton nom');
  await input.click();
  await input.fill(name);
  await input.press('Enter');
}
const boardRows = (page) => page.evaluate(() =>
  [...document.querySelectorAll('[aria-label]')].map((e) => e.getAttribute('aria-label')).filter((l) => /^\d+\. .+, \d+$/.test(l)));

/** Waits for the board's answer (the list replaces the loading text), however slow the link is. */
async function boardLoaded(page) {
  await page.waitForTimeout(300);
  await page.locator('[aria-label]').filter({ hasText: /\d/ }).and(page.locator('[role=list] [aria-label]')).first().waitFor();
}

/** What another player reads on a board of their own app. */
async function otherPlayerSees(browser, base, tab, names) {
  const { context, page } = await openApp(browser, base);
  await skipTutorial(page);
  await page.getByLabel('Ouvrir le classement').click();
  await page.getByRole('tab', { name: tab }).click();
  await boardLoaded(page);
  const rows = (await boardRows(page)).filter((r) => names.some((n) => r.includes(`${n},`)));
  await context.close();
  if (rows.length !== 1) throw new Error(`the other player's board has ${rows.length} rows for ${names}`);
  return rows;
}

async function run({ id, kind = 'name', gap = 3000, watch = 0, after, dist = DIST, ...net }) {
  const out = [];
  const names = kind === 'name' ? [`Ana${id}`, `Anna${id}`] : [`Lou${id}`];
  const wire = await link(net);
  const site = await serve(dist);
  const base = `http://127.0.0.1:${site.address().port}/`;
  const browser = await chromium.launch({ args: [`--host-resolver-rules=MAP 127.0.0.1:18090 127.0.0.1:${wire.port}`] });
  try {
    const { context, page } = await openApp(browser, base);
    // The app's latest submission is the last PATCH it SENT, whatever order the server saw.
    const submitted = [];
    page.on('request', (q) => { if (q.method() === 'PATCH') submitted.push(JSON.parse(q.postData())); });
    await skipTutorial(page);
    if (kind === 'name') {
      await page.getByLabel('Configuration').click();
      await typeName(page, names[0]);
      await sleep(gap);
      await typeName(page, names[1]);
    } else {
      // Level 1, played with the hint button up to the last move; then the name; then the last move.
      await page.getByLabel(/^Niveau 1,/).or(page.getByLabel('Jouer la campagne')).first().click();
      await page.getByLabel(/^Niveau 1,/).click();
      const hint = page.getByRole('button', { name: 'Indice', exact: true });
      for (let i = 0; i < LAST_HINT - 1; i += 1) { await hint.click(); await sleep(60); }
      await page.getByLabel('Paramètres').or(page.getByLabel('Configuration')).last().click();
      await typeName(page, names[0]);
      const saved = Date.now();
      await page.getByLabel('Fermer les paramètres').click();
      await sleep(Math.max(0, gap - (Date.now() - saved)));
      await hint.click();
    }
    // Let both submissions finish: debounce 2 s, the link, then up to four answers.
    const quiet = 2500 + (net.stall ?? 0) + 10 * (net.oneWay ?? 0);
    await sleep(quiet);
    const newest = submitted.at(-1);
    if (submitted.length !== 2 || (kind === 'name' ? newest.name !== names[1] : !(newest.tickets > submitted[0].tickets))) {
      throw new Error(`unexpected submissions ${JSON.stringify(submitted)}`);
    }
    const record = await stored(names);
    const stale = record.name !== newest.name || record.tickets !== newest.tickets;
    out.push(...wire.log.map((r) => `    ${r.t}s server got ${r.method.padEnd(5)} name=${r.name} tickets=${r.tickets} today=${r.dayTickets} -> ${r.status}`));
    out.push(`    stored: name=${record.name} tickets=${record.tickets} today=${record.dayTickets} | the app's latest: name=${newest.name} tickets=${newest.tickets} today=${newest.dayTickets}`);

    if (watch && stale) {
      const sent = wire.log.length;
      await page.evaluate(() => { window.__beats = 0; setInterval(() => { window.__beats += 1; }, 500); });
      const seen = [];
      for (let i = 0; i < 3; i += 1) {
        await sleep(watch / 3);
        const r = await stored(names);
        seen.push(`+${((i + 1) * watch) / 3000}s ${r.name}/${r.tickets}`);
      }
      out.push(`    app left open and online ${watch / 1000}s: stored ${seen.join(', ')}; app timers ran (${await page.evaluate(() => window.__beats)} beats), new saves sent: ${wire.log.length - sent}`);
      if (kind === 'name') {
        await page.getByLabel('Fermer les paramètres').click();
        await page.getByLabel('Ouvrir le classement').click();
        await boardLoaded(page);
        out.push(`    the player's own app shows : ${JSON.stringify((await boardRows(page)).filter((r) => names.some((n) => r.includes(`${n} (`))))}`);
        out.push(`    another player's app shows : ${JSON.stringify(await otherPlayerSees(browser, base, 'Billets', names))}`);
      } else {
        out.push(`    another player's app, "today" board: ${JSON.stringify(await otherPlayerSees(browser, base, 'Aujourd’hui', names))}`);
      }
      if (after === 'relaunch') {
        await page.close();
        await openPage(context, base);
        await sleep(4500);
        const r = await stored(names);
        out.push(`    after closing and reopening the app: stored name=${r.name} tickets=${r.tickets}`);
      }
      if (after === 'nextDay') {
        const today = newest.day;
        await page.close();
        const morning = new Date(`${today}T08:00:00`); morning.setDate(morning.getDate() + 1);
        await openPage(context, base, morning);
        await sleep(4500);
        const r = await stored(names);
        const accepted = wire.log.filter((x) => x.day === today && x.status === 200).map((x) => x.dayTickets);
        out.push(`    opened again the next morning: stored day=${r.day} tickets=${r.tickets} today=${r.dayTickets}`);
        out.push(`    every value the server ever accepted for ${today}: ${JSON.stringify(accepted)}; earned that day: ${newest.dayTickets}`);
      }
    }
    return { id, stale, out };
  } finally {
    await browser.close(); wire.close(); site.close();
  }
}

/** How many hints solve level 1 (the hint always makes one move). */
async function countHints() {
  const site = await serve(DIST);
  const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP 127.0.0.1:18090 127.0.0.1:9'] });
  try {
    const { page } = await openApp(browser, `http://127.0.0.1:${site.address().port}/`);
    await skipTutorial(page);
    await page.getByLabel('Jouer la campagne').click();
    await page.getByLabel(/^Niveau 1,/).click();
    const hint = page.getByRole('button', { name: 'Indice', exact: true });
    for (let n = 1; n <= 30; n += 1) {
      await hint.click();
      await sleep(80);
      const done = await page.evaluate(() => (Object.values(localStorage).join('')).includes('"completedCampaignIds":["'));
      if (done) return n;
    }
    throw new Error('level 1 not solved by hints');
  } finally { await browser.close(); site.close(); }
}

const LAST_HINT = await countHints();
console.log(`level 1 is solved by ${LAST_HINT} taps on the hint button\n`);

const scenarios = [
  { id: 1, title: 'MAIN name fixed 3 s later, round trip 1500 ms, app left open', oneWay: 750, watch: WATCH_MS, after: 'relaunch', expect: true },
  { id: 2, title: 'MAIN level solved 3 s after choosing a name, round trip 1500 ms', kind: 'level', oneWay: 750, watch: WATCH_MS, after: 'nextDay', expect: true },
  { id: 3, title: 'LEVEL 0 name, no delay', expect: false },
  { id: 4, title: 'LEVEL 0 level solved, no delay', kind: 'level', expect: false },
  { id: 5, title: 'round trip 400 ms', oneWay: 200 },
  { id: 6, title: 'round trip 800 ms', oneWay: 400 },
  { id: 7, title: 'round trip 1200 ms', oneWay: 600 },
  { id: 8, title: 'round trip 2000 ms', oneWay: 1000 },
  { id: 9, title: 'link dead for 5 s, then no delay (name)', stall: 5000 },
  { id: 10, title: 'link dead for 5 s, then no delay (level)', kind: 'level', stall: 5000 },
  { id: 11, title: 'repeat of #1 without the wait', oneWay: 750 },
  { id: 12, title: 'CONTROL BUILD submissions wait for each other, same as #1', oneWay: 750, dist: DIST_SERIAL, expect: false },
  { id: 13, title: 'CONTROL BUILD submissions wait for each other, same as #2', kind: 'level', oneWay: 750, dist: DIST_SERIAL, expect: false },
];
const queue = [...scenarios];
const results = [];
await Promise.all(Array.from({ length: 7 }, async () => {
  while (queue.length) {
    const s = queue.shift();
    results.push(await run(s).then((r) => ({ ...s, ...r }), (e) => ({ ...s, error: String(e.stack ?? e).slice(0, 600) })));
  }
}));
results.sort((a, b) => a.id - b.id);
let ok = true;
for (const r of results) {
  if (r.error) { ok = false; console.log(`#${r.id} ${r.title}: ERROR ${r.error}\n`); continue; }
  console.log(`#${r.id} ${r.title}: ${r.stale ? 'STALE RECORD' : 'converged'}\n${r.out.join('\n')}\n`);
  if (r.expect !== undefined && r.stale !== r.expect) ok = false;
}
console.log(ok ? 'RESULT: BUG REPRODUCED (both MAIN runs stale, every control converged)' : 'RESULT: NOT AS EXPECTED');
process.exit(ok ? 0 : 1);
