/*
 * CR-D-49 in a real browser: the web build, driven by its own buttons.
 *   node test_bugCR-D-49_web.mjs <web export dir> <label> <shots dir>
 * Build first, in each checkout, with its leaderboard address set to 127.0.0.1:18090 and
 * a real (not linked) node_modules: npx expo export --platform web --output-dir <dir>
 * The save code comes from the app's own "Exporter". Every request that does not go
 * to the local static server is blocked.
 */
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, extname, normalize } from 'node:path';

const require = createRequire('/opt/node-tools/node_modules/');
const { chromium } = require('playwright');
const [root, label, shots] = process.argv.slice(2);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.ico': 'image/x-icon', '.wav': 'audio/wav', '.mp3': 'audio/mpeg' };
const server = createServer((request, response) => {
  const path = join(root, normalize(decodeURIComponent(new URL(request.url, 'http://x').pathname)));
  const file = existsSync(path) && statSync(path).isFile() ? path : join(root, 'index.html');
  response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
  response.end(readFileSync(file));
});
await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
const origin = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
});
const context = await browser.newContext({ locale: 'fr-FR', viewport: { width: 412, height: 860 } });
context.setDefaultTimeout(15_000);
await context.route('**/*', (route) =>
  route.request().url().startsWith(origin) ? route.continue() : route.abort(),
);
const page = await context.newPage();
const button = (name) => page.getByRole('button', { name, exact: true }).last();

/** Notes every text the page ever shows, even for one frame. */
const watch = () =>
  page.evaluate(() => {
    window.__seen = { done: false, loading: false };
    const look = () => {
      const text = document.body.innerText;
      window.__seen.done ||= text.includes('Partie importée !');
      window.__seen.loading ||= text.includes('Chargement de la partie');
    };
    new MutationObserver(look).observe(document.body, { childList: true, subtree: true, characterData: true });
  });

async function importHere(where) {
  await button('Configuration').click();
  await button('Exporter').click();
  const code = await page.getByLabel('Code de sauvegarde').inputValue();
  await button('Importer').click();
  await page.getByLabel('Code de sauvegarde').fill(code);
  await button('Importer ce code').click();
  await page.getByText('Remplacer ta partie ?').waitFor();
  await watch();
  await button('Remplacer').click();
  await page.waitForTimeout(3000);
  const seen = await page.evaluate(() => window.__seen);
  const dialogOpen = await button('Fermer les paramètres').isVisible();
  const messageNow = await page.getByText('Partie importée !').isVisible();
  if (messageNow) await page.getByText('Partie importée !').scrollIntoViewIfNeeded();
  await page.screenshot({ path: join(shots, `${label}-${where}.png`) });
  console.log(`OBSERVED ${label} ${where}: ${JSON.stringify({ codePrefix: code.slice(0, 12), ...seen, messageNow, dialogOpen })}`);
  await button('Fermer les paramètres').click();
  await page.waitForTimeout(500);
}

try {
  await page.goto(origin);
  await page.waitForTimeout(2500);
  await page.screenshot({ path: join(shots, `${label}-0-start.png`) });
  if (process.env.LOOK) {
    console.log(await page.evaluate(() => [...document.querySelectorAll('[role=button],button')].map((b) => b.getAttribute('aria-label') ?? b.innerText)));
  } else {
    // A first launch opens the tutorial: the player skips it.
    await button('Passer le tutoriel').click();
    await page.waitForTimeout(1000);
    await importHere('home');
    await button('Jouer la campagne').click();
    await page.waitForTimeout(1000);
    await page.getByRole('button', { name: /^Niveau 1,/ }).click();
    await page.waitForTimeout(1500);
    await importHere('game');
  }
} catch (error) {
  await page.screenshot({ path: join(shots, `${label}-error.png`) });
  console.error(String(error).slice(0, 600));
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
