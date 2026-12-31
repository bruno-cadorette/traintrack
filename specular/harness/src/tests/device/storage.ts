import type { DatabaseSync } from 'node:sqlite';
import type { Worker } from 'node:worker_threads';

import { deviceDir, realNode, waitFor } from '../node';

const KEY = '@traintrack/progress-v2';
const BACKUP_KEY = '@traintrack/progress-v2-backup';
const LONG_WAIT_MS = 10 * 60 * 1000;

type NativeError = { message: string };
type Reply = { id: number; result?: unknown; error?: string };

const file = `${deviceDir}/RKStorage`;
const calls = new Map<number, (reply: Reply) => void>();
let nextId = 1;
let worker: Worker | null = null;
let reader: DatabaseSync | null = null;
let rival: DatabaseSync | null = null;

function openDatabase(): DatabaseSync {
  const { DatabaseSync: Database } = realNode.require('node:sqlite') as typeof import('node:sqlite');
  return new Database(file);
}

function send(op: string, args: object, done: (reply: Reply) => void): void {
  if (!worker) {
    const { Worker: NodeWorker } = realNode.require('node:worker_threads') as typeof import('node:worker_threads');
    worker = new NodeWorker(realNode.require.resolve(`${__dirname}/storageWorker.js`), {
      workerData: { file },
    });
    worker.on('message', (reply: Reply) => {
      const answer = calls.get(reply.id);
      calls.delete(reply.id);
      answer?.(reply);
    });
  }
  const id = nextId;
  nextId += 1;
  calls.set(id, done);
  worker.postMessage({ id, op, args });
}

/** What the AsyncStorage library's JavaScript finds behind TurboModuleRegistry. */
export const nativeStorage = {
  multiGet(keys: string[], callback: (errors: NativeError[] | null, result?: unknown) => void) {
    send('multiGet', { keys }, ({ error, result }) =>
      error ? callback([{ message: error }]) : callback(null, result),
    );
  },
  multiSet(pairs: [string, string][], callback: (errors?: NativeError[]) => void) {
    send('multiSet', { pairs }, ({ error }) => (error ? callback([{ message: error }]) : callback()));
  },
};

function setBusyTimeout(ms: number): Promise<void> {
  return new Promise((resolve) => send('busyTimeout', { ms }, () => resolve()));
}

/** Faults come from a second connection that really locks the database file. */
export const storageDevice = {
  /** Native calls not answered yet. */
  pendingCalls: () => calls.size,
  held: () => rival !== null,

  /** The stored text, read from the file itself. */
  stored(): string | null {
    reader ??= openDatabase();
    reader.exec('PRAGMA busy_timeout = 2000');
    const row = reader.prepare('SELECT value FROM catalystLocalStorage WHERE key = ?').get(KEY) as
      | { value: string }
      | undefined;
    return row?.value ?? null;
  },

  /** What lies under the key of the copy made before an import. */
  storedBackup(): string | null {
    reader ??= openDatabase();
    const row = reader.prepare('SELECT value FROM catalystLocalStorage WHERE key = ?').get(BACKUP_KEY) as
      | { value: string }
      | undefined;
    return row?.value ?? null;
  },

  /** Puts a save on the device before the first launch. */
  install(text: string | null): void {
    const db = openDatabase();
    db.exec('CREATE TABLE IF NOT EXISTS catalystLocalStorage (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
    if (text !== null) {
      db.prepare('INSERT OR REPLACE INTO catalystLocalStorage VALUES (?, ?)').run(KEY, text);
    }
    db.close();
  },

  /** Writes wait from now on (reads still work): SQLite's own lock wait. */
  async holdWrites(): Promise<void> {
    await setBusyTimeout(LONG_WAIT_MS);
    rival = openDatabase();
    rival.exec('BEGIN IMMEDIATE');
  },
  /** Reads and writes wait from now on. */
  async holdAll(): Promise<void> {
    await setBusyTimeout(LONG_WAIT_MS);
    rival = openDatabase();
    rival.exec('BEGIN EXCLUSIVE');
  },
  /** Every access fails with SQLITE_BUSY from now on. */
  async breakAll(): Promise<void> {
    await setBusyTimeout(50);
    rival = openDatabase();
    rival.exec('BEGIN EXCLUSIVE');
  },
  /** Every write fails with SQLITE_BUSY from now on. */
  async breakWrites(afterMs = 50): Promise<void> {
    await setBusyTimeout(afterMs);
    rival = openDatabase();
    rival.exec('BEGIN IMMEDIATE');
  },
  release(): void {
    rival?.exec('ROLLBACK');
    rival?.close();
    rival = null;
  },

  /**
   * Blocks this thread until the write under way is in the file. JavaScript
   * cannot see its answer: the state a kill right after the commit leaves.
   */
  blockUntilStored(text: string): void {
    const limit = realNode.now() + 10000;
    while (storageDevice.stored() !== text) {
      if (realNode.now() > limit) {
        throw new Error('specular: the write never reached the file');
      }
    }
  },

  async idle(): Promise<void> {
    await waitFor(() => calls.size === 0, 'storage');
  },
  async close(): Promise<void> {
    storageDevice.release();
    reader?.close();
    reader = null;
    await worker?.terminate();
    worker = null;
  },
};
