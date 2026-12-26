/**
 * The native half of AsyncStorage: one thread that runs calls in order on a real
 * SQLite file, with the same table and statements as the library's Android module
 * (AsyncStorageModule.java, ReactDatabaseSupplier.java, SerialExecutor.java).
 */
const { parentPort, workerData } = require('node:worker_threads');
const { DatabaseSync } = require('node:sqlite');

const db = new DatabaseSync(workerData.file);
db.exec('CREATE TABLE IF NOT EXISTS catalystLocalStorage (key TEXT PRIMARY KEY, value TEXT NOT NULL)');

const run = {
  busyTimeout: ({ ms }) => db.exec(`PRAGMA busy_timeout = ${Number(ms)}`),
  multiGet: ({ keys }) => {
    const statement = db.prepare('SELECT value FROM catalystLocalStorage WHERE key = ?');
    return keys.map((key) => [key, statement.get(key)?.value ?? null]);
  },
  multiSet: ({ pairs }) => {
    db.exec('BEGIN EXCLUSIVE');
    try {
      const statement = db.prepare('INSERT OR REPLACE INTO catalystLocalStorage VALUES (?, ?)');
      for (const [key, value] of pairs) {
        statement.run(key, value);
      }
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  },
};

parentPort.on('message', ({ id, op, args }) => {
  try {
    parentPort.postMessage({ id, result: run[op](args) ?? null });
  } catch (error) {
    parentPort.postMessage({ id, error: String(error.message) });
  }
});
