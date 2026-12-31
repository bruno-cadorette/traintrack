/*
 * CR-D-52 in a real Chrome: the web build, two tabs, driven by its own buttons.
 *   node test_bugCR-D-52_two_tabs_import.mjs <web export dir> <new|old>
 *
 * Level 0: nothing is injected. Save codes come from the app's own "Exporter" in
 * another browser profile (the "other device"); moves are the "Indice" button.
 * Raw CDP instead of Playwright: Playwright makes every page report itself as
 * visible, and here a tab left behind must really be hidden.
 * No request leaves the machine (every other host name is unresolvable).
 * Exit 0: the bug shows (new) / the control observations hold (old).
 */
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';

const [root, label = 'new'] = process.argv.slice(2);
const KEY = process.env.STORAGE_KEY;
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.ico': 'image/x-icon', '.wav': 'audio/wav', '.mp3': 'audio/mpeg' };
const server = createServer((request, response) => {
  const path = join(root, normalize(decodeURIComponent(new URL(request.url, 'http://x').pathname)));
  const file = existsSync(path) && statSync(path).isFile() ? path : join(root, 'index.html');
  response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
  response.end(readFileSync(file));
});
await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
const origin = `http://127.0.0.1:${server.address().port}`;

const profile = mkdtempSync(join(tmpdir(), 'crd52-'));
const chrome = spawn(process.env.CHROME ?? '/usr/bin/google-chrome', [
  '--headless=new', '--no-sandbox', '--no-first-run', '--use-gl=swiftshader', '--enable-unsafe-swiftshader',
  '--lang=fr-FR', '--accept-lang=fr-FR', '--window-size=420,900', '--remote-debugging-port=0',
  '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1', `--user-data-dir=${profile}`, 'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'], detached: true });
const killChrome = (signal) => { try { process.kill(-chrome.pid, signal); } catch { /* already gone */ } };
const wsUrl = await new Promise((found, fail) => {
  let text = '';
  chrome.stderr.on('data', (chunk) => {
    text += chunk;
    const match = /DevTools listening on (ws:\S+)/.exec(text);
    if (match) found(match[1]);
  });
  chrome.on('exit', () => fail(new Error(`chrome exited: ${text.slice(-500)}`)));
});
const socket = new WebSocket(wsUrl);
await new Promise((open) => socket.addEventListener('open', open, { once: true }));
let lastId = 0;
const pending = new Map();
socket.addEventListener('message', ({ data }) => {
  const message = JSON.parse(data);
  const call = pending.get(message.id);
  if (!call) return;
  pending.delete(message.id);
  if (message.error) call.fail(new Error(JSON.stringify(message.error)));
  else call.done(message.result);
});
const cdp = (method, params = {}, sessionId) =>
  new Promise((done, fail) => {
    lastId += 1;
    pending.set(lastId, { done, fail });
    socket.send(JSON.stringify({ id: lastId, method, params, sessionId }));
  });

class Tab {
  static async open(browserContextId, newWindow = false) {
    const tab = new Tab();
    const { targetId } = await cdp('Target.createTarget', { url: origin, browserContextId, newWindow });
    tab.targetId = targetId;
    ({ sessionId: tab.sessionId } = await cdp('Target.attachToTarget', { targetId, flatten: true }));
    await tab.eval(`new Promise((ok) => { const t = setInterval(() => {
      if (document.querySelector('[role=button],button')) { clearInterval(t); ok(true); } }, 50); })`);
    return tab;
  }
  async eval(expression) {
    const { result, exceptionDetails } = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, this.sessionId);
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  }
  /** Brings the tab to the front, as a click on it in the tab strip. */
  async front() {
    await cdp('Target.activateTarget', { targetId: this.targetId });
    await sleep(400);
  }
  visibility() { return this.eval('document.visibilityState'); }
  /** Centre of the last shown element with this label, once it stands still. */
  find(name, selector = '[role=button],button') {
    return this.eval(`(() => {
      const wanted = ${name instanceof RegExp ? name : JSON.stringify(name)};
      const fits = (e) => { const n = e.getAttribute('aria-label') ?? e.innerText?.trim() ?? '';
        return wanted instanceof RegExp ? wanted.test(n) : n === wanted; };
      const shown = [...document.querySelectorAll(${JSON.stringify(selector)})].filter((e) => fits(e) && e.getClientRects().length > 0);
      const e = shown.at(-1);
      if (!e) return null;
      e.scrollIntoView({ block: 'nearest' });
      const r = e.getBoundingClientRect();
      return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2), disabled: e.getAttribute('aria-disabled') === 'true' };
    })()`);
  }
  async click(name, selector) {
    let before = null;
    for (let tries = 0; tries < 170; tries += 1) {
      const now = await this.find(name, selector);
      if (now && !now.disabled && before && now.x === before.x && now.y === before.y) {
        const at = { x: now.x, y: now.y, button: 'left', clickCount: 1 };
        await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', ...at }, this.sessionId);
        await sleep(40);
        await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', ...at }, this.sessionId);
        await sleep(250);
        return;
      }
      before = now;
      await sleep(60);
    }
    const names = await this.eval(`[...document.querySelectorAll('[role=button],button')].map((e) => e.getAttribute('aria-label') ?? e.innerText).join(' | ')`);
    throw new Error(`no steady button ${name}; shown: ${names}`);
  }
  async type(name, text) {
    await this.click(name, 'textarea,input');
    await cdp('Input.insertText', { text }, this.sessionId);
    await sleep(150);
  }
  stored() { return this.eval(`JSON.parse(localStorage.getItem(${JSON.stringify(KEY)}))`); }
  async shot(name) {
    if (!process.env.SHOTS) return;
    const { data } = await cdp('Page.captureScreenshot', {}, this.sessionId);
    writeFileSync(join(process.env.SHOTS, `${label}-${name}.png`), Buffer.from(data, 'base64'));
  }
  async skipTutorial() { await this.click('Passer le tutoriel'); }
  async openLevel1() {
    await this.click('Jouer la campagne');
    await this.click(/^Niveau 1,/);
    await this.find('Indice');
  }
  async hints(count) { for (let i = 0; i < count; i += 1) await this.click('Indice'); }
  async exportCode() {
    await this.click('Configuration');
    await this.click('Exporter');
    const code = await this.eval(`document.querySelector('[aria-label="Code de sauvegarde"]').value`);
    await this.click('Fermer les paramètres');
    return code;
  }
  async importCode(code) {
    await this.click('Configuration');
    await this.click('Importer');
    await this.type('Code de sauvegarde', code);
    await this.click('Importer ce code');
    await this.click('Remplacer');
    await sleep(500);
  }
}

const newProfile = async () => (await cdp('Target.createBrowserContext')).browserContextId;
const played = (draft) => (draft ? draft.grid.filter((cell) => cell.kind !== 'unknown').length : null);
const brief = (save) => {
  const [id] = [...Object.keys(save.campaignDrafts), ...save.completedCampaignIds];
  const draft = save.campaignDrafts[id];
  return {
    completed: save.completedCampaignIds, stars: save.campaignStars,
    draft: draft ? { filledCells: played(draft), elapsedMs: draft.elapsedMs, hintUsed: draft.hintUsed ?? false } : null,
  };
};
const facts = {};
const note = (name, value) => {
  facts[name] = value;
  console.log(`OBSERVED ${label} ${name}: ${JSON.stringify(value)}`);
};

/** The other device: one code before any game, one with 6 moves played on level 1. */
async function otherDevice(onFresh) {
  const tab = await Tab.open(await newProfile(), true);
  await tab.skipTutorial();
  const fresh = await tab.exportCode();
  onFresh(fresh);
  await tab.openLevel1();
  await tab.hints(6);
  await tab.click('Retour à l’écran précédent');
  await tab.click('Retour au menu');
  const withDraft = await tab.exportCode();
  note('codes', { fresh: fresh.slice(0, 12), draftSave: brief(await tab.stored()) });
  return { withDraft, draftSave: await tab.stored() };
}

/** Tab A plays, tab B imports, the player goes back to tab A and plays on. */
async function twoTabs(name, code, { moves, sideBySide = false, solve = false }) {
  const context = await newProfile();
  const a = await Tab.open(context, true);
  await a.skipTutorial();
  await a.openLevel1();
  await a.hints(moves);
  const b = await Tab.open(context, sideBySide);
  await sleep(300);
  const whileImporting = await a.visibility();
  await b.importCode(code);
  const imported = await b.stored();
  await a.front();
  await sleep(500);
  const beforeMove = await a.stored();
  await a.shot(`${name}-A-after-import`);
  await a.hints(1);
  await sleep(300);
  const afterMove = await a.stored();
  const result = {
    tabAWhileImporting: whileImporting, tabAAfter: await a.visibility(),
    imported: brief(imported), beforeMove: brief(beforeMove), afterMove: brief(afterMove),
  };
  if (solve) {
    for (let i = 0; i < 60 && (await a.stored()).completedCampaignIds.length === 0; i += 1) await a.hints(1);
    result.afterSolve = brief(await a.stored());
    // Nothing repairs it later: a tab opened afresh reads the same save.
    await cdp('Target.closeTarget', { targetId: a.targetId });
    await cdp('Target.closeTarget', { targetId: b.targetId });
    const later = await Tab.open(context, true);
    await sleep(1000);
    result.afterReopening = brief(await later.stored());
    await later.click('Jouer la campagne');
    result.levelLabel = await later.eval(`[...document.querySelectorAll('[role=button]')].map((e) => e.getAttribute('aria-label')).find((n) => /^Niveau 1,/.test(n ?? ''))`);
  }
  note(name, result);
}

/** Control: the same import made in the tab that plays (the MC-4 fix). */
async function sameTab(code) {
  const a = await Tab.open(await newProfile(), true);
  await a.skipTutorial();
  await a.openLevel1();
  await a.hints(5);
  const before = brief(await a.stored());
  await a.importCode(code);
  await a.click('Fermer les paramètres');
  await a.hints(1);
  await sleep(300);
  note('same-tab-import', { before, afterMove: brief(await a.stored()) });
}

let failed = false;
const check = (text, ok) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`);
  failed ||= !ok;
};
const deadline = setTimeout(() => { console.error('TIMEOUT'); killChrome('SIGKILL'); process.exit(2); }, 110_000);
try {
  if (process.env.PROBE) {
    const context = await newProfile();
    const a = await Tab.open(context, true);
    const b = await Tab.open(context, false);
    await sleep(500);
    console.log('same window:', await a.visibility(), await b.visibility());
    const c = await Tab.open(context, true);
    await sleep(500);
    console.log('new window:', await b.visibility(), await c.visibility());
    console.log(await a.eval(`[...document.querySelectorAll('[role=button],button')].map((e) => e.getAttribute('aria-label') ?? e.innerText).join(' | ')`));
  } else {
    // Each scenario has its own browser profile: they run side by side, as soon as
    // the save code they need exists.
    let gotFresh;
    const fresh = new Promise((done) => { gotFresh = done; });
    const other = otherDevice(gotFresh);
    const [{ draftSave }] = await Promise.all([
      other,
      fresh.then((code) => twoTabs('tabs-no-draft', code, { moves: 5, solve: true })),
      fresh.then((code) => sameTab(code)),
      other.then(({ withDraft }) => twoTabs('windows-draft', withDraft, { moves: 1, sideBySide: true })),
      other.then(({ withDraft }) => twoTabs('tabs-draft', withDraft, { moves: 1 })),
    ]);
    const t = facts['tabs-no-draft'];
    const w = facts['windows-draft'];
    const r = facts['tabs-draft'];
    const s = facts['same-tab-import'];
    check('tab A was really hidden during the import, and is visible again', t.tabAWhileImporting === 'hidden' && t.tabAAfter === 'visible');
    check('the import in tab B was stored: nothing played, nothing won', t.imported.draft === null && t.imported.completed.length === 0);
    if (label === 'new') {
      check('BUG: one move in tab A puts the old grid in the imported save', t.beforeMove.draft === null && t.afterMove.draft?.filledCells >= 5);
      check('BUG: the solve of the old game is credited to the imported save, for good', t.afterReopening.completed.length === 1);
      check('BUG: two windows side by side: the imported draft is replaced by the old grid', w.imported.draft.filledCells === brief(draftSave).draft.filledCells && w.afterMove.draft.filledCells < w.imported.draft.filledCells);
      check('safeguard: with a draft in the import, a tab that was hidden loads it', r.afterMove.draft.filledCells > r.imported.draft.filledCells);
      check('control: the same import in the playing tab starts the board again', s.afterMove.draft.filledCells < s.before.draft.filledCells);
    }
  }
} catch (error) {
  console.error(error);
  failed = true;
} finally {
  clearTimeout(deadline);
  chrome.removeAllListeners('exit');
  await cdp('Browser.close').catch(() => undefined);
  await new Promise((done) => (chrome.exitCode !== null || chrome.signalCode ? done() : chrome.once('exit', done)));
  killChrome('SIGKILL');
  server.close();
  try {
    rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  } catch (error) {
    console.error(`note: temporary Chrome profile left behind: ${error.message}`);
  }
}
process.exit(failed ? 1 : 0);
