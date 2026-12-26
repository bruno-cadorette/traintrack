/**
 * CR-D-9: after a save is moved to another copy of the game, merely opening
 * the first copy replaces the newer leaderboard record with its older totals.
 *
 * Level 0 (black box). The unmodified web build runs in Chromium against an
 * unmodified PocketBase set up as docs/leaderboard-api.md says. Copy A and
 * copy B are the same build on two web origins in two separate browser
 * profiles, so each keeps its own save; a third profile is another player.
 * Everything is done with clicks, drags and typing. localStorage and the
 * record list are only read, to report what happened.
 *
 * Usage: see test_bugCR-D-9_run.sh (needs its own network namespace).
 * MODE=bug (default) | control (copy A is never opened again)
 *     | fixed (same steps as bug, on a build with test_bugCR-D-9_fix.patch)
 */
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, rmSync, mkdirSync } from 'node:fs';
import { extname, join } from 'node:path';
import { createRequire } from 'node:module';

const { DIST, POCKETBASE, ROUTES, WORK, PLAYWRIGHT, MODE = 'bug', SHOTS } = process.env;
const { chromium } = createRequire(import.meta.url)(PLAYWRIGHT);
const routes = JSON.parse(readFileSync(ROUTES, 'utf8'));
const API = 'http://127.0.0.1:18090';
const T0 = Date.now();
const log = (...args) => console.log(`[${((Date.now() - T0) / 1000).toFixed(1).padStart(6)}s]`, ...args);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const failures = [];
const check = (label, ok) => {
  log(`${ok ? 'YES' : 'NO '}  ${label}`);
  if (!ok) failures.push(label);
};

// ---------------------------------------------------------------- servers
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.ico': 'image/x-icon', '.png': 'image/png', '.wav': 'audio/wav', '.ttf': 'font/ttf' };
function serve(port) {
  return new Promise((resolve) => {
    const server = createServer((request, response) => {
      const path = decodeURIComponent(new URL(request.url, 'http://x').pathname);
      let file = join(DIST, path);
      if (!existsSync(file) || statSync(file).isDirectory()) file = join(DIST, 'index.html');
      response.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
      response.end(readFileSync(file));
    }).listen(port, '127.0.0.1', () => resolve(server));
  });
}

async function startPocketBase() {
  const dir = join(WORK, `pb_data_${MODE}`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const admin = ['superuser', 'upsert', 'admin@example.test', 'local-test-only', `--dir=${dir}`];
  const made = spawnSync(POCKETBASE, admin, { encoding: 'utf8' });
  if (made.status !== 0) throw new Error(made.stderr || made.stdout);
  const child = spawn(POCKETBASE, ['serve', '--http=127.0.0.1:18090', `--dir=${dir}`], { stdio: 'ignore' });
  for (let attempt = 0; ; attempt += 1) {
    try {
      if ((await fetch(`${API}/api/health`)).ok) break;
    } catch {
      if (attempt > 60) throw new Error('PocketBase did not start');
    }
    await sleep(250);
  }
  const auth = await (
    await fetch(`${API}/api/collections/_superusers/auth-with-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identity: 'admin@example.test', password: 'local-test-only' }),
    })
  ).json();
  // The collection and rules of docs/leaderboard-api.md.
  const created = await fetch(`${API}/api/collections`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: auth.token },
    body: JSON.stringify({
      name: 'scores',
      type: 'base',
      listRule: '',
      viewRule: '',
      createRule: '',
      updateRule: '',
      deleteRule: null,
      fields: [
        { name: 'name', type: 'text', min: 1, max: 16, required: true },
        { name: 'day', type: 'text' },
        ...['stars', 'levels', 'tickets', 'dayTickets'].map((name) => ({ name, type: 'number' })),
      ],
    }),
  });
  if (!created.ok) throw new Error(`collection: ${created.status} ${await created.text()}`);
  return child;
}

/** The records as stored on the server, read directly. */
async function records() {
  const body = await (await fetch(`${API}/api/collections/scores/records?perPage=50&sort=id`)).json();
  return Object.fromEntries(
    body.items.map(({ id, name, stars, levels, tickets, dayTickets }) => [id, { name, stars, levels, tickets, dayTickets }]),
  );
}
const show = (record) => (record ? JSON.stringify(record) : 'none');

// ------------------------------------------------------------------ player
class Copy {
  constructor(browser, label, port) {
    Object.assign(this, { browser, label, port, writes: [] });
  }

  async open() {
    this.context ??= await this.browser.newContext({ viewport: { width: 430, height: 932 }, reducedMotion: 'reduce' });
    this.page = await this.context.newPage();
    this.page.setDefaultTimeout(8000);
    this.openedAt = Date.now();
    this.page.on('request', (request) => {
      if (request.url().startsWith(API) && ['PATCH', 'POST'].includes(request.method())) {
        const { stars, levels, tickets, dayTickets } = JSON.parse(request.postData());
        const after = ((Date.now() - this.openedAt) / 1000).toFixed(1);
        this.writes.push({ at: Date.now(), stars });
        log(`     ${this.label} sends ${request.method()} ${new URL(request.url()).pathname.split('/').pop()} ${JSON.stringify({ stars, levels, tickets, dayTickets })} (${after} s after launch)`);
      }
    });
    this.page.on('pageerror', (error) => log(`     ${this.label} page error: ${error.message}`));
    await this.page.goto(`http://127.0.0.1:${this.port}/`);
  }

  async close() {
    await this.page.close();
    this.page = null;
  }

  button(name, options = {}) {
    return this.page.getByRole('button', { name, ...options }).filter({ visible: true }).last();
  }

  /** First launch: leave the tutorial, pick English and a leaderboard name. */
  async setUp(name) {
    await this.button('Passer le tutoriel').click();
    await this.button('Configuration').click();
    await this.button('English', { exact: true }).click();
    const field = this.page.getByLabel('Your name').filter({ visible: true }).last();
    await field.fill(name);
    await field.press('Enter');
    await this.button('Close settings').click();
  }

  /** Wins the given campaign levels by drawing their route on the board. */
  async win(levels) {
    await this.button('Play campaign').click();
    for (const [position, level] of levels.entries()) {
      const { rows, columns, route } = routes[level - 1];
      if (position === 0) await this.button(new RegExp(`^Level ${level}, `)).click();
      else await this.button('Next level').click();
      await this.page.getByText(`LEVEL ${level}`, { exact: true }).filter({ visible: true }).last().waitFor();
      const center = async (axis, index) => {
        const box = await this.page.getByTestId(`${axis}-clue-${index}`).filter({ visible: true }).last().boundingBox();
        return axis === 'row' ? box.y + box.height / 2 : box.x + box.width / 2;
      };
      const ys = [];
      const xs = [];
      for (let row = 0; row < rows; row += 1) ys.push(await center('row', row));
      for (let column = 0; column < columns; column += 1) xs.push(await center('column', column));
      const [first, ...rest] = route;
      await this.page.mouse.move(xs[first[1]], ys[first[0]]);
      await this.page.mouse.down();
      for (const [row, column] of rest) await this.page.mouse.move(xs[column], ys[row], { steps: 3 });
      await this.page.mouse.up();
      await this.page.getByLabel(/stars?/i).filter({ visible: true }).last().waitFor();
      await this.button('Back to campaign').waitFor();
    }
    // The map opens on top of the finished game: map, game, first map, home.
    await this.button('Back to campaign').click();
    await this.button('Back to menu').click();
    await this.button('Back to previous screen').click();
    await this.button('Back to menu').click();
    await this.button('Play campaign').waitFor();
  }

  async exportCode() {
    await this.button('Settings').click();
    await this.button('Export', { exact: true }).click();
    const code = await this.page.getByLabel('Save code').filter({ visible: true }).last().inputValue();
    await this.button('Close settings').click();
    return code;
  }

  async importCode(code) {
    await this.button('Settings').click();
    await this.button('Import', { exact: true }).click();
    await this.page.getByLabel('Save code').filter({ visible: true }).last().fill(code);
    await this.button('Import this code').click();
    await this.button('Replace', { exact: true }).click();
    await this.page.getByText('Game imported!').waitFor();
    await this.button('Close settings').click();
  }

  /** What the player reads on the leaderboard screen. */
  async readBoard(shot) {
    await this.button('Open the leaderboard').click();
    const row = this.page.getByLabel(/^\d+\. .+, \d+$/).filter({ visible: true });
    await row.first().waitFor();
    const rows = await row.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('aria-label')));
    if (SHOTS) await this.page.screenshot({ path: join(SHOTS, `crd9_${MODE}_${shot}.png`) });
    await this.button('Back to menu').click();
    return rows;
  }

  async recordId() {
    return await this.page.evaluate(() => {
      for (const key of Object.keys(localStorage)) {
        const id = /"playerId":"([a-z0-9]+)"/.exec(localStorage.getItem(key) ?? '')?.[1];
        if (id) return id.slice(0, 15);
      }
      return null;
    });
  }
}

/** Longer than the 2 s send delay, for a write to go out and be stored. */
const settle = () => sleep(3500);

// ---------------------------------------------------------------- scenario
const servers = [await serve(8101), await serve(8102), await serve(8103)];
const pocketbase = await startPocketBase();
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
let exitCode = 2;
try {
  log(`MODE=${MODE}; three browser profiles, one real PocketBase`);
  const a = new Copy(browser, 'copy A', 8101);
  const b = new Copy(browser, 'copy B', 8102);
  const other = new Copy(browser, 'other player', 8103);

  log('--- Sam, another player, wins levels 1 to 4; Alex wins level 1 on copy A');
  log('    and, as a separate game started earlier, levels 1 and 2 on copy B');
  await Promise.all(
    [[other, 'Sam', [1, 2, 3, 4]], [a, 'Alex', [1]], [b, 'Alex', [1, 2]]].map(async ([copy, name, levels]) => {
      await copy.open();
      await copy.setUp(name);
      await copy.win(levels);
    }),
  );
  await settle();
  const shared = await a.recordId();
  const former = await b.recordId();
  log(`     copy A's record ${shared}: ${show((await records())[shared])}`);
  log(`     copy B's own record ${former}: ${show((await records())[former])}`);

  log('--- Alex exports on copy A, closes it, and imports the code on copy B');
  const code = await a.exportCode();
  await a.close();
  await b.importCode(code);
  await settle();
  check('copy B now uses the same record as copy A', (await b.recordId()) === shared);

  log('--- Alex plays on copy B: wins levels 2 to 6');
  await b.win([2, 3, 4, 5, 6]);
  await settle();
  const newer = (await records())[shared];
  log(`     shared record ${shared}: ${show(newer)}`);
  const before = await other.readBoard('1_before');
  log(`     Sam's leaderboard screen: ${JSON.stringify(before)}`);

  const writesOfB = b.writes.length;
  if (MODE === 'control') {
    log('--- Control: copy A stays closed for the same time');
    await sleep(5000);
  } else {
    log('--- Alex opens copy A and touches nothing');
    await a.open();
    await sleep(5000);
  }
  const after = (await records())[shared];
  log(`     shared record ${shared}: ${show(after)}`);
  const seen = await other.readBoard('2_after');
  log(`     Sam's leaderboard screen: ${JSON.stringify(seen)}`);

  log('--- Copy B stays open for 20 s; Alex reads the leaderboard there');
  await sleep(20000);
  const own = await b.readBoard('3_copy_B');
  log(`     copy B's leaderboard screen: ${JSON.stringify(own)}`);
  const late = (await records())[shared];
  const idleWrites = b.writes.length - writesOfB;
  log(`     shared record ${shared}: ${show(late)}; copy B sent ${idleWrites} update(s) since`);

  let healed = null;
  let again = null;
  if (MODE !== 'control') {
    log('--- Is it repaired? Alex restarts copy B, then opens copy A once more');
    await b.close();
    await b.open();
    await sleep(5000);
    healed = (await records())[shared];
    log(`     after copy B restarts: ${show(healed)}`);
    await a.close();
    await a.open();
    await sleep(5000);
    again = (await records())[shared];
    log(`     after copy A opens again: ${show(again)}`);
  }
  const final = await records();
  log(`     all records: ${JSON.stringify(final)}`);

  log('=== Findings');
  if (MODE === 'control') {
    check('without opening copy A the record keeps the newer totals', late.stars === newer.stars);
  } else if (MODE === 'fixed') {
    check('with the patch, opening copy A keeps the newer totals', [after, late, healed, again].every((record) => record.stars === newer.stars && record.tickets === newer.tickets && record.dayTickets === newer.dayTickets));
  } else {
    check(`opening copy A lowered the record: ${newer.stars} -> ${after.stars} stars, ${newer.tickets} -> ${after.tickets} tickets`, after.stars < newer.stars && after.tickets < newer.tickets);
    check('another player sees the lower total and a lower rank for Alex', seen.some((row) => row.endsWith(`Alex, ${after.stars}`)) && !seen.some((row) => row.endsWith(`Alex, ${newer.stars}`)));
    check('copy B still shows the newer total as its own row', own.some((row) => row.includes('(you)') && row.endsWith(`, ${newer.stars}`)));
    check('copy B, left open, sent nothing and the record stayed low', idleWrites === 0 && late.stars === after.stars);
    check('restarting copy B repairs the record', healed.stars === newer.stars);
    check('opening copy A lowers it again', again.stars === after.stars);
  }
  check("copy B's former record is still on the board, unowned", final[former] !== undefined);
  exitCode = failures.length ? 1 : 0;
  log(failures.length ? `NOT AS CLAIMED: ${failures.join(' | ')}` : { bug: 'BUG TRIGGERED', control: 'CONTROL OK', fixed: 'FIX OK' }[MODE]);
} catch (error) {
  log('harness error:', error.stack);
  for (const [index, context] of browser.contexts().entries())
    for (const page of context.pages()) if (SHOTS) await page.screenshot({ path: join(SHOTS, `crd9_${MODE}_error_${index}.png`) });
} finally {
  await browser.close();
  pocketbase.kill('SIGKILL');
  servers.forEach((server) => server.close());
}
process.exit(exitCode);
