// Turns the web export (npx expo export --platform web) into one standalone
// index.html: the JS bundle is inlined, and every asset it points to (sounds,
// images) and the favicon become data: URIs. The file then runs on its own,
// opened from disk or uploaded anywhere.
//
// Usage: node scripts/build-single-html.mjs <export dir> <output html>
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, extname, sep } from 'node:path';

const [exportDir, outFile] = process.argv.slice(2);
if (!exportDir || !outFile) {
  console.error('Usage: node scripts/build-single-html.mjs <export dir> <output html>');
  process.exit(1);
}

const MIME = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function dataUri(file) {
  const mime = MIME[extname(file).toLowerCase()];
  if (!mime) throw new Error(`No MIME type known for ${file}`);
  return `data:${mime};base64,${readFileSync(file).toString('base64')}`;
}

function listFiles(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? listFiles(path) : [path];
  });
}

// The served path of each file, as the bundle refers to it ("/assets/...").
const urlOf = (file) => '/' + relative(exportDir, file).split(sep).join('/');

let html = readFileSync(join(exportDir, 'index.html'), 'utf8');

// Inline the bundle. An inline script ignores `defer`, but the tag sits after
// #root at the end of <body>, so the root element exists when it runs.
const scriptTag = /<script src="([^"]+)" defer><\/script>/;
const match = html.match(scriptTag);
if (!match) throw new Error('No bundle <script> found in index.html');
let js = readFileSync(join(exportDir, match[1]), 'utf8');

const assets = listFiles(join(exportDir, 'assets'));
let inlined = 0;
for (const file of assets) {
  const quoted = JSON.stringify(urlOf(file));
  if (!js.includes(quoted)) continue;
  const uri = JSON.stringify(dataUri(file));
  js = js.split(quoted).join(uri);
  inlined++;
}
const leftover = js.match(/"\/assets\/[^"]*"/);
if (leftover) throw new Error(`Asset still referenced by URL: ${leftover[0]}`);

// "</script" inside the code would close the tag early.
js = js.replace(/<\/script/gi, '<\\/script');
html = html.replace(scriptTag, () => `<script>${js}</script>`);

const favicon = join(exportDir, 'favicon.ico');
if (existsSync(favicon)) {
  html = html.replace('href="/favicon.ico"', () => `href="${dataUri(favicon)}"`);
}

writeFileSync(outFile, html);
const size = (statSync(outFile).size / 1024 / 1024).toFixed(1);
console.log(`Wrote ${outFile} (${size} MB, ${inlined} assets inlined)`);
