// Bundles the server and the game code it shares into dist/index.js.
// npm packages stay external and load from server/node_modules.
import { build } from 'esbuild';

await build({
  entryPoints: ['src/index.ts'],
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  packages: 'external',
  outfile: 'dist/index.js',
  sourcemap: true,
  logLevel: 'info',
});
