// MC-22: time since the last move is forgotten when a game is left.
//
// Level 0, black box: the real, unmodified web build in Chrome, driven only by clicks and mouse drags.
// Real time passes: no fake clock, no injected state, no source patch, no storage or timing fault.
//
// Usage: node test_bugMC-22_clock_forgets_study_time.mjs <worktree with node_modules and dist/web> [scenario,...]
// Exit code 1 = bug present (a recorded time is shorter than the time spent on the board), 0 = absent, 2 = test error.
import { createServer } from 'node:http';
import { createRequire, registerHooks } from 'node:module';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const app = process.argv[2];
const only = process.argv[3]?.split(',');
const SHOTS = process.env.SHOTS;
const { chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright');
const ts = createRequire(join(app, 'package.json'))('typescript');
const KEY = '@traintrack/progress-v2';

// --- The boards the app itself will serve today, and a stroke that solves each of them. ---
registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('.') && ctx.parentURL) {
      const base = fileURLToPath(new URL(spec, ctx.parentURL));
      if (existsSync(`${base}.ts`)) return next(pathToFileURL(`${base}.ts`).href, ctx);
    }
    return next(spec, ctx);
  },
  load(url, ctx, next) {
    if (!url.endsWith('.ts')) return next(url, ctx);
    const source = ts.transpileModule(readFileSync(fileURLToPath(url), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    return { format: 'module', source, shortCircuit: true };
  },
});
const src = (p) => import(pathToFileURL(join(app, 'src', p)).href);
const { getWeeklySelection, generateWeeklyPuzzleWithRoute } = await src('content/weekly.ts');
const { getDailySelectionForDate, getDailyPuzzle } = await src('content/daily.ts');
const { getPuzzleById } = await src('content/puzzles.ts');
const { CAMPAIGN_PUZZLE_IDS } = await src('content/campaign.ts');
const { findPuzzleSolutions } = await src('content/solutionValidator.ts');
const { getCampaignTargetMs } = await src('game/stars.ts');
const { getEarnedTickets } = await src('game/wallet.ts');

const solve = (p) => findPuzzleSolutions(p, undefined, 1)[0].map((s) => s.position);
const today = new Date();
const week = getWeeklySelection(today).week;
const date = getDailySelectionForDate(today).date;
const weekly = generateWeeklyPuzzleWithRoute(week);
const level = getPuzzleById(CAMPAIGN_PUZZLE_IDS[0]);
const TARGET = getCampaignTargetMs(level);
const BOARDS = {
  weekly: { button: 'Défi de la semaine', route: weekly.route, best: (d) => d.weeklyBestTimes[week] },
  daily: { button: 'Puzzle du jour', route: solve(getDailyPuzzle(today)), best: (d) => d.dailyBestTimes[date] },
  campaign: { route: solve(level), best: () => undefined },
};

// --- Static server for the real build. ---
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.ico': 'image/x-icon', '.png': 'image/png', '.wav': 'audio/wav', '.json': 'application/json' };
const dist = join(app, 'dist/web');
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
  const file = join(dist, path === '/' ? 'index.html' : path);
  if (!file.startsWith(dist) || !existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${server.address().port}`;

const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
const sec = (ms) => (ms === undefined || ms === null ? 'none' : `${(ms / 1000).toFixed(1)}s`);

/** One player: a fresh browser profile. `onBoard` is a stopwatch of the time a board was on screen. */
async function player(browser, name) {
  const context = await browser.newContext({ viewport: { width: 430, height: 932 }, locale: 'fr-CA', serviceWorkers: 'block' });
  const lines = [];
  const p = { name, context, sent: [], onBoard: 0, shownAt: null, log: (s) => lines.push(`    ${s}`), lines };
  // A stub stands for the leaderboard server; nothing leaves this machine.
  await context.route('**/*', (route) => {
    const url = route.request().url();
    if (url.startsWith(origin) || url.startsWith('data:') || url.startsWith('blob:')) return route.continue();
    if (url.startsWith('http://127.0.0.1:18090/')) {
      const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' };
      if (route.request().method() === 'PATCH') p.sent.push(route.request().postDataJSON());
      return route.fulfill({ status: 200, headers: cors, json: { items: [] } });
    }
    return route.abort();
  });
  const newTab = async () => {
    p.page = await context.newPage();
    p.page.on('pageerror', (e) => p.log(`PAGE ERROR ${e.message}`));
    await p.page.goto(origin);
  };
  const button = (label) => p.page.getByRole('button', { name: label }).filter({ visible: true }).last();
  Object.assign(p, {
    newTab,
    button,
    doc: async () => JSON.parse(await p.page.evaluate((k) => localStorage.getItem(k), KEY)),
    timer: async () => (await p.page.locator('[aria-label^="Temps écoulé"]').filter({ visible: true }).last().getAttribute('aria-label')).replace('Temps écoulé : ', ''),
    shot: async (n) => { if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await p.page.screenshot({ path: join(SHOTS, `${name}-${n}.png`) }); } },
    async start() {
      await newTab();
      await button('Passer le tutoriel').click(); // first launch opens the tutorial
      await button('Jouer la campagne').waitFor();
    },
    async open(mode) {
      if (mode === 'campaign') {
        await button('Jouer la campagne').click();
        await button(/^Niveau 1,/).click();
      } else {
        await button(BOARDS[mode].button).click();
      }
      await p.page.locator('[aria-label^="Temps écoulé"]').filter({ visible: true }).last().waitFor();
      p.shownAt = Date.now();
      // New ground is introduced by a dialog on first sight; the board's clock already runs behind it.
      await wait(0.6);
      const go = button('C’est parti !');
      while (await go.isVisible()) { await go.click(); await wait(0.6); }
    },
    async back(mode) {
      await button('Retour à l’écran précédent').click();
      p.onBoard += Date.now() - p.shownAt;
      p.shownAt = null;
      await button(mode === 'campaign' ? /^Niveau 1,/ : BOARDS[mode].button).waitFor();
      if (mode === 'campaign') { await button('Retour au menu').click(); await button('Jouer la campagne').waitFor(); }
    },
    async closeTab() { // the app is closed while the board is on screen
      p.onBoard += Date.now() - p.shownAt;
      p.shownAt = null;
      await p.page.close();
      await newTab();
      await button('Jouer la campagne').waitFor();
    },
    /** One mouse stroke over cells `from`..`to` of the solution. */
    async stroke(mode, from = 0, to = Infinity) {
      const clue = p.page.getByTestId('row-clue-0').filter({ visible: true }).last();
      const box = await clue.boundingBox();
      const at = ({ row, column }) => [box.x + box.width + (column + 0.5) * box.height, box.y + (row + 0.5) * box.height];
      const path = BOARDS[mode].route.slice(from, to).map(at);
      await p.page.mouse.move(...path[0]);
      await p.page.mouse.down();
      for (const point of path.slice(1)) await p.page.mouse.move(...point, { steps: 4 });
      await p.page.mouse.up();
    },
    /** Finishes the board and reads what the game says and stores. */
    async finish(mode, from = 0) {
      await p.stroke(mode, from);
      await p.page.waitForFunction(([k, m]) => {
        const d = JSON.parse(localStorage.getItem(k));
        return Object.keys({ weekly: d.weeklyBestTimes, daily: d.dailyBestTimes, campaign: d.campaignStars }[m]).length > 0;
      }, [KEY, mode], { timeout: 8000 });
      p.onBoard += Date.now() - p.shownAt;
      const text = mode === 'daily' ? p.page.getByText('Partager mon temps') : p.page.getByText(/^Temps : /);
      await text.filter({ visible: true }).last().waitFor({ timeout: 20000 });
      await wait(2);
      await p.shot('result');
      return p.doc();
    },
  });
  await p.start();
  return p;
}

// --- Scenarios. Each returns { spent, recorded } in ms, plus notes. ---
// Real thinking time per mode, just past what makes it matter: Express is "under 60 s", level 1's target is 47 s.
const STUDY = { weekly: 20, daily: 61, campaign: 50 };
async function play(p, mode, { firstMove = 0, leave, study = STUDY[mode], away = 0, setName = false }) {
  if (setName) {
    await p.button('Ouvrir le classement').click();
    await p.button('Choisir mon nom').click();
    await p.page.getByPlaceholder('Ex. : Chef de gare').fill('Test');
    await p.page.keyboard.press('Enter');
    await p.button('Fermer les paramètres').click();
    await p.button('Retour au menu').click();
    await p.button('Jouer la campagne').waitFor();
  }
  await p.open(mode);
  if (firstMove) { await p.stroke(mode, 0, firstMove); p.log(`first ${firstMove} cells drawn, saved draft: ${sec((await p.doc())[`${mode}Draft`]?.elapsedMs)} played`); }
  if (study) await wait(study);
  p.log(`timer on screen before leaving : ${await p.timer()}`);
  await p.shot('before-leaving');
  if (leave) {
    await (leave === 'close' ? p.closeTab() : p.back(mode));
    if (away) await wait(away);
    await p.open(mode);
    p.log(`timer on screen after reopening: ${await p.timer()}`);
    await p.shot('after-reopening');
  }
  const doc = await p.finish(mode, Math.max(0, firstMove - 1));
  return doc;
}

const S = {
  // Order of MC_var_s8_short_weekly_bfs.out: Open, Init, Tick, Back, Open, Init, solving Move.
  'weekly-control': [`weekly: study ${STUDY.weekly}s, solve (never left)`, 'weekly', {}],
  'weekly-back': [`weekly: study ${STUDY.weekly}s, BACK, reopen, solve`, 'weekly', { leave: 'back' }],
  'weekly-close': [`weekly: study ${STUDY.weekly}s, app CLOSED, reopen, solve`, 'weekly', { leave: 'close' }],
  'weekly-after-move': [`weekly: draw 6 cells, think ${STUDY.weekly}s, BACK, reopen, finish`, 'weekly', { leave: 'back', firstMove: 6 }],
  'daily-control': [`daily: study ${STUDY.daily}s, solve (never left)`, 'daily', { setName: true }],
  'daily-back': [`daily: study ${STUDY.daily}s, BACK, reopen, solve`, 'daily', { leave: 'back', setName: true }],
  'campaign-control': [`level 1 (target ${TARGET / 1000}s): study ${STUDY.campaign}s, solve (never left)`, 'campaign', {}],
  'campaign-back': [`level 1 (target ${TARGET / 1000}s): study ${STUDY.campaign}s, BACK, reopen, solve`, 'campaign', { leave: 'back' }],
  // Order of the cited MC_hunt_s8_time_short_bfs.out: Open, Init, Back, Tick, Open, Init, solving Move.
  'daily-cited-order': ['daily: open, BACK at once, 15s away, reopen, solve', 'daily', { leave: 'back', study: 0, away: 15 }],
  'daily-away-after-move': ['daily: draw 5 cells, BACK at once, 15s away, reopen, finish', 'daily', { leave: 'back', study: 0, away: 15, firstMove: 5 }],
};

const browser = await chromium.launch();
let failures = 0;
let errors = 0;
const summary = [];
const run = async ([id, [title, mode, options]]) => {
  let p;
  try {
    p = await player(browser, id);
    const doc = await play(p, mode, options);
    const recorded = mode === 'campaign' ? null : BOARDS[mode].best(doc);
    let ok;
    const info = mode === 'daily' && !options.setName; // no thinking time on the board: shown, not judged
    if (mode === 'campaign') {
      const stars = doc.campaignStars[level.id];
      const shown = await p.page.getByText(/^Temps : /).filter({ visible: true }).last().textContent();
      p.log(`result dialog: "${shown}", stored stars: ${stars}`);
      ok = !(p.onBoard > TARGET && stars === 3);
    } else {
      ok = info || recorded >= p.onBoard - 3000;
      p.log(`stored best time: ${sec(recorded)}`);
    }
    if (mode === 'daily' && options.setName) {
      await wait(4);
      const express = doc.seenAchievements?.includes('express') || (await p.doc()).seenAchievements?.includes('express');
      p.log(`Express achievement ("daily puzzle in under a minute"): ${express ? 'UNLOCKED' : 'no'}; tickets earned: ${getEarnedTickets(await p.doc())}`);
      p.log(`last totals sent to the leaderboard stub: ${JSON.stringify(p.sent.at(-1) ?? null)}`);
    }
    if (id === 'weekly-back') { // is it permanent?
      await p.page.reload();
      await p.button('Défi de la semaine').waitFor();
      const label = await p.page.getByText(/^Temps : /).filter({ visible: true }).last().textContent();
      p.log(`home ticket after an app restart: "${label}"`);
      await p.shot('home-after-restart');
      await p.open('weekly'); await wait(8); await p.stroke('weekly'); await wait(3);
      p.log(`replayed honestly in 8s+: stored best time ${sec(BOARDS.weekly.best(await p.doc()))} (the minimum is kept)`);
    }
    if (!ok) failures += 1;
    summary.push([id, sec(p.onBoard), recorded === null ? `${doc.campaignStars[level.id]} stars` : sec(recorded), info ? '(info only)' : ok ? 'ok' : 'TOO SHORT']);
    console.log(`\n${info ? '[info]' : ok ? '[ok]' : '[TOO SHORT]'} ${id}: ${title}\n${p.lines.join('\n')}\n    time the board was on screen: ${sec(p.onBoard)}`);
  } catch (error) {
    errors += 1;
    await p?.shot('error').catch(() => {});
    console.log(`\n[ERROR] ${id}: ${error.message}\n${p?.lines.join('\n') ?? ''}`);
  } finally {
    await p?.context.close();
  }
};
console.log(`boards: ${week} (${weekly.puzzle.rows}x${weekly.puzzle.columns}), daily ${date}, ${level.id}; ${today.toISOString()}`);
const jobs = Object.entries(S).filter(([id]) => !only || only.includes(id));
// Each scenario has its own profile and mostly waits, so they run side by side; the slowest is just over a minute.
await Promise.all(Array.from({ length: 10 }, async () => { while (jobs.length) await run(jobs.shift()); }));
await browser.close();
server.close();
console.log(`\n${['scenario', 'on screen', 'recorded', ''].map((c, i) => c.padEnd([24, 11, 10, 0][i])).join('')}`);
for (const id of Object.keys(S)) { const row = summary.find((r) => r[0] === id); if (row) console.log(row.map((c, i) => c.padEnd([24, 11, 10, 0][i])).join('')); }
console.log(`\n${failures} scenario(s) recorded less than the time spent on the board; ${errors} test error(s)`);
process.exit(errors ? 2 : failures ? 1 : 0);
