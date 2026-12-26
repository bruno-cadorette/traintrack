// CR-D-19 in real Chrome: the exported web build, its real localStorage, and a
// real QuotaExceededError. Nothing in the app is mocked or patched.
// Usage: node test_bugCR-D-19_chrome.cjs <web export dir> <save.json> <screenshot dir>
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('/opt/node-tools/node_modules/playwright');

const [webDir, saveFile, shots] = process.argv.slice(2);
const SAVE_FAILED = 'La dernière modification n’a pas pu être sauvegardée.';
const log = (...parts) => console.log('[CR-D-19 chrome]', ...parts);

const server = http.createServer((request, response) => {
  if (request.url === '/blank') {
    response.writeHead(200, { 'content-type': 'text/html' });
    response.end('<title>another page of the same origin</title>');
    return;
  }
  const file = path.join(webDir, path.normalize(new URL(request.url, 'http://x').pathname));
  const target = fs.existsSync(file) && fs.statSync(file).isFile() ? file : path.join(webDir, 'index.html');
  const type = { '.js': 'text/javascript', '.html': 'text/html' }[path.extname(target)];
  response.writeHead(200, type ? { 'content-type': type } : {});
  fs.createReadStream(target).pipe(response);
});

/** Is the warning really on screen: laid out, and the topmost thing at its centre? */
const warningOnTop = (page) =>
  page.evaluate((text) => {
    const nodes = [...document.querySelectorAll('div')].filter(
      (node) => node.childElementCount === 0 && node.textContent === text,
    );
    return nodes.some((node) => {
      node.scrollIntoView({ block: 'center' });
      const box = node.getBoundingClientRect();
      const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      return box.width > 0 && (top === node || node.contains(top));
    });
  }, SAVE_FAILED);

const cards = async (page) =>
  (await page.locator('[aria-label]:visible').evaluateAll((nodes) =>
    nodes.map((node) => node.getAttribute('aria-label')),
  )).filter((label) => /^\d+ billets$|^Cuivre/.test(label));

(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const context = await browser.newContext({ viewport: { width: 412, height: 915 }, locale: 'fr-CA' });
  context.setDefaultTimeout(8000);
  // Only this local server is reachable.
  await context.route('**/*', (route) =>
    route.request().url().startsWith(origin) ? route.continue() : route.abort());

  const save = fs.readFileSync(saveFile, 'utf8');
  let page = await context.newPage();
  await page.goto(`${origin}/blank`);
  const key = '@traintrack/progress-v2'; // PROGRESS_STORAGE_KEY
  await page.evaluate(([name, text]) => localStorage.setItem(name, text), [key, save]);

  const openShop = async () => {
    await page.goto(origin);
    await page.getByRole('button', { name: 'Boutique' }).click();
    await page.getByRole('tab', { name: 'Rails' }).click();
    await page.waitForTimeout(700);
  };
  await openShop();
  log('shop before purchase       :', JSON.stringify(await cards(page)));

  // Another page of the same origin fills the quota that all its pages share.
  const other = await context.newPage();
  await other.goto(`${origin}/blank`);
  const quota = await other.evaluate(() => {
    let chunk = 'x'.repeat(1 << 20);
    let index = 0;
    let error = '';
    while (chunk.length >= 1) {
      try {
        localStorage.setItem(`other-app-${index}`, chunk);
        index += 1;
      } catch (caught) {
        error = `${caught.name}: ${caught.message}`;
        chunk = chunk.slice(0, chunk.length >> 1);
      }
    }
    return error;
  });
  await other.close();
  log('browser error at the quota :', quota.slice(0, 120));

  await page.getByRole('button', { name: 'Cuivre, 120 billets' }).click();
  await page.getByRole('button', { name: 'Acheter' }).click();
  await page.waitForTimeout(700);
  const after = await cards(page);
  const silent = !(await warningOnTop(page));
  await page.screenshot({ path: path.join(shots, 'chrome-1-shop-after-failed-purchase.png') });
  log('shop after purchase        :', JSON.stringify(after));
  log('warning on screen (shop)   :', !silent);
  log('stored ownedCosmetics      :', await page.evaluate((name) =>
    JSON.stringify(JSON.parse(localStorage.getItem(name)).ownedCosmetics), key));

  // Closing the tab from the shop, then opening the game again.
  await page.close();
  page = await context.newPage();
  await openShop();
  const restarted = await cards(page);
  await page.screenshot({ path: path.join(shots, 'chrome-2-shop-after-reopen.png') });
  log('shop after reopening       :', JSON.stringify(restarted));
  const lost = after.includes('Cuivre, équipé') && restarted.includes('Cuivre, 120 billets');

  // Control: the same failure, but the player goes back to the menu.
  await page.getByRole('button', { name: 'Cuivre, 120 billets' }).click();
  await page.getByRole('button', { name: 'Acheter' }).click();
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'Retour au menu' }).click();
  await page.waitForTimeout(900);
  log('control, warning on home   :', await warningOnTop(page));
  await page.screenshot({ path: path.join(shots, 'chrome-3-home-after-going-back.png') });

  log('RESULT silent =', silent, ' lost =', lost, silent && lost ? '=> BUG REPRODUCED' : '=> not reproduced');
  await browser.close();
  server.close();
  process.exit(silent && lost ? 1 : 0);
})().catch((error) => {
  console.error(error);
  process.exit(2);
});
