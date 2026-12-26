/**
 * MC-11, level 0 on the web export: how long is the menu visible while the save
 * loads, and can real mouse input change a setting in that time?
 * Usage: node test_bugMC-11_browser.mjs <web export dir> <chrome>
 * No help of any kind: real Chrome, real localStorage, trusted input events.
 */
import { spawn } from 'node:child_process';
import { createReadStream, existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';

const [dist, chrome] = process.argv.slice(2);
const KEY = '@traintrack/progress-v2';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hardStop = setTimeout(() => { console.error('TIMEOUT'); process.exit(3); }, 75000);

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.ico': 'image/x-icon', '.png': 'image/png', '.wav': 'audio/wav' };
const web = createServer((req, res) => {
  const path = join(dist, normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  const file = existsSync(path) && statSync(path).isFile() ? path : join(dist, 'index.html');
  res.setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream');
  createReadStream(file).pipe(res);
});
await new Promise((r) => web.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${web.address().port}/`;

const profile = mkdtempSync(join(tmpdir(), 'mc11-chrome-'));
const browser = spawn(chrome, ['--headless=new', '--no-sandbox', '--no-proxy-server', '--remote-debugging-port=0',
  '--window-size=420,1000', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const port = await new Promise((resolve) => {
  let err = '';
  browser.stderr.on('data', (d) => { err += d; const m = err.match(/ws:\/\/127\.0\.0\.1:(\d+)/); if (m) resolve(m[1]); });
});
const target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => { ws.onopen = r; });
let id = 0; const waiting = new Map();
ws.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.id) { waiting.get(m.id)(m); waiting.delete(m.id); } };
const cdp = (method, params = {}) => new Promise((resolve, reject) => {
  id += 1; waiting.set(id, (m) => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result)));
  ws.send(JSON.stringify({ id, method, params }));
});
const js = async (expression) => {
  const { result, exceptionDetails } = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
};
const until = async (expression) => {
  for (let i = 0; i < 2000; i += 1) { const v = await js(expression).catch(() => null); if (v) return v; await sleep(3); }
  throw new Error(`never true: ${expression}`);
};
const centre = (sel) => `(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'nearest' });
  const r = e.getBoundingClientRect(); return r.width ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null; })()`;
const click = async ({ x, y }) => {
  for (const type of ['mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
};

await cdp('Page.enable');
await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
  const m = window.__m = { frames: 0 };
  const get = Storage.prototype.getItem;
  Storage.prototype.getItem = function (k) { if (k === '${KEY}' && m.read === undefined) m.read = performance.now(); return get.call(this, k); };
  const look = () => {
    const play = document.querySelector('[aria-label="Jouer la campagne"]');
    if (!play) return;
    m.menu ??= performance.now();
    if (play.getAttribute('aria-disabled') === 'true') { m.sawLoading = true; }
    else if (m.ready === undefined) { m.ready = performance.now(); m.framesAtReady = m.frames; }
  };
  new MutationObserver(look).observe(document, { childList: true, subtree: true, attributes: true });
  const frame = () => { if (m.menu !== undefined && m.ready === undefined) m.frames += 1; requestAnimationFrame(frame); };
  requestAnimationFrame(frame);
  addEventListener('pointerdown', () => { (m.taps ??= []).push({ t: performance.now(), loading: m.ready === undefined }); }, true);
})()` });

// First launch: the app writes its own save (tutorial opened, player id).
await cdp('Page.navigate', { url });
await until(`(localStorage.getItem('${KEY}') || '').includes('"tutorialSeen":true')`);
await sleep(300);

let failed = false;
for (const rate of [1, 6, 20]) {
  await cdp('Emulation.setCPUThrottlingRate', { rate });
  const widths = []; let early = 0; let lost = 0; let sawLoading = 0; let frames = 0;
  const runs = rate === 20 ? 4 : 8;
  for (let run = 0; run < runs; run += 1) {
    const before = await js(`JSON.parse(localStorage.getItem('${KEY}')).settings.soundEnabled`);
    await cdp('Page.navigate', { url });
    // As soon as the button exists it is clicked, faster than any player.
    await click(await until(centre('[aria-label="Configuration"]')));
    await click(await until(centre('[role="switch"][aria-label="Effets sonores"]')));
    await sleep(400);
    const m = await js('window.__m');
    const after = await js(`JSON.parse(localStorage.getItem('${KEY}')).settings.soundEnabled`);
    widths.push(m.ready - m.menu);
    sawLoading += m.sawLoading ? 1 : 0; frames = Math.max(frames, m.framesAtReady);
    early += (m.taps ?? []).filter((t) => t.loading).length;
    if (after === before) lost += 1;
  }
  widths.sort((a, b) => a - b);
  console.log(`CPU ${String(rate).padStart(2)}x slower, ${runs} launches: loading menu in the page ${sawLoading}/${runs}, for ${widths[0].toFixed(1)} to ${widths.at(-1).toFixed(1)} ms`
    + ` (at most ${frames} frame(s)); clicks that arrived while loading: ${early}; changes lost: ${lost}`);
  failed ||= lost > 0;
}
console.log(failed ? 'RESULT: a change was lost on the web' : 'RESULT: no change lost on the web at level 0');
browser.kill(); web.close(); ws.close(); clearTimeout(hardStop);
await sleep(300);
rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
process.exit(0);
