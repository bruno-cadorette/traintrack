/**
 * CR-D-41, part A: the shipped web build in real Chrome, driven with real
 * mouse and key input only (Level 0: no code change, no injected state).
 *
 * Each case starts with an empty profile, opens Leaderboard -> "Choisir mon nom",
 * types a name, closes the dialog ONE way, and then looks at what the player
 * and the leaderboard server see. The leaderboard is answered by a local
 * route handler; nothing leaves the machine.
 *
 *   node test_bugCR-D-41_chrome.cjs <dist/web directory>
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('/opt/node22/lib/node_modules/playwright');

const root = path.resolve(process.argv[2]);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.ico': 'image/x-icon', '.wav': 'audio/wav' };
const server = http.createServer((req, res) => {
  const name = decodeURIComponent(req.url.split('?')[0]);
  const file = path.join(root, name === '/' ? 'index.html' : name);
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

const NAME = 'Zoe';
// A new save starts in French (src/app/locale.ts).
const OPEN_LEADERBOARD = 'Ouvrir le classement';
const PICK_NAME = 'Choisir mon nom';
const NAME_FIELD = 'Ton nom';
const CLOSE = 'Fermer les paramètres';
const WAYS = {
  'Continue button (click)': async (page) => {
    await page.getByRole('button', { name: CLOSE }).click();
  },
  'backdrop (click)': async (page) => {
    await page.mouse.click(4, 4);
  },
  'Escape key -> onRequestClose': async (page) => {
    await page.keyboard.press('Escape');
  },
  'Enter, then Escape (control)': async (page) => {
    await page.keyboard.press('Enter');
    await page.waitForTimeout(100);
    await page.keyboard.press('Escape');
  },
};

async function runCase(browser, label, close, base) {
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 412, height: 915 } });
  const sent = [];
  await context.route('**/*', async (route) => {
    const request = route.request();
    if (request.url().startsWith(base)) {
      return route.continue();
    }
    if (request.url().startsWith('http://127.0.0.1:18090/')) {
      if (request.method() !== 'GET' && request.method() !== 'OPTIONS') {
        sent.push(JSON.parse(request.postData() || '{}').name);
      }
      return route.fulfill({
        status: 200,
        headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' },
        contentType: 'application/json',
        body: JSON.stringify({ items: [] }),
      });
    }
    return route.abort();
  });
  const page = await context.newPage();
  const readStoredName = () =>
    page.evaluate(() => {
      for (const key of Object.keys(localStorage)) {
        try {
          const value = JSON.parse(localStorage.getItem(key));
          if (value && value.settings) return value.settings.playerName;
        } catch {}
      }
      return undefined;
    });

  // First launch opens the tutorial; a plain reload lands on Home.
  await page.goto(base);
  await page.waitForTimeout(2500);
  await page.goto(base);
  await page.getByRole('button', { name: OPEN_LEADERBOARD }).click();
  await page.getByRole('button', { name: PICK_NAME }).click();
  const field = page.getByRole('textbox', { name: NAME_FIELD });
  await page.waitForTimeout(800); // the dialog only listens to Escape after its 300 ms fade-in
  await field.click();
  await page.keyboard.type(NAME, { delay: 40 });
  const typed = await field.inputValue();
  await close(page);
  await field.waitFor({ state: 'detached', timeout: 5000 });
  await page.waitForTimeout(3500); // LeaderboardSync sends 2 s after a change

  const stored = await readStoredName();
  const bannerStillAsks = await page.getByRole('button', { name: PICK_NAME }).isVisible().catch(() => false);
  await page.screenshot({ path: path.join(path.dirname(root), `after-${label.replace(/\W+/g, '_')}.png`) });
  let reopened = '(banner gone)';
  if (bannerStillAsks) {
    await page.getByRole('button', { name: PICK_NAME }).click();
    await page.waitForTimeout(800); // the reopened dialog resets the field in an effect
    reopened = JSON.stringify(await page.getByRole('textbox', { name: NAME_FIELD }).inputValue());
  }
  await page.goto(base);
  await page.waitForTimeout(1200);
  const afterRestart = await readStoredName();
  await context.close();
  return { label, typed, stored, afterRestart, bannerStillAsks, reopened, sent };
}

(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  console.log(`Chrome ${browser.version()}, web build ${root}`);
  // Independent profiles, so the cases can run side by side.
  const results = await Promise.all(
    Object.entries(WAYS).map(([label, close]) => runCase(browser, label, close, base)),
  );
  for (const r of results) {
    console.log(
      `[${r.stored === NAME ? 'saved' : 'LOST '}] ${r.label}: typed=${JSON.stringify(r.typed)} stored=${JSON.stringify(r.stored)} after restart=${JSON.stringify(r.afterRestart)} ` +
        `"Choisir mon nom" banner still shown=${r.bannerStillAsks} field on reopening=${r.reopened} names sent to leaderboard=${JSON.stringify(r.sent)}`,
    );
  }
  const fixed = process.env.EXPECT === 'fixed';
  const ok = results.every((r) => r.typed === NAME && (r.stored === NAME) === (fixed || !r.label.startsWith('Escape')));
  console.log(ok ? `all ${results.length} cases as expected` : 'UNEXPECTED RESULT');
  process.exitCode = ok ? 0 : 1;
  await browser.close();
  server.close();
  fs.writeFileSync(path.join(path.dirname(root), 'chrome-results.json'), JSON.stringify(results, null, 2));
})().catch((error) => {
  console.error(error);
  process.exit(2);
});
