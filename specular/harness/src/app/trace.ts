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
import type { ProgressDocument, ProgressLoadResult, SavedDraft } from '../storage/progressStorage';
import type { GameState, PuzzleDefinition } from '../game/types';

type Ref<T> = { current: T };

export type SessionProbe = {
  mode: string;
  puzzle: PuzzleDefinition;
  date?: string;
  stateRef: Ref<GameState>;
  startedAtRef: Ref<number | null>;
  hintUsedRef: Ref<boolean>;
  completionRequestedRef: Ref<boolean>;
  initializedSessionRef: Ref<string | null>;
  wonRef: Ref<boolean>;
  activeRef: Ref<boolean>;
  runningSinceRef: Ref<number | null>;
  lastDraftRef: Ref<Pick<SavedDraft, 'grid' | 'elapsedMs'> | null>;
  elapsedNow: () => number;
};

/** Where the send effect of LeaderboardSync stands: its own closure variables. */
export type LeaderboardJob = {
  st: 'none' | 'delay' | 'retry' | 'queued' | 'sending';
  key: string | null;
};
/** One call of deliver() and the request it waits for. */
export type Delivery = {
  key: string;
  op: 'get' | 'patch' | 'post';
  open: boolean;
  /** Answer of a request that ended the delivery without another one. */
  answer?: string;
  timedOut?: boolean;
};

export const probes = {
  /** Refs of the mounted ProgressProvider. */
  provider: null as null | {
    progressRef: Ref<ProgressDocument>;
    canPersistRef: Ref<boolean>;
    retryableRef: Ref<boolean>;
    retryTimerRef: Ref<unknown>;
    unsavedRef: Ref<unknown[]>;
    readingRef: Ref<Promise<void> | null>;
  },
  /** The value of `isLoading` last given to React: useState(true), then setIsLoading. */
  isLoading: true,
  /** Calls of setImportCount by the mounted provider. */
  imports: 0,
  /** Reads progressStorage's module-level `waitingWrite`. */
  waitingWrite: (): { document: ProgressDocument } | null => null,
  /** The promise of the last storage.setItem call, the very one writeAfter awaits. */
  setItem: null as Promise<void> | null,
  /** How the setItem call that just settled ended. */
  writeEnded: 'FinishWrite',
  /** Set by loadProgress when a queued save answered it, until HydrateRead is emitted. */
  queuedLoad: null as ProgressLoadResult | null,
  /** DailyReminderSync's `today` as last rendered. */
  reminderToday: null as string | null,
  /** Syncs asked for, with the plan each one was given. */
  reminderSyncs: [] as { plan: object; returned: boolean }[],
  /** LeaderboardSync: its ref and the day of its last render. */
  leaderboard: null as null | { settledKeyRef: Ref<string | null>; day: string },
  job: { st: 'none', key: null } as LeaderboardJob,
  sends: [] as Delivery[],
  /** The delivery whose first request is being made in this turn. */
  startingSend: null as Delivery | null,
  /** useGame's refs per route key; tutorial boards are left out. */
  sessions: new Map<string, SessionProbe>(),
  /** Whether the last saveOnLeave call saved a draft. */
  leaveSaved: false,
};

export type TraceSink = (name: string, detail: Record<string, unknown>) => void;

let sink: TraceSink | null = null;

export function connectTrace(next: TraceSink | null): void {
  sink = next;
}

export function traceEvent(name: string, detail: Record<string, unknown> = {}): void {
  sink?.(name, detail);
}

export function traceLoadResult(
  name: 'HydrateRead' | 'HydrateReadFail',
  result: ProgressLoadResult,
): ProgressLoadResult {
  traceEvent(name, { result, queued: false });
  return result;
}

/** HydrateRead of a save that was still queued: loadProgress answers in the turn it is called. */
export function traceQueuedLoad(): void {
  const result = probes.queuedLoad;
  if (result) {
    probes.queuedLoad = null;
    traceEvent('HydrateRead', { result, queued: true });
  }
}

/** api.ts: the delivery that is calling, known only in the turn it starts. */
export function takeDelivery(): Delivery | undefined {
  const delivery = probes.startingSend ?? undefined;
  probes.startingSend = null;
  return delivery;
}

/** api.ts: the GET was answered and another request follows. */
export function traceAnswer(
  delivery: Delivery | undefined,
  answer: string,
  next: 'patch' | 'post',
): void {
  if (delivery) {
    traceEvent('ClientSees', { delivery, answer, next });
  }
}

/** Event name of a delivery that failed, from what `request` saw (api.ts). */
export function rejectionEvent(
  delivery: Delivery,
  error: unknown,
): 'ClientSees' | 'ClientTimeout' | 'NetworkFails' {
  const seen = error as { status?: number; code?: string } | null;
  if (seen?.code === 'conflict' || seen?.status === 400) {
    delivery.answer = seen.status === 400 ? '400' : '404';
    return 'ClientSees';
  }
  return delivery.timedOut ? 'ClientTimeout' : 'NetworkFails';
}
