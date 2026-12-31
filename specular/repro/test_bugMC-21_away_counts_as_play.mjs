// MC-21 — time away from the app counts as play time. LEVEL 0: black box, real time.
//
// The unmodified web export runs in Google Chrome, driven only by mouse input and by
// switching browser tabs. No clock, storage or source is mocked, patched or injected.
// Every run starts with an empty profile, as a first launch.
//
//   node test_bugMC-21_away_counts_as_play.mjs <web export dir> <routes.json>
//
// AWAY_S (default 50) is how long the player is away; level 1's third star needs <= 47 s.
// The six runs share the wait: each has its own browser and profile, about a minute in all.
// Exit code 0: the bug showed and both controls behaved; 1 otherwise.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';

const [dist, routesFile] = process.argv.slice(2);
const routes = JSON.parse(readFileSync(routesFile, 'utf8'));
const AWAY_MS = Number(process.env.AWAY_S ?? 50) * 1000;
const CHROME = process.env.CHROME_BIN ?? '/usr/bin/google-chrome';
const KEY = '@traintrack/progress-v2';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const seconds = (ms) => (ms / 1000).toFixed(1) + ' s';

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.ico': 'image/x-icon', '.png': 'image/png', '.wav': 'audio/wav' };
const server = createServer((request, response) => {
  const path = normalize(decodeURIComponent(new URL(request.url, 'http://x').pathname));
  const file = join(dist, path === '/' ? 'index.html' : path);
  if (!file.startsWith(dist) || !existsSync(file)) {
    response.writeHead(404).end();
    return;
  }
  response.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
  response.end(readFileSync(file));
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const ORIGIN = `http://127.0.0.1:${server.address().port}`;

const browsers = new Set();
process.on('exit', () => browsers.forEach((chrome) => chrome.kill('SIGKILL')));

/** One browser with its own empty profile. Only this machine can be reached. */
class Player {
  static async start(name) {
    const player = new Player();
    player.name = name;
    player.profile = mkdtempSync('/tmp/mc21-profile-');
    player.chrome = spawn(CHROME, [
      '--headless=new', '--no-sandbox', '--remote-debugging-port=0', '--no-first-run',
      '--disable-background-networking', '--no-proxy-server', '--window-size=430,932',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
      `--user-data-dir=${player.profile}`, 'about:blank',
    ], { stdio: ['ignore', 'ignore', 'pipe'] });
    browsers.add(player.chrome);
    const url = await new Promise((resolve, reject) => {
      let text = '';
      player.chrome.stderr.on('data', (data) => {
        text += data;
        const match = text.match(/ws:\/\/\S+/);
        if (match) resolve(match[0]);
      });
      player.chrome.on('exit', () => reject(new Error(`chrome stopped: ${text}`)));
    });
    player.socket = new WebSocket(url);
    await new Promise((resolve) => { player.socket.onopen = resolve; });
    player.calls = new Map();
    player.lastId = 0;
    player.socket.onmessage = ({ data }) => {
      const message = JSON.parse(data);
      const call = player.calls.get(message.id);
      if (!call) return;
      player.calls.delete(message.id);
      if (message.error) call.reject(new Error(message.error.message));
      else call.resolve(message.result);
    };
    ({ targetId: player.tab } = await player.send('Target.createTarget', { url: ORIGIN }));
    ({ sessionId: player.session } = await player.send('Target.attachToTarget', { targetId: player.tab, flatten: true }));
    await player.send('Target.activateTarget', { targetId: player.tab });
    // The app begins with the tutorial on a first launch; the player skips it.
    await player.tap('Passer le tutoriel');
    // Independent measure of the time this page was hidden (a passive listener).
    await player.eval(`window.__away = 0; document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') window.__left = Date.now();
      else window.__away += Date.now() - window.__left; })`);
    return player;
  }

  send(method, params = {}, sessionId) {
    return new Promise((resolve, reject) => {
      this.lastId += 1;
      this.calls.set(this.lastId, { resolve, reject });
      this.socket.send(JSON.stringify({ id: this.lastId, method, params, sessionId }));
    });
  }
  async eval(expression) {
    const { result, exceptionDetails } = await this.send('Runtime.evaluate', { expression, returnByValue: true }, this.session);
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  }
  async until(expression, what, timeout = 20000) {
    const end = Date.now() + timeout;
    for (;;) {
      const value = await this.eval(expression).catch(() => null);
      if (value) return value;
      if (Date.now() > end) throw new Error(`${this.name}: no ${what}; on screen: ${await this.text()}`);
      await sleep(100);
    }
  }
  text() {
    return this.eval(`document.body.innerText.replace(/\\s+/g, ' ').slice(0, 600)`);
  }
  /** Centre of the topmost visible element whose accessible name or text starts with `label`. */
  where(label) {
    return `(() => {
      const label = ${JSON.stringify(label)};
      for (const node of [...document.querySelectorAll('[aria-label], [role=button]')].reverse()) {
        const name = node.getAttribute('aria-label') ?? node.innerText.trim();
        if (!(name === label || name.startsWith(label + ','))) continue;
        node.scrollIntoView({ block: 'nearest' });
        const box = node.getBoundingClientRect();
        const x = box.left + box.width / 2, y = box.top + box.height / 2;
        const hit = document.elementFromPoint(x, y);
        if (box.width && hit && (node.contains(hit) || hit.contains(node))) return { x, y };
      }
      return null;
    })()`;
  }
  mouse(type, { x, y }, buttons) {
    return this.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1 }, this.session);
  }
  async tap(label) {
    await this.until(this.where(label), `"${label}"`);
    await sleep(500); // screen transitions
    const at = await this.until(this.where(label), `"${label}"`);
    await this.mouse('mousePressed', at, 1);
    await this.mouse('mouseReleased', at, 0);
    await sleep(500);
  }
  /** Draws rails by dragging over the cells, from `from` to `to` along the solution. */
  async draw(route, from, to) {
    const cells = [];
    for (const { row, column } of route.slice(from, to)) {
      const label = `Ligne ${row + 1}, colonne ${column + 1}`;
      cells.push(await this.until(this.where(label), label));
    }
    await this.mouse('mousePressed', cells[0], 1);
    await sleep(80); // the board measures its origin on press
    for (let index = 1; index < cells.length; index += 1) {
      for (const share of [0.5, 1]) {
        await this.mouse('mouseMoved', {
          x: cells[index - 1].x + (cells[index].x - cells[index - 1].x) * share,
          y: cells[index - 1].y + (cells[index].y - cells[index - 1].y) * share,
        }, 1);
        await sleep(15);
      }
    }
    await this.mouse('mouseReleased', cells.at(-1), 0);
    await sleep(400);
  }
  /** Another tab comes to the front for `ms`, then this one again. */
  async lookAtAnotherTab(ms) {
    const { targetId } = await this.send('Target.createTarget', { url: 'data:text/html,another tab' });
    await this.send('Target.activateTarget', { targetId });
    await this.until(`document.visibilityState === 'hidden'`, 'hidden page');
    await sleep(ms);
    await this.send('Target.closeTarget', { targetId });
    await this.send('Target.activateTarget', { targetId: this.tab });
    await this.until(`document.visibilityState === 'visible'`, 'visible page');
    await sleep(300);
  }
  timer() {
    return this.eval(`[...document.querySelectorAll('[aria-label]')].map((n) => n.getAttribute('aria-label')).filter((l) => l.startsWith('Temps écoulé')).at(-1)`);
  }
  async stored() {
    return JSON.parse(await this.eval(`localStorage.getItem(${JSON.stringify(KEY)})`));
  }
  async stop() {
    await this.send('Browser.close').catch(() => undefined);
    this.chrome.kill();
    await sleep(300);
    rmSync(this.profile, { recursive: true, force: true, maxRetries: 5 });
  }
}

/**
 * Half a board, an absence of AWAY_MS, the other half.
 *   tab       the browser shows another tab
 *   tutorial  the tutorial is replayed from the game's Help, over the mounted board
 *   back      control: the player leaves through the game's Back button and opens the board again
 *   none      control: no absence
 */
async function play(mode, absence) {
  const player = await Player.start(`${mode}/${absence}`);
  try {
    const { route } = routes[mode];
    const open = async () => {
      if (mode === 'campaign') await player.tap('Niveau 1, grille 3 par 3');
      else await player.tap('Défi de la semaine');
      await player.until(`document.body.innerText.includes('Rétablir')`, 'game screen');
      // A first visit to a new ground shows a card over the board; the player closes each one.
      while (!(await player.eval(player.where('Ligne 1, colonne 1')))) {
        if ((await player.eval('document.body.innerText')).includes('C’est parti !')) await player.tap('C’est parti !');
        else await sleep(200);
      }
    };
    if (mode === 'campaign') await player.tap('Jouer la campagne');
    const openedAt = Date.now();
    await open();
    const half = Math.floor(route.length / 2);
    await player.draw(route, 0, half);
    const before = await player.timer();
    let away = 0;
    const leftAt = Date.now();
    if (absence === 'tab') {
      await player.lookAtAnotherTab(AWAY_MS);
      away = await player.eval('window.__away');
    } else if (absence === 'tutorial') {
      await player.tap('Aide');
      await player.tap('Revoir le tutoriel');
      const covered = Date.now();
      await sleep(AWAY_MS);
      await player.tap('Passer le tutoriel');
      away = Date.now() - covered;
    } else if (absence === 'back') {
      await player.tap('Retour à l’écran précédent');
      const left = Date.now();
      await sleep(AWAY_MS);
      away = Date.now() - left;
      await open();
    }
    const after = await player.timer();
    await player.draw(route, half - 1, route.length);
    const played = Date.now() - openedAt - away;
    await player.until(`document.body.innerText.includes('Chemin terminé')`, 'result dialog');
    await sleep(800);
    const dialog = await player.eval(`(() => {
      const stars = [...document.querySelectorAll('[aria-label]')].map((n) => n.getAttribute('aria-label')).find((l) => /étoiles sur 3$/.test(l));
      const text = document.body.innerText.replace(/\\s+/g, ' ');
      return [stars, text.match(/([✓✗]) En moins de \\S+/)?.[0], text.match(/Temps : (?:\\d+ (?:h|min|s) ?)+/)?.[0].trim()].filter(Boolean).join(' | ');
    })()`);
    // What a later launch finds: the page is loaded again from storage.
    await player.send('Page.reload', {}, player.session);
    await player.until(player.where('Jouer la campagne'), 'home screen');
    await sleep(500);
    const stored = await player.stored();
    const home = await player.eval(`document.body.innerText.replace(/\\s+/g, ' ').match(/Temps : [\\d:]+/)?.[0] ?? null`);
    return {
      mode, absence, played, away, before, after, dialog, home,
      stars: stored.campaignStars['campaign-01'] ?? null,
      weekly: Object.values(stored.weeklyBestTimes)[0] ?? null,
    };
  } finally {
    await player.stop();
  }
}

const runs = [
  ['campaign', 'none'], ['campaign', 'back'], ['campaign', 'tab'],
  ['weekly', 'back'], ['weekly', 'tab'], ['weekly', 'tutorial'],
];
const results = await Promise.all(runs.map((run) => play(...run)));
server.close();

for (const r of results) {
  console.log(`\n[${r.mode} / ${r.absence}] on the board ${seconds(r.played)}, away ${seconds(r.away)}`);
  console.log(`  game timer before / after the absence: ${r.before} / ${r.after}`);
  console.log(`  result dialog: ${r.dialog}`);
  console.log(r.mode === 'campaign'
    ? `  stored after a reload: campaignStars["campaign-01"] = ${r.stars}`
    : `  stored after a reload: weeklyBestTimes = ${r.weekly} ms; home screen: "${r.home}"`);
}

// The absence is in the recorded time when that time exceeds everything spent on the board by most of it.
const countsAway = (r) => r.weekly >= r.away && r.played < r.away / 2;
const of = (mode, absence) => results.find((r) => r.mode === mode && r.absence === absence);
const checks = [
  ['control: no absence gives 3 stars', of('campaign', 'none').stars === 3],
  ['control: away through Back is not counted, 3 stars', of('campaign', 'back').stars === 3],
  ['control: away through Back is not counted, weekly time', of('weekly', 'back').weekly <= of('weekly', 'back').played],
  ['BUG: on the board < 47 s, but the other tab costs the under-target star', of('campaign', 'tab').played < routes.campaign.targetMs && of('campaign', 'tab').stars === 2],
  ['BUG: weekly time includes the time in another tab', countsAway(of('weekly', 'tab'))],
  ['BUG: weekly time includes the time in the tutorial opened over the board', countsAway(of('weekly', 'tutorial'))],
];
console.log('');
for (const [text, held] of checks) console.log(`${held ? 'ok  ' : 'NOT '} ${text}`);
const all = checks.every(([, held]) => held);
console.log(all ? '\nMC-21 TRIGGERED: time away was recorded as play time' : '\nMC-21 not shown');
process.exit(all ? 0 : 1);
