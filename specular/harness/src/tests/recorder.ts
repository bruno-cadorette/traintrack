/**
 * Writes the trace. Each call of traceEvent in the app becomes one line: the
 * event's own fields plus a snapshot of the app's live state at that moment.
 */
import { AppState } from 'react-native';

import { navigationRef } from '../../src/app/navigation';
import { remindersSupported } from '../../src/app/reminders';
import { getLocalDateKey } from '../../src/game/daily';
import { isLeaderboardConfigured } from '../../src/leaderboard/api';
import { connectTrace, probes } from '../../src/specular/trace';
import {
  createEmptyProgress,
  parseProgress,
  ProgressDocument,
  ProgressLoadResult,
} from '../../src/storage/progressStorage';
import { notificationDevice } from './device/notifications';
import { storageDevice } from './device/storage';
import { isPending, realNode } from './node';
import { KeyRecord, ScenarioConfig, Tables, Values } from './values';

type Entry = { kind: 'hub' | 'game' | 'summary'; mode: string; board: number };
type Route = { key: string; name: string; params?: { mode?: string; puzzleId?: string; date?: string } };
type Detail = Record<string, unknown>;

/** One submitScore call: `promise` is its own, `handled` says whether the server is done with it. */
type LiveSubmission = { submission: object; key: KeyRecord; promise: Promise<void> | null; handled: boolean };

export type ServerAnswer = { status: number; record: object | null; recordId: string };

/** What a relaunched process has to know about the one that was killed. */
export type Carried = {
  tables: Tables;
  instance: number;
  ticks: number;
  diskBefore: string | null;
  orphans: KeyRecord[];
};

const fs = realNode.require('node:fs') as typeof import('node:fs');

export class Recorder {
  readonly values: Values;
  readonly events: string[] = [];
  readonly failures: unknown[] = [];
  instance: number;
  ticks: number;
  /** Text handed to the last setItem call. */
  written: string | null = null;
  private lastStack: string;
  private submissions: LiveSubmission[] = [];

  constructor(
    private readonly file: string,
    config: ScenarioConfig,
    private readonly notifGranted: boolean,
    tables: Tables,
    private readonly carried: Carried | null,
  ) {
    this.values = new Values(config, tables);
    this.instance = carried?.instance ?? 0;
    this.ticks = carried?.ticks ?? 0;
    this.lastStack = JSON.stringify([{ kind: 'hub', mode: '', board: 0 }]);
    this.submissions = (carried?.orphans ?? []).map((key) => ({ submission: {}, key, promise: null, handled: false }));
    connectTrace((name, detail) => {
      try {
        this.receive(name, detail);
      } catch (error) {
        // The app may catch what is thrown here; the scenario must still fail.
        this.failures.push(error);
        throw error;
      }
    });
  }

  config(record: boolean): void {
    const { modes, levels, maxDay, day, gridMax, cosmeticPrice } = this.values.config;
    this.line({
      tag: 'config',
      config: {
        modes, levels, maxDay, day, gridMax,
        targetTime: 0,
        cosmeticPrice,
        reminders: remindersSupported(),
        notifGranted: this.notifGranted,
        leaderboard: isLeaderboardConfigured(),
        strictMode: false,
        disk: this.disk(),
        record,
      },
    });
  }

  private line(value: object): void {
    fs.appendFileSync(this.file, `${JSON.stringify(value)}\n`);
  }

  // --- snapshots -----------------------------------------------------------------

  private routes(): { routes: Route[]; merged: Entry[]; position: Map<string, number> } {
    const routes = (navigationRef.isReady() ? (navigationRef.getRootState()?.routes ?? []) : []) as Route[];
    const merged: Entry[] = [{ kind: 'hub', mode: '', board: 0 }];
    const position = new Map<string, number>();
    for (const { key, name, params } of routes) {
      if (name === 'Game' || name === 'DailySummary') {
        const mode = name === 'Game' ? params!.mode! : 'daily';
        merged.push({
          kind: name === 'Game' ? 'game' : 'summary',
          mode,
          board: this.values.board(mode, params!.puzzleId!, params!.date),
        });
      } else if (merged[merged.length - 1]!.kind !== 'hub') {
        merged.push({ kind: 'hub', mode: '', board: 0 });
      }
      position.set(key, merged.length);
    }
    return { routes, merged, position };
  }

  private state() {
    const { provider } = probes;
    if (!provider) {
      throw new Error('specular: no provider is mounted');
    }
    const waiting = probes.waitingWrite();
    const doc = this.values.document(provider.progressRef.current);
    return {
      doc,
      loading: probes.isLoading,
      canPersist: provider.canPersistRef.current,
      waiting: waiting !== null,
      // Only when a write waits: the snapshot it will store.
      ...(waiting ? { waitingDoc: this.values.document(waiting.document) } : {}),
      inflight: probes.setItem !== null && isPending(probes.setItem),
      now: this.values.day(getLocalDateKey()),
      app: AppState.currentState === 'active' ? 'active' : 'away',
      stack: this.routes().merged,
    };
  }

  /** The save as it lies in the database file, read back with the app's own parser. */
  disk(text: string | null = storageDevice.stored()) {
    const empty = () => this.values.document(createEmptyProgress());
    if (text === null) {
      return { kind: 'absent', doc: empty() };
    }
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      return { kind: 'bad', doc: empty() };
    }
    const parsed = parseProgress(value);
    const kind = !parsed.warning ? 'ok' : parsed.recovered ? 'partial' : 'bad';
    return { kind, doc: this.values.document(parsed.document) };
  }

  private session(traceKey: string) {
    const probe = probes.sessions.get(traceKey)!;
    return {
      grid: this.values.grid(probe.puzzle, probe.stateRef.current.grid),
      past: probe.stateRef.current.past.length,
      fut: probe.stateRef.current.future.length,
      latched: probe.completionRequestedRef.current,
      hint: probe.hintUsedRef.current,
      start: this.values.instant(probe.startedAtRef.current!),
    };
  }

  private liveSyncs() {
    return probes.reminderSyncs.filter(({ promise, returned }) => !returned && isPending(promise));
  }

  private reminders() {
    return {
      scheduled: notificationDevice
        .scheduled()
        .map((date) => [this.values.anyDay(getLocalDateKey(date)), date.getHours()]),
      syncs: this.liveSyncs().length,
    };
  }

  /** Alive: the client still waits for it, or it gave up and the server has not handled it. */
  private liveSubmissions(): LiveSubmission[] {
    return this.submissions.filter(({ promise, handled }) => (promise && isPending(promise)) || !handled);
  }

  private submit() {
    const timers = (setTimeout as unknown as { clock: { timers?: Record<string, unknown> } }).clock.timers ?? {};
    const timer = probes.submitTimer as null | { id?: number };
    const id = timer === null ? null : typeof timer === 'object' ? (timer.id ?? Number(timer)) : timer;
    return {
      timer: id !== null && timers[String(id)] !== undefined,
      lastSent: this.values.key(probes.leaderboard!.lastSentRef.current),
      reqs: this.liveSubmissions().length,
    };
  }

  // --- events --------------------------------------------------------------------

  write(name: string, fields: Detail = {}): void {
    const state = this.state();
    this.lastStack = JSON.stringify(state.stack);
    this.events.push(name);
    this.line({ tag: 'trace', ts: realNode.now().toFixed(3), event: { name, state, ...fields } });
  }

  private storageError(message: string | null | undefined): string {
    if (!message) {
      return 'none';
    }
    const kinds: [string, string][] = [
      ['indisponible', 'unavailable'],
      ['illisible', 'unreadable'],
      ['pas compatibles', 'unreadable'],
      ['invalides ont été ignorées', 'partial'],
      ['n’a pas pu être sauvegardée', 'notSaved'],
    ];
    const kind = kinds.find(([text]) => message.includes(text));
    if (!kind) {
      throw new Error(`specular: unknown storage message "${message}"`);
    }
    return kind[1];
  }

  private rendered(detail: Detail) {
    const { document, isLoading, storageError } = detail as {
      document: ProgressDocument;
      isLoading: boolean;
      storageError: string | null;
    };
    if (isLoading !== probes.isLoading) {
      throw new Error('specular: the rendered isLoading differs from the value last set');
    }
    return {
      doc: this.values.document(document),
      loading: isLoading,
      err: this.storageError(storageError),
      today: this.values.day(probes.reminderToday!),
      day: this.values.day(probes.leaderboard!.day),
    };
  }

  private receive(name: string, detail: Detail): void {
    const { values } = this;
    const date = (key: string) => values.day(detail[key] as string);
    switch (name) {
      case 'newFreePuzzleId': {
        const { freeIds } = values.tables;
        freeIds[detail.id as string] ??= 1 + Object.values(freeIds).filter((number) => number < 50).length;
        return;
      }

      case 'reminderSyncFailed':
        // The app swallows it by design; no scenario makes the notification module fail.
        throw detail.error;

      case 'ProviderMount': {
        this.instance += 1;
        if (this.instance === 1) {
          return;
        }
        const relaunched = this.carried !== null && this.instance === this.carried.instance + 1;
        const disk = storageDevice.stored();
        this.write(relaunched ? 'Crash' : 'Remount', {
          ...(relaunched ? { applied: disk !== this.carried!.diskBefore } : {}),
          disk: this.disk(disk),
          ui: this.rendered(detail),
          ...this.reminders(),
          ...this.submit(),
        });
        return;
      }

      case 'StartWrite':
        this.written = detail.written as string;
        return this.write(name, {
          written: values.document(parseProgress(JSON.parse(detail.written as string)).document),
        });
      case 'FinishWrite':
      case 'FailWrite':
        return this.write(name, { disk: this.disk() });

      case 'HydrateRead':
      case 'HydrateReadFail': {
        const result = detail.result as ProgressLoadResult;
        return this.write(name, {
          load: 1 + probes.loads.indexOf(detail.load as object),
          loads: probes.loads.length,
          loaded: {
            canPersist: result.canPersist,
            err: this.storageError(result.warning),
            doc: values.document(result.document),
          },
        });
      }
      case 'HydrateApply': {
        const result = detail.result as ProgressLoadResult;
        const load = probes.loadOf.get(result)!;
        const position = 1 + probes.loads.indexOf(load);
        probes.loads = probes.loads.filter((item) => item !== load);
        return this.write(name, {
          load: position,
          loads: probes.loads.length,
          err: this.storageError(result.warning),
        });
      }

      case 'Render':
        return this.write(name, { ui: this.rendered(detail) });
      case 'EffReminder': {
        const plan = detail.plan as { enabled: boolean; hour: number; streak: number; todayDone: boolean };
        return this.write(name, {
          plan: {
            on: plan.enabled, hour: plan.hour, streak: plan.streak,
            today: date('today'), done: plan.todayDone,
          },
          ...this.reminders(),
        });
      }
      case 'EffPlayerId':
        values.tables.playerIds[detail.playerId as string] ??= this.instance;
        return this.write(name);
      case 'EffTicketDay':
        values.registerDayStart(
          detail.date as string, detail.startTickets as number, detail.document as ProgressDocument,
        );
        return this.write(name);
      case 'EffSubmit': {
        const key = detail.key as string | null;
        if (key !== null) {
          values.registerSubmission(key, detail.document as ProgressDocument);
        }
        return this.write(name, { key: values.key(key), ...this.submit() });
      }

      case 'CancelDone': {
        const plan = detail.plan as { enabled: boolean; hour: number };
        // Section 2.7: a sync that will schedule reports the cancel itself, any other its return.
        const schedules = plan.enabled && this.notifGranted;
        if (schedules === detail.returning) {
          return;
        }
        return this.sync(name, plan, detail.returning as boolean);
      }
      case 'ScheduleDone':
        return this.sync(name, detail.plan as { enabled: boolean; hour: number }, true);

      case 'Resume':
        return this.write(name, { today: date('today') });

      case 'SetReminder':
        return this.write(name, { on: detail.on, hour: detail.hour });
      case 'SetPlayerName':
        return this.write(name, { playerName: detail.playerName });
      case 'Import':
        return this.write(name, { imported: values.document(detail.imported as ProgressDocument) });

      case 'ReopenMenu': {
        const { routes } = this.routes();
        const below = routes[routes.length - 2]?.name;
        if (below === 'Game' || below === 'DailySummary') {
          return; // reported as OpenMenu
        }
        return this.write(name, { today: date('today') });
      }
      case 'OpenDaily':
        return this.write(name, { from: detail.from, board: date('board'), today: date('today') });
      case 'OpenArchive':
        return this.write(name, { board: date('board'), today: date('today') });
      case 'OpenCampaign':
        return this.write(name, { board: values.level(detail.puzzleId as string) });
      case 'Back':
      case 'OpenMenu':
        // Going from one menu to another leaves the merged stack as it was.
        return JSON.stringify(this.routes().merged) === this.lastStack ? undefined : this.write(name);

      case 'InitSession':
      case 'SolvedEffect': {
        const at = this.routes().position.get(detail.traceKey as string);
        return this.write(name, { at, sess: this.session(detail.traceKey as string) });
      }
      case 'Move':
      case 'Undo':
      case 'Redo':
      case 'Restart':
      case 'MarkHintUsed':
        return this.write(name, { sess: this.session(detail.traceKey as string) });

      case 'TimerFires': {
        const submission = detail.submission as object;
        const key = values.key(detail.key as string);
        this.submissions.push({ submission, key, promise: detail.sent as Promise<void>, handled: false });
        return this.write(name, { key, ...this.submit() });
      }
      case 'ClientSees':
      case 'ClientTimeout':
      case 'NetworkFails':
        return this.answered(name, detail);

      default:
        // SetPreference, CommitOther, BuyCosmetic, OpenWeekly, OpenHell, OpenFree, ResumeFree,
        // ShowSummary, ReplayDaily, NextBoard: the state says it all.
        return this.write(name);
    }
  }

  private sync(name: string, plan: { enabled: boolean; hour: number }, returning: boolean): void {
    const running = this.liveSyncs();
    const entry = running.find((item) => item.plan === plan)!;
    // The code has reached the end of the function; only its promise is still open.
    entry.returned = returning;
    this.write(name, {
      sync: 1 + running.indexOf(entry),
      plan: { on: plan.enabled, hour: plan.hour },
      ...this.reminders(),
    });
  }

  private answered(name: string, detail: Detail): void {
    const entry = this.submissions.find(({ submission }) => submission === detail.submission)!;
    // Its own promise has settled by now, except for a 404 (the POST comes next).
    const live = this.submissions.filter(
      (item) => item === entry || (item.promise && isPending(item.promise)) || !item.handled,
    );
    const method = probes.requestMethod.get(entry.submission);
    if (name === 'NetworkFails') {
      entry.handled = true; // it never reached the server's data
    } else if (detail.answer === '404') {
      entry.handled = false; // the POST that follows is a new request to handle
    }
    this.write(name, {
      req: 1 + live.indexOf(entry),
      key: entry.key,
      method,
      ...(name === 'ClientSees' ? { answer: detail.answer } : {}),
      ...this.submit(),
    });
  }

  // --- events of the environment (instrumentation-spec.md, 2.9 and ServerHandles) ---------

  environment(name: string, fields: Detail = {}): void {
    const withReminders = ['Midnight', 'DateStepBack', 'ReminderHourPasses'].includes(name);
    this.write(name, {
      ...(name === 'HangWrite' ? { disk: this.disk() } : {}),
      ...(withReminders ? this.reminders() : {}),
      ...fields,
    });
  }

  tick(): void {
    this.ticks += 1;
    this.write('Tick', { clock: this.ticks });
  }

  serverHandles(request: { method: string; key: KeyRecord }, answer: ServerAnswer): void {
    const live = this.liveSubmissions();
    const method = request.method === 'PATCH' ? 'patch' : 'post';
    const sameKey = (key: KeyRecord) => JSON.stringify(key) === JSON.stringify(request.key);
    const entry = live.find(
      ({ submission, key, handled }) =>
        !handled && sameKey(key) && (probes.requestMethod.get(submission) ?? method) === method,
    );
    if (!entry) {
      throw new Error('specular: the server handled a request no submission made');
    }
    const req = 1 + live.indexOf(entry);
    entry.handled = true;
    this.write('ServerHandles', {
      req,
      key: entry.key,
      method,
      answer: answer.status === 200 ? 'ok' : String(answer.status),
      record: answer.record
        ? this.values.submission(answer.recordId, answer.record as never)
        : { pid: 0, name: '', day: 0, total: 0, dayT: 0 },
      ...this.submit(),
    });
  }

  carry(): Carried {
    return {
      tables: this.values.tables,
      instance: this.instance,
      ticks: this.ticks,
      diskBefore: storageDevice.stored(),
      orphans: this.submissions.filter(({ handled }) => !handled).map(({ key }) => key),
    };
  }
}
