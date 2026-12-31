/**
 * MC-13: today's tickets start over when the local date goes back over midnight.
 *
 * Black box, on the unmodified web export in Chrome. Everything the player does is
 * a click or a drag. The only thing emulated is the device: its clock and its time
 * zone. The leaderboard server is a stand-in with PocketBase's PATCH/POST/list
 * behaviour (docs/leaderboard-api.md); no request leaves the machine.
 *
 * Usage: node test_bugMC-13_clock_back.mjs <export dir> <routes.json> [screenshot dir]
 */
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE ?? '/opt/node22/lib/node_modules/playwright');

const [exportDir, routesFile, shotDir] = process.argv.slice(2);
const routes = JSON.parse(readFileSync(routesFile, 'utf8'));
const DAY = '2026-11-06';
const TOKYO = 'Asia/Tokyo';
const LA = 'America/Los_Angeles';

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.wav': 'audio/wav', '.ico': 'image/x-icon' };
const site = http.createServer((request, response) => {
  const file = path.join(exportDir, decodeURIComponent(new URL(request.url, 'http://x').pathname));
  const target = existsSync(file) && statSync(file).isFile() ? file : path.join(exportDir, 'index.html');
  response.writeHead(200, { 'Content-Type': TYPES[path.extname(target)] ?? 'application/octet-stream' });
  createReadStream(target).pipe(response);
});
await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${site.address().port}/`;

const watchdog = setTimeout(() => {
  console.log('gave up after 80 s');
  process.exit(2);
}, 80_000);
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });

/** PocketBase's records API for the `scores` collection. */
function makeServer() {
  const records = new Map();
  const log = [];
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' };
  const handle = async (route) => {
    const request = route.request();
    const target = new URL(request.url());
    const answer = (status, body) => route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });
    const id = target.pathname.split('/records/')[1];
    switch (request.method()) {
      case 'OPTIONS':
        return route.fulfill({ status: 204, headers: cors });
      case 'PATCH': {
        if (!records.has(id)) return answer(404, {});
        records.set(id, { ...records.get(id), ...request.postDataJSON() });
        log.push(records.get(id));
        return answer(200, records.get(id));
      }
      case 'POST': {
        const body = request.postDataJSON();
        records.set(body.id, body);
        log.push(body);
        return answer(200, body);
      }
      default: {
        const day = /day='([^']+)'/.exec(target.searchParams.get('filter') ?? '')?.[1];
        const items = [...records.values()].filter((record) => !day || record.day === day);
        return answer(200, { page: 1, perPage: 50, items });
      }
    }
  };
  return { records, log, handle, lines: [] };
}

/** Starts the app on a device: its saved data, its time zone and its clock. */
async function launch(server, { storageState, timezoneId, at }) {
  const context = await browser.newContext({ storageState, timezoneId, locale: 'en-US', reducedMotion: 'reduce', viewport: { width: 430, height: 930 } });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', (error) => server.lines.push(`  page error: ${error.message}`));
  await page.route('http://127.0.0.1:18090/**', server.handle);
  await page.route('https://**', (route) => route.abort());
  await page.clock.install({ time: new Date(at) });
  await page.goto(url);
  await page.getByRole('button', { name: /^(Puzzle du jour|Daily puzzle)$/ }).waitFor({ state: 'attached' });
  return { context, page };
}
const localTime = (page) =>
  page.evaluate(() => {
    const d = new Date();
    const two = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
  });
const button = (page, name) => page.getByRole('button', { name, exact: true }).filter({ visible: true }).last();
const settle = async (page) => {
  // Lets effects run, jumps past SEND_DELAY_MS, then leaves time for the write and the request.
  await page.waitForTimeout(300);
  await page.clock.fastForward(4000);
  await page.waitForTimeout(400);
};
const saved = (page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('@traintrack/progress-v2') ?? '{}').ticketDay);

async function firstRun(page, name) {
  // A new player gets the tutorial first, then picks a name in the settings.
  await button(page, /^(Passer le tutoriel|Skip the tutorial|Skip tutorial)$/).click();
  await page.waitForTimeout(500);
  await button(page, /^(Configuration|Settings)$/).click();
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'English' }).or(page.getByRole('radio', { name: 'English' })).or(page.getByText('English', { exact: true })).first().click();
  const field = page.getByPlaceholder('e.g. Station master');
  await field.fill(name);
  await field.press('Enter');
  await button(page, 'Close settings').click();
  await page.waitForTimeout(500);
}

async function draw(page, date) {
  const cell = (at) => page.getByRole('button', { name: new RegExp(`^row ${at.row + 1}, column ${at.column + 1}(,|$)`, 'i') }).filter({ visible: true }).last();
  const centre = async (at) => {
    const box = await cell(at).boundingBox();
    return [box.x + box.width / 2, box.y + box.height / 2];
  };
  const points = [];
  for (const at of routes[date].solution) points.push(await centre(at));
  await page.mouse.move(...points[0]);
  await page.mouse.down();
  for (const point of points.slice(1)) await page.mouse.move(...point, { steps: 6 });
  await page.mouse.up();
}

async function solveDaily(page) {
  await button(page, 'Daily puzzle').click();
  await page.waitForTimeout(700);
  await draw(page, DAY);
  // The train runs to the exit, then the summary opens.
  const summary = button(page, 'Share my time');
  for (let i = 0; i < 30 && !(await summary.count()); i += 1) {
    await page.clock.fastForward(1000);
    await page.waitForTimeout(100);
  }
  if (!(await summary.count())) {
    if (shotDir) await page.screenshot({ path: path.join(shotDir, 'not-solved.png') });
    throw new Error('the daily puzzle was not solved');
  }
  await button(page, 'Back to menu').click();
  await page.waitForTimeout(500);
}

async function changeASetting(page) {
  await button(page, 'Settings').click();
  await page.waitForTimeout(500);
  await page.getByRole('switch', { name: /sound effects/i }).click();
  await button(page, 'Close settings').click();
  await page.waitForTimeout(500);
}

/** What the Today tab of the leaderboard shows. */
async function todayBoard(page, shot) {
  await button(page, 'Open the leaderboard').click();
  await page.waitForTimeout(500);
  await page.getByRole('tab', { name: 'Today' }).click();
  await page.waitForTimeout(500);
  await page.waitForTimeout(300);
  const mine = await page.getByText(/^You: \d+$/).filter({ visible: true }).innerText();
  const rows = await page.locator('[role=list] [aria-label]').evaluateAll((all) => all.map((row) => row.getAttribute('aria-label')));
  if (shotDir) await page.screenshot({ path: path.join(shotDir, `${shot}.png`) });
  await button(page, 'Back to menu').click();
  await page.waitForTimeout(500);
  return { mine: Number(mine.slice(5)), rows };
}

/** One flight's lines are printed together, since the flights run side by side. */
const say = (server, ...text) => server.lines.push(text.join(' '));
const report = async (page, server, label) => {
  const record = [...server.records.values()].find(({ name }) => name === 'Alice');
  say(server, `  ${label}: device ${await localTime(page)}, saved ticketDay ${JSON.stringify(await saved(page))}, server ${record ? `day ${record.day} dayTickets ${record.dayTickets} tickets ${record.tickets}` : 'no record'}`);
  return record;
};

/** The flight: Friday evening in Tokyo, then Friday afternoon in Los Angeles. */
async function flight({ title, afterMidnight, restart }) {
  const server = makeServer();
  say(server, `\n### ${title}`);
  let { context, page } = await launch(server, { timezoneId: restart ? TOKYO : undefined, at: '2026-11-06T11:00:00Z' });
  let cdp;
  const moveTo = async (timezoneId, at) => {
    if (restart) {
      const storageState = await context.storageState();
      await context.close();
      ({ context, page } = await launch(server, { storageState, timezoneId, at }));
    } else {
      await cdp.send('Emulation.setTimezoneOverride', { timezoneId: '' });
      await cdp.send('Emulation.setTimezoneOverride', { timezoneId });
      await page.clock.setSystemTime(new Date(at));
    }
    await settle(page);
  };
  if (!restart) {
    cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setTimezoneOverride', { timezoneId: TOKYO });
  }
  await firstRun(page, 'Alice');
  await settle(page);
  await solveDaily(page);
  await settle(page);
  const before = await report(page, server, 'Tokyo, daily puzzle solved ');
  const boardBefore = await todayBoard(page, `before-${afterMidnight}-${restart}`);
  say(server, '  Today board:', JSON.stringify(boardBefore));

  if (afterMidnight) {
    await moveTo(TOKYO, '2026-11-06T15:10:00Z');
    if (!restart) {
      await changeASetting(page);
      await settle(page);
    }
    await report(page, server, `Tokyo, after midnight, ${restart ? 'app opened' : 'setting changed'}`);
  }

  await moveTo(LA, '2026-11-07T01:00:00Z');
  const boardAfter = await todayBoard(page, `landed-${afterMidnight}-${restart}`);
  await settle(page);
  const after = await report(page, server, 'Los Angeles, same Friday    ');
  say(server, '  Today board:', JSON.stringify(boardAfter));

  // Any later change keeps the loss: the first start count is gone from the save.
  await changeASetting(page);
  await settle(page);
  const storageState = await context.storageState();
  await context.close();
  ({ context, page } = await launch(server, { storageState, timezoneId: LA, at: '2026-11-07T05:00:00Z' }));
  await settle(page);
  await changeASetting(page);
  await settle(page);
  const later = await report(page, server, 'Los Angeles, 21:00, restarted');
  await context.close();

  // Another player in Los Angeles looks at Friday's board.
  ({ context, page } = await launch(server, { timezoneId: LA, at: '2026-11-07T05:05:00Z' }));
  await firstRun(page, 'Bob');
  const bob = await todayBoard(page, `other-player-${afterMidnight}-${restart}`);
  say(server, `  Bob's Today board (${await localTime(page)}):`, JSON.stringify(bob.rows));
  await context.close();
  return { before, after, later, boardBefore, boardAfter, bob, lines: server.lines };
}

let failed = false;
const check = (ok, text) => {
  failed ||= !ok;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`);
};
try {
  const [control, opened, live] = await Promise.all([
    flight({ title: 'Control: the app stays closed between midnight and landing', afterMidnight: false, restart: true }),
    flight({ title: 'Bug, app restarted: it is opened once after midnight', afterMidnight: true, restart: true }),
    flight({ title: 'Bug, app left open: one setting changed after midnight (counterexample order)', afterMidnight: true, restart: false }),
  ]);
  for (const run of [control, opened, live]) console.log(run.lines.join('\n'));

  console.log('\n### Checks');
  const won = control.before.dayTickets;
  check(won > 0 && control.before.day === DAY, `Friday's tickets reach the board: ${won}`);
  check(control.later.day === DAY && control.later.dayTickets === won, `control: Friday still has ${won} after the flight (got ${control.later.dayTickets})`);
  for (const [name, run] of [['restarted', opened], ['left open', live]]) {
    check(run.before.dayTickets === won, `${name}: Friday had ${won} before midnight (got ${run.before.dayTickets})`);
    check(run.later.tickets === run.before.tickets, `${name}: the total never changed (${run.before.tickets} -> ${run.later.tickets})`);
    check(run.boardAfter.mine === 0, `${name}: BUG the player's own Today total for the same Friday is ${run.boardAfter.mine}, expected ${won}`);
    check(run.later.day === DAY && run.later.dayTickets === 0, `${name}: BUG the server record for ${run.later.day} stays at ${run.later.dayTickets}, expected ${won}`);
    check(run.bob.rows.some((row) => /Alice, 0$/.test(row)), `${name}: BUG another player sees ${JSON.stringify(run.bob.rows.find((row) => /Alice/.test(row)))}`);
  }
  console.log(failed ? '\nMC-13 NOT reproduced as described' : '\nMC-13 REPRODUCED');
} finally {
  clearTimeout(watchdog);
  await browser.close();
  site.close();
}
process.exit(failed ? 1 : 0);
