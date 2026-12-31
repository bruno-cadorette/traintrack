/** Real Node facilities handed over by jest/environment.js. */
type NodeAccess = {
  process: NodeJS.Process;
  require: NodeJS.Require;
  fetch: typeof fetch;
  immediate: () => Promise<void>;
  now: () => number;
};

declare global {
  // eslint-disable-next-line no-var
  var __node: NodeAccess;
}

export const realNode = globalThis.__node;

/** Working directory of the running scenario: storage file, notifications, session. */
export const deviceDir = realNode.process.env.SPECULAR_DEVICE_DIR ?? '';
export const traceDir = realNode.process.env.SPECULAR_TRACE_DIR ?? '';
export const phase = Number(realNode.process.env.SPECULAR_PHASE ?? '1');

/** Whether a promise is still pending, read from the engine (nothing else can tell synchronously). */
export function isPending(promise: Promise<unknown>): boolean {
  return realNode.require('node:util').inspect(promise, { depth: 0 }).includes('<pending>');
}

/** Lets real I/O callbacks (storage worker, sockets) run until `done`. */
export async function waitFor(done: () => boolean, what: string, timeoutMs = 20000): Promise<void> {
  const limit = realNode.now() + timeoutMs;
  while (!done()) {
    if (realNode.now() > limit) {
      throw new Error(`specular: timed out waiting for ${what}`);
    }
    await realNode.immediate();
  }
}
