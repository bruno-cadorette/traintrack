/**
 * Specular trace probes (added by harness/apply.sh, not part of TrainTrack).
 *
 * The instrumented code hands its OWN refs, handles and promises to `probes`
 * and calls `traceEvent` at the points named in instrumentation-spec.md. The
 * recorder (tests/specular/recorder.ts) reads the probes at that moment and
 * writes one NDJSON line. Without a recorder every call here is a no-op.
 *
 * This file imports nothing from the app, so it cannot change module order.
 */
import type { ProgressDocument, ProgressLoadResult } from '../storage/progressStorage';
import type { GameState, PuzzleDefinition } from '../game/types';

type Ref<T> = { current: T };

export type SessionProbe = {
  mode: string;
  puzzle: PuzzleDefinition;
  stateRef: Ref<GameState>;
  startedAtRef: Ref<number | null>;
  hintUsedRef: Ref<boolean>;
  completionRequestedRef: Ref<boolean>;
};

export const probes = {
  /** Refs of the mounted ProgressProvider. */
  provider: null as null | {
    progressRef: Ref<ProgressDocument>;
    canPersistRef: Ref<boolean>;
  },
  /** The value of `isLoading` last given to React: useState(true), then setIsLoading. */
  isLoading: true,
  /** Reads progressStorage's module-level `waitingWrite`. */
  waitingWrite: (): { document: ProgressDocument } | null => null,
  /** The promise of the last storage.setItem call, the very one writeAfter awaits. */
  setItem: null as Promise<void> | null,
  /** loadProgress calls whose result was not applied yet, oldest first. */
  loads: [] as object[],
  loadOf: new WeakMap<ProgressLoadResult, object>(),
  /** DailyReminderSync's `today` as last rendered. */
  reminderToday: null as string | null,
  /** Promises returned by syncDailyReminders, with the plan each one was given. */
  reminderSyncs: [] as { plan: object; promise: Promise<void>; returned: boolean }[],
  /** LeaderboardSync: its ref, the `day` of its last render and its 2 s timer. */
  leaderboard: null as null | { lastSentRef: Ref<string | null>; day: string },
  submitTimer: null as unknown,
  /** Method of the request a submission is waiting for. */
  requestMethod: new WeakMap<object, 'patch' | 'post'>(),
  /** useGame's refs per route key; tutorial boards are left out. */
  sessions: new Map<string, SessionProbe>(),
};

export type TraceSink = (name: string, detail: Record<string, unknown>) => void;

let sink: TraceSink | null = null;

export function connectTrace(next: TraceSink | null): void {
  sink = next;
}

export function traceEvent(name: string, detail: Record<string, unknown> = {}): void {
  sink?.(name, detail);
}

/** Registers a loadProgress call; HydrateRead and HydrateApply refer to it. */
export function traceLoad(): object {
  const load = {};
  probes.loads.push(load);
  return load;
}

export function traceLoadResult(
  name: 'HydrateRead' | 'HydrateReadFail',
  load: object,
  result: ProgressLoadResult,
): ProgressLoadResult {
  probes.loadOf.set(result, load);
  traceEvent(name, { load, result });
  return result;
}

/** Event name of a rejected submission, from what `request` saw (api.ts). */
export function rejectionEvent(error: unknown): 'ClientSees' | 'ClientTimeout' | 'NetworkFails' {
  const seen = error as { status?: number; traceAborted?: boolean } | null;
  if (seen?.status === 400) {
    return 'ClientSees';
  }
  return seen?.traceAborted ? 'ClientTimeout' : 'NetworkFails';
}
