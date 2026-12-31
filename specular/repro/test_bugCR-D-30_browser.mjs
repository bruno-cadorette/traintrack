// CR-D-30 end to end: the unmodified web build in real Chrome, with a local
// PocketBase-like stub on 127.0.0.1:18090. The read of the saved progress fails
// for a real reason: Chrome's own "block all cookies" setting, which makes
// window.localStorage throw. No code, storage or network call is mocked.
// Usage: node test_bugCR-D-30_browser.mjs <web export dir> <work dir>
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, normalize } from 'node:path';

const [dist, work] = process.argv.slice(2);
const { chromium } = createRequire('/opt/node-tools/node_modules/')('playwright-core');
const NAME = 'Casey';
const KEY = '@traintrack/progress-v2';
const records = new Map();
const log = (...args) => console.log(...args);

createServer(async (req, res) => {
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': '*',
    'Access-Control-Allow-Headers': '*',
    'Content-Type': 'application/json',
  };
  let body = '';
  for await (const chunk of req) body += chunk;
  const send = (status, value) => {
    if (req.method === 'PATCH' || req.method === 'POST') log(`  ${req.method} ${req.url} -> ${status} ${body}`);
    res.writeHead(status, cors).end(JSON.stringify(value));
  };
  if (req.method === 'OPTIONS') return res.writeHead(204, cors).end();
  if (req.method === 'PATCH') {
    const id = req.url.split('/').pop();
    if (!records.has(id)) return send(404, {});
    records.set(id, { ...records.get(id), ...JSON.parse(body) });
    return send(200, {});
  }
  if (req.method === 'POST') {
    const row = JSON.parse(body);
    if (records.has(row.id)) return send(400, {});
    records.set(row.id, row);
    return send(200, {});
  }
  send(200, { items: [...records.values()] });
}).listen(18090, '127.0.0.1');

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.wav': 'audio/wav', '.ico': 'image/x-icon' };
createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
  try {
    const file = path === '/' ? '/index.html' : path;
    const data = readFileSync(join(dist, file));
    res.writeHead(200, { 'Content-Type': TYPES[file.slice(file.lastIndexOf('.'))] ?? 'application/octet-stream' }).end(data);
  } catch {
    res.writeHead(404).end();
  }
}).listen(18091, '127.0.0.1');
const APP = 'http://127.0.0.1:18091/';

const profile = join(work, 'profile');
rmSync(profile, { recursive: true, force: true });
mkdirSync(join(profile, 'Default'), { recursive: true });

function setCookies(blocked) {
  const file = join(profile, 'Default', 'Preferences');
  let prefs = {};
  try { prefs = JSON.parse(readFileSync(file, 'utf8')); } catch { /* first run */ }
  prefs.profile ??= {};
  prefs.profile.default_content_setting_values ??= {};
  prefs.profile.default_content_setting_values.cookies = blocked ? 2 : 1;
  writeFileSync(file, JSON.stringify(prefs));
}

const readSave = (page) =>
  page.evaluate((key) => {
    try { return window.localStorage.getItem(key); } catch (error) { return `${error.name}: ${error.message}`; }
  }, KEY);

async function launch(label, { blocked = false, seed } = {}) {
  setCookies(blocked);
  const context = await chromium.launchPersistentContext(profile, {
    executablePath: '/usr/bin/google-chrome',
    headless: true,
    args: ['--no-sandbox', '--no-proxy-server'],
    viewport: { width: 420, height: 860 },
  });
  const page = context.pages()[0] ?? (await context.newPage());
  if (seed) {
    await page.goto(`${APP}favicon.ico`);
    await page.evaluate(([key, value]) => window.localStorage.setItem(key, value), [KEY, seed]);
  }
  await page.goto(APP);
  log(`\n== ${label}`);
  await page.waitForTimeout(1200);
  const skip = page.getByLabel('Passer le tutoriel');
  if (await skip.isVisible().catch(() => false)) await skip.click();
  await page.waitForTimeout(400);
  const notice = page.getByText('La progression locale est indisponible pour le moment.');
  log(`  home shows "progress unavailable": ${await notice.first().isVisible().catch(() => false)}`);
  await page.getByLabel('Ouvrir le classement').click();
  const choose = page.getByText('Choisir mon nom');
  await page.waitForTimeout(700);
  const invited = await choose.isVisible();
  log(`  leaderboard invites to pick a name: ${invited}`);
  if (invited) {
    await choose.click();
    const field = page.getByLabel('Ton nom');
    await field.fill(NAME);
    await field.press('Enter');
  }
  await page.waitForTimeout(2600);
  const raw = await readSave(page);
  const save = raw?.startsWith('{') ? JSON.parse(raw) : null;
  log(`  localStorage: ${save ? `playerId=${save.playerId} name=${save.settings.playerName}` : raw}`);
  await page.goto(APP);
  await page.waitForTimeout(900);
  if (await skip.isVisible().catch(() => false)) await skip.click();
  await page.waitForTimeout(300);
  await page.getByLabel('Ouvrir le classement').click();
  await page.waitForTimeout(700);
  const rows = await page.locator(`[aria-label*="${NAME}"]`).evaluateAll((nodes) => nodes.map((node) => node.getAttribute('aria-label')));
  log(`  board rows: ${JSON.stringify(rows)}`);
  await page.screenshot({ path: join(work, `${label.split(' ')[1]}.png`) });
  await context.close();
  return save;
}

const seed = readFileSync(join(work, 'save.json'), 'utf8');
const first = await launch('launch 1 (storage works)', { seed });
await launch('launch 2 (cookies blocked)', { blocked: true });
await launch('launch 3 (cookies blocked)', { blocked: true });
const last = await launch('launch 4 (storage works again)');

const own = last.playerId.slice(0, 15);
log(`\nsame player id before and after: ${first.playerId === last.playerId}; own record: ${own}`);
log(`records on the server: ${records.size}`);
for (const row of records.values()) log(`  ${row.id === own ? 'own  ' : 'extra'} ${JSON.stringify(row)}`);
const failed = records.size !== 1;
log(failed ? 'FAIL: expected 1 record for this player' : 'PASS: 1 record for this player');
process.exit(failed ? 1 : 0);
