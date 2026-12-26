// CR-D-32, Level 0: the unmodified web export in Chrome, driven only by clicks.
//   app -> TCP relay :18090 (LEADERBOARD_URL) -> origin :18091 (always sends a full valid answer)
// "stall": for the FIRST stars request only, the relay delivers the first TCP segment (1460 bytes:
// all headers + the start of the JSON) and then nothing more, connection left open. Every later
// request goes through untouched, i.e. the network is healthy again.
// usage: node test_bugCR-D-32_stalled_body.cjs <dist baseline> <dist fixed> <screenshot dir>
const http = require('http'), net = require('net'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const [distBase, distFixed, shots] = process.argv.slice(2);
const SEGMENT = 1460, OBSERVE_MS = 45_000; // 4.5 x the client's 10 s time limit
const T0 = Date.now();
const log = (who, msg) => console.log(`[${((Date.now() - T0) / 1000).toFixed(1).padStart(5)}s] ${who.padEnd(15)} ${msg}`);

const origin = http.createServer((req, res) => {
  const field = (new URL(req.url, 'http://x').searchParams.get('sort') || '-stars').slice(1);
  const items = Array.from({ length: 50 }, (_, i) => ({ id: `player${String(i).padStart(9, '0')}`, name: `Player ${i + 1}`, [field]: 500 - i }));
  const body = JSON.stringify({ items, page: 1, perPage: 50, totalItems: -1, totalPages: -1 });
  res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Content-Length': Buffer.byteLength(body), Connection: 'close' });
  res.end(body);
});
const stalledOnce = new Set();
const relay = net.createServer((client) => {
  let head = '', upstream = null;
  client.on('error', () => upstream && upstream.destroy());
  client.on('data', (chunk) => {
    if (upstream) return void upstream.write(chunk);
    head += chunk.toString('latin1');
    if (!head.includes('\r\n\r\n')) return;
    const who = (/scenario\/(\S+)/.exec(head) || [])[1] || '?';
    const target = head.split(' ')[1];
    let mode = 'pass';
    if (/sort=-stars/.test(target) && !stalledOnce.has(who)) {
      if (who.includes('stall')) mode = 'stall';
      if (who.includes('noheaders')) mode = 'noheaders';
      if (mode !== 'pass') stalledOnce.add(who);
    }
    let sent = 0;
    const budget = mode === 'pass' ? Infinity : mode === 'stall' ? SEGMENT : 0;
    upstream = net.connect(18091, '127.0.0.1', () => upstream.write(Buffer.from(head, 'latin1')));
    upstream.on('error', () => client.destroy());
    upstream.on('data', (d) => {
      const part = d.subarray(0, Math.max(0, budget - sent));
      if (part.length) { client.write(part); sent += part.length; }
    });
    upstream.on('end', () => {
      log(who, `relay: ${/sort=-(\w+)/.exec(target)?.[1]} request, mode=${mode}, ${sent} bytes delivered`);
      if (mode === 'pass') client.end();
    });
    client.on('close', () => { if (mode !== 'pass') log(who, 'relay: the client closed the held connection'); });
  });
});
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.wav': 'audio/wav', '.ico': 'image/x-icon' };
const serve = (dir) => http.createServer((req, res) => {
  const file = path.join(dir, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  const ok = file.startsWith(dir) && fs.existsSync(file) && fs.statSync(file).isFile();
  const f = ok ? file : path.join(dir, 'index.html');
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
const listen = (s, p) => new Promise((ok, bad) => s.once('error', bad).listen(p, '127.0.0.1', ok));

const TEXT = { loading: 'Chargement du classement…', slow: 'Le serveur met du temps à répondre…', error: 'Impossible de joindre le classement.' };
async function look(page) {
  const text = await page.locator('body').innerText();
  const state = Object.keys(TEXT).find((k) => text.includes(TEXT[k])) || (text.includes('Player 1') ? 'ready' : 'other');
  return { state, retry: text.includes('Réessayer'), rows: (text.match(/Player \d+/g) || []).length };
}
const same = (a, b) => a && a.state === b.state && a.retry === b.retry && a.rows === b.rows;

async function run(browser, who, port, { observe = 0, clock = false } = {}) {
  const ctx = await browser.newContext({ userAgent: `Mozilla/5.0 Chrome scenario/${who}`, viewport: { width: 412, height: 860 } });
  const page = await ctx.newPage();
  if (clock) await page.clock.install();
  page.on('response', (r) => r.url().includes(':18090') && log(who, `browser: response headers received, status ${r.status()}`));
  await page.goto(`http://127.0.0.1:${port}/`);
  if (clock) await page.clock.runFor(5000);
  // A first launch opens the tutorial: skip it, then open the leaderboard from the home screen.
  await page.getByText('Passer', { exact: true }).click({ timeout: 20_000 });
  if (clock) await page.clock.runFor(2000);
  await page.getByLabel('Ouvrir le classement').click({ timeout: 20_000 });
  if (clock) await page.clock.runFor(1000);
  const opened = Date.now(), seen = [];
  await page.evaluate(() => { window.__ticks = 0; setInterval(() => { window.__ticks += 1; }, 1000); });
  const note = async () => {
    const now = await look(page);
    if (!same(seen.at(-1), now)) { seen.push(now); log(who, `screen (+${((Date.now() - opened) / 1000).toFixed(1)}s): ${JSON.stringify(now)}`); }
    return now;
  };
  let last;
  if (clock) {
    await page.waitForTimeout(1500); await note();
    for (const step of ['00:06', '00:06', '10:00', '20:00']) { await page.clock.fastForward(step); await page.waitForTimeout(400); last = await note(); }
    log(who, `page clock moved on by 30 min 12 s: ${JSON.stringify(last)}`);
  } else {
    do { last = await note(); await page.waitForTimeout(250); } while (Date.now() - opened < observe || (!observe && !['ready', 'error'].includes(last.state) && Date.now() - opened < 25_000));
  }
  const out = { seen, last, waited: Date.now() - opened, ticks: await page.evaluate(() => window.__ticks) };
  if (observe) {
    // The same request, sent from the same page while the screen still waits.
    out.probe = await page.evaluate(async () => {
      const t = performance.now();
      const r = await fetch('http://127.0.0.1:18090/api/collections/scores/records?sort=-stars&perPage=50&skipTotal=1&fields=id,name,stars');
      return { items: (await r.json()).items.length, ms: Math.round(performance.now() - t) };
    });
    out.last = await look(page);
    log(who, `after ${(out.waited / 1000).toFixed(1)}s, page timer ticks ${out.ticks}; same GET from this page now: ${JSON.stringify(out.probe)}; screen: ${JSON.stringify(out.last)}`);
    await page.screenshot({ path: path.join(shots, `${who}.png`) });
    await page.getByRole('tab', { name: 'Niveaux' }).click();
    await page.waitForTimeout(1500);
    out.otherTab = await look(page);
    log(who, `player presses another tab: ${JSON.stringify(out.otherTab)}`);
  }
  if (out.last.retry) {
    await page.getByText('Réessayer').click();
    await page.waitForTimeout(1500);
    out.afterRetry = await look(page);
    log(who, `player presses Retry: ${JSON.stringify(out.afterRetry)}`);
  }
  await ctx.close();
  return out;
}

(async () => {
  await Promise.all([listen(origin, 18091), listen(relay, 18090), listen(serve(path.resolve(distBase)), 18100), listen(serve(path.resolve(distFixed)), 18101)]);
  const browser = await chromium.launch();
  log('browser', browser.version());
  const [stall, long, noheaders, healthy, fixedStall, fixedHealthy] = await Promise.all([
    run(browser, 'stall', 18100, { observe: OBSERVE_MS }),
    run(browser, 'stall-30min', 18100, { clock: true }),
    run(browser, 'noheaders', 18100),
    run(browser, 'healthy', 18100),
    run(browser, 'fixed-stall', 18101),
    run(browser, 'fixed-healthy', 18101),
  ]);
  await browser.close();
  const checks = [
    ['BUG  body stalled: still loading, no Retry, 45 s after opening', stall.last.state === 'slow' && !stall.last.retry && stall.waited >= OBSERVE_MS],
    ['BUG  ...it never reached error or ready', stall.seen.every((s) => ['loading', 'slow'].includes(s.state))],
    ['     ...while page timers ran and the same GET worked', stall.ticks >= 40 && stall.probe.items === 50],
    ['BUG  body stalled: still loading after 30 min of page clock', long.last.state === 'slow' && !long.last.retry],
    ['     another tab sends a new request and works', stall.otherTab.state === 'ready'],
    ['CTRL no headers: error with Retry at the 10 s limit', noheaders.last.state === 'error' && noheaders.last.retry && noheaders.waited > 9000 && noheaders.waited < 13_000],
    ['CTRL no headers: Retry then loads the board', noheaders.afterRetry?.state === 'ready'],
    ['CTRL healthy network: board shown', healthy.last.state === 'ready'],
    ['FIX  body stalled: error with Retry at the 10 s limit', fixedStall.last.state === 'error' && fixedStall.last.retry && fixedStall.waited > 9000 && fixedStall.waited < 13_000],
    ['FIX  body stalled: Retry then loads the board', fixedStall.afterRetry?.state === 'ready'],
    ['FIX  healthy network: board shown', fixedHealthy.last.state === 'ready'],
  ];
  console.log('');
  for (const [name, ok] of checks) console.log(`${ok ? 'yes' : 'NO '}  ${name}`);
  const ok = checks.every((c) => c[1]);
  console.log(ok ? '\nRESULT: bug triggered, controls and fix behave as expected' : '\nRESULT: NOT as claimed');
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
