/**
 * Runs the scenarios inside an instrumented checkout, one jest process per
 * process of the app: when a scenario kills its process (SIGKILL), the next
 * phase starts in a new one and continues the same trace.
 *
 *   node run-scenarios.mjs <traintrack checkout> <trace dir> [name filter]
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const [source, traceDir, filter = ''] = process.argv.slice(2);
const testDir = path.join(source, 'tests/specular');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'specular-traintrack-'));
const PHASE_TIMEOUT_MS = 300_000;

const names = fs
  .readdirSync(path.join(testDir, 'scenarios'))
  .filter((file) => file.endsWith('.test.ts'))
  .map((file) => file.replace(/\.test\.ts$/, ''))
  .filter((name) => name.includes(filter))
  .sort();

const stub = spawn(process.execPath, [path.join(testDir, 'server/leaderboard-stub.mjs')], {
  stdio: ['ignore', 'pipe', 'inherit'],
});
process.on('exit', () => stub.kill());
await new Promise((resolve, reject) => {
  stub.stdout.once('data', resolve);
  stub.once('exit', () => reject(new Error('the leaderboard stub did not start (port 18090 or 18091 in use?)')));
});

const failed = [];
for (const name of names) {
  const device = path.join(work, name);
  const log = path.join(work, `${name}.log`);
  const trace = path.join(traceDir, `${name}.ndjson`);
  fs.mkdirSync(device);
  fs.rmSync(trace, { force: true });
  let ok = false;
  let phase = 1;
  const started = Date.now();
  for (; phase <= 5; phase += 1) {
    const killed = path.join(device, 'killed');
    fs.rmSync(killed, { force: true });
    const run = spawnSync(
      process.execPath,
      [
        path.join(source, 'node_modules/jest/bin/jest.js'),
        '--config', path.join(testDir, 'jest/jest.config.js'),
        '--runInBand', '--runTestsByPath', path.join(testDir, `scenarios/${name}.test.ts`),
      ],
      {
        cwd: source,
        encoding: 'utf8',
        timeout: PHASE_TIMEOUT_MS,
        env: {
          ...process.env,
          NODE_NO_WARNINGS: '1',
          TZ: 'Etc/GMT+5',
          SPECULAR_DEVICE_DIR: device,
          SPECULAR_TRACE_DIR: traceDir,
          SPECULAR_PHASE: String(phase),
        },
      },
    );
    fs.appendFileSync(log, `=== process ${phase}\n${run.stdout}${run.stderr}`);
    if (run.signal === 'SIGKILL' && fs.existsSync(killed)) {
      continue;
    }
    ok = run.status === 0;
    break;
  }
  const lines = fs.existsSync(trace) ? fs.readFileSync(trace, 'utf8').trim().split('\n').length : 0;
  const seconds = ((Date.now() - started) / 1000).toFixed(0);
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${lines} lines, ${phase} process(es), ${seconds} s`);
  if (!ok) {
    // A trace that stopped halfway shows nothing; keep it out of the trace directory.
    if (fs.existsSync(trace)) {
      fs.renameSync(trace, path.join(work, `${name}.ndjson.incomplete`));
    }
    failed.push(name);
    console.log(fs.readFileSync(log, 'utf8').split('\n').slice(0, 60).join('\n'));
  }
}
stub.kill();
if (failed.length > 0) {
  console.log(`${failed.length} scenario(s) failed; logs and devices in ${work}`);
  process.exit(1);
}
if (!process.env.SPECULAR_KEEP_WORK) {
  fs.rmSync(work, { recursive: true, force: true });
}
