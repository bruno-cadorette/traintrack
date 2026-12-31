/**
 * Writes the trace. Each call of traceEvent in the app becomes one line: the
 * event's own fields plus a snapshot of the app's live state at that moment.
 */
import { AppState } from 'react-native';

import { navigationRef } from '../../src/app/navigation';
import { remindersSupported } from '../../src/app/reminders';
import { getLocalDateKey } from '../../src/game/daily';
import { isLeaderboardConfigured } from '../../src/leaderboard/api';
import { connectTrace, Delivery, probes } from '../../src/specular/trace';
import {
  createEmptyProgress,
  parseProgress,
  ProgressDocument,
  ProgressLoadResult,
} from '../../src/storage/progressStorage';
import { notificationDevice } from './device/notifications';
import { storageDevice } from './device/storage';
import { isPending, realNode } from './node';
import { KeyRecord, ScenarioConfig, ServerRecord, Tables, Values } from './values';

type Entry = { kind: 'hub' | 'game' | 'summary'; mode: string; board: number };
type Route = { key: string; name: string; params?: { mode?: string; puzzleId?: string; date?: string } };
type Detail = Record<string, unknown>;

/** A write the client gave up on, or whose process was killed, that the server has not handled. */
type LateWrite = { op: 'patch' | 'post'; pid: number; body: ServerRecord };

type Rendered = {
  progress: ProgressDocument;
  isLoading: boolean;
  storageError: string | null;
  canPersist: boolean;
  importCount: number;
};

export type ServerAnswer = { status: number; record: object | null; recordId: string };
/** A request as the stub shows it. */
export type HeldRequest = { id: number; method: string; recordId: string; body: object };

/** What a relaunched process has to know about the one that was killed. */
export type Carried = {
  tables: Tables;
  instance: number;
  ticks: number;
  diskBefore: string | null;
  late: LateWrite[];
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
  private late: LateWrite[] = [];
  /** Request of each delivery that the server has not handled yet. */
  private readonly held = new Map<Delivery, HeldRequest | null>();
  /** Set while the harness takes the tree down for a remount. */
  unmounting = false;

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
    this.late = carried?.late ?? [];
    // The app's own listeners come later: what they do follows these two events.
    AppState.addEventListener('change', (status) => {
      if (status === 'active' || status === 'background') {
        this.environment(status === 'active' ? 'Resume' : 'GoAway');
      }
    });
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
      retryable: provider.retryableRef.current,
      retryTimer: this.isSet(provider.retryTimerRef.current),
      unsaved: provider.unsavedRef.current.length,
      reading: provider.readingRef.current !== null,
      imports: probes.imports,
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

  private isSet(timer: unknown): boolean {
    const timers = (setTimeout as unknown as { clock: { timers?: Record<string, unknown> } }).clock.timers ?? {};
    const handle = timer as null | undefined | number | { id?: number };
    const id = handle !== null && typeof handle === 'object' ? (handle.id ?? Number(handle)) : handle;
    return id !== null && id !== undefined && timers[String(id)] !== undefined;
  }

  private session(traceKey: string) {
    const probe = probes.sessions.get(traceKey)!;
    const { values } = this;
    const last = probe.lastDraftRef.current;
    return {
      key: probe.initializedSessionRef.current === null ? -1 : Number(probe.initializedSessionRef.current.split(':')[0]),
      grid: values.grid(probe.puzzle, probe.stateRef.current.grid),
      past: probe.stateRef.current.past.length,
      fut: probe.stateRef.current.future.length,
      latched: probe.completionRequestedRef.current,
      won: probe.wonRef.current,
      hint: probe.hintUsedRef.current,
      act: probe.activeRef.current,
      running: probe.runningSinceRef.current !== null,
      start: probe.startedAtRef.current === null ? 0 : values.instant(probe.startedAtRef.current),
      elapsed: values.duration(probe.elapsedNow()),
      last: last
        ? { on: true, grid: values.grid(probe.puzzle, last.grid), el: values.duration(last.elapsedMs ?? 0) }
        : { on: false, grid: 0, el: 0 },
    };
  }

  private liveSyncs() {
    return probes.reminderSyncs.filter(({ returned }) => !returned);
  }

  private reminders() {
    return {
      scheduled: notificationDevice
        .scheduled()
        .map((date) => [this.values.anyDay(getLocalDateKey(date)), date.getHours()]),
      syncs: this.liveSyncs().length,
    };
  }

  private sends(): Delivery[] {
    return probes.sends.filter(({ open }) => open);
  }

  private submit() {
    return {
      job: probes.job.st,
      settled: this.values.key(probes.leaderboard!.settledKeyRef.current),
      sends: this.sends().length,
      late: this.late.length,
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
    const { context } = detail as { context?: Rendered };
    // A provider that has just been mounted has rendered its initial state.
    const { progress, isLoading, storageError, canPersist, importCount } = context ?? {
      progress: createEmptyProgress(), isLoading: true, storageError: null, canPersist: false, importCount: 0,
    };
    if (isLoading !== probes.isLoading || importCount !== probes.imports) {
      throw new Error('specular: a rendered value differs from the value last set');
    }
    if (probes.reminderToday !== probes.leaderboard!.day) {
      throw new Error('specular: the two syncs rendered different days');
    }
    return {
      doc: this.values.document(progress),
      loading: isLoading,
      err: this.storageError(storageError),
      day: this.values.day(probes.reminderToday!),
      canPersist,
      imports: importCount,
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

      case 'newTicketDay':
        values.registerNewDay(detail.from as ProgressDocument, detail.to as ProgressDocument);
        return;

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
          queued: detail.queued,
          loaded: {
            canPersist: result.canPersist,
            err: this.storageError(result.warning),
            doc: values.document(result.document),
          },
        });
      }
      case 'HydrateApply':
        return this.write(name, { err: this.storageError((detail.result as ProgressLoadResult).warning) });
      case 'SlowWrite':
        return this.write(name, { err: this.storageError(detail.message as string), waits: detail.waits });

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
      case 'EffSubmit': {
        const key = detail.key as string | null;
        if (key !== null) {
          values.registerSubmission(key, detail.document as ProgressDocument);
        }
        return this.write(name, { key: values.key(key), ...this.submit() });
      }

      case 'SyncTurn': {
        const plan = detail.plan as { enabled: boolean; hour: number };
        const skipped = detail.skipped as boolean;
        if (skipped) {
          this.liveSyncs().find((item) => item.plan === plan)!.returned = true;
        }
        return this.write(name, { skipped, plan: { on: plan.enabled, hour: plan.hour }, ...this.reminders() });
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

      case 'SetReminder':
        return this.write(name, { on: detail.on, hour: detail.hour });
      case 'SetPlayerName':
        return this.write(name, { playerName: detail.playerName });
      case 'ImportBackup':
        return this.write(name, { imported: values.document(detail.imported as ProgressDocument) });
      case 'Import':
        return this.write(name, {
          imported: values.document(detail.imported as ProgressDocument),
          backup: this.backup(),
        });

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
      case 'BackToMenu':
      case 'BackToMap':
      case 'OpenMenu':
        // Going from one menu to another leaves the merged stack as it was.
        return JSON.stringify(this.routes().merged) === this.lastStack ? undefined : this.write(name);

      case 'LeaveSession': {
        const { position } = this.routes();
        const at = position.get(detail.traceKey as string);
        if (this.unmounting) {
          return; // part of Remount
        }
        if (at === undefined) {
          // Taken off the stack: only a saved draft can be seen.
          const { mode, puzzle, date: day } = probes.sessions.get(detail.traceKey as string)!;
          return detail.saved
            ? this.write('LeaveClosed', { mode, board: values.board(mode, puzzle.id, day) })
            : undefined;
        }
        return this.write(name, { at, sess: this.session(detail.traceKey as string) });
      }
      case 'InitSession':
      case 'ReturnKeeps':
      case 'ReturnSession':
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

      case 'TimerFires':
        return this.write(name, { key: values.key(detail.key as string), ...this.submit() });
      case 'SendStarts': {
        const delivery = this.sends().find((item) => !this.held.has(item));
        if (delivery) {
          this.held.set(delivery, null);
        }
        return this.write(name, { key: values.key(detail.key as string), ...this.submit() });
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

  /** `delivery` has just taken an answer, or an error, in. */
  private answered(name: string, detail: Detail): void {
    const delivery = detail.delivery as Delivery;
    const { op } = delivery;
    // A delivery that just ended is closed already, but stood in the list before.
    const send = 1 + probes.sends.filter((item) => item.open || item === delivery).indexOf(delivery);
    const answer = (detail.answer as string | undefined) ?? delivery.answer ?? 'ok';
    const request = this.held.get(delivery) ?? null;
    if (name === 'ClientTimeout' && op !== 'get' && !this.isHandled(delivery)) {
      this.late.push(this.lateWrite(delivery));
    }
    this.held.set(delivery, null);
    this.handled.delete(delivery);
    if (detail.next) {
      delivery.op = detail.next as Delivery['op'];
      if (!delivery.open) {
        throw new Error('specular: a closed delivery goes on');
      }
    }
    void request;
    this.write(name, {
      send,
      op,
      key: this.values.key(delivery.key),
      ...(name === 'ClientSees' ? { answer } : {}),
      ...this.submit(),
    });
  }

  private readonly handled = new Set<Delivery>();
  private isHandled(delivery: Delivery): boolean {
    return this.handled.has(delivery);
  }
  /** The write a delivery has on its way, from the request the stub holds. */
  private lateWrite(delivery: Delivery): LateWrite {
    const request = this.held.get(delivery);
    if (!request) {
      throw new Error('specular: list the held requests (app.requests) before giving one up');
    }
    return this.lateRecord(request);
  }
  private lateRecord({ method, recordId, body }: HeldRequest): LateWrite {
    return {
      op: method === 'PATCH' ? 'patch' : 'post',
      pid: this.values.recordOwner(recordId),
      body: this.values.record(recordId, body as never),
    };
  }

  /** Requests the stub holds: matches them with the open deliveries, oldest first. */
  sees(requests: HeldRequest[]): void {
    const taken = new Set([...this.held.values()].map((request) => request?.id));
    for (const delivery of this.sends()) {
      if (this.held.get(delivery) || this.isHandled(delivery)) {
        continue;
      }
      const method = { get: 'GET', patch: 'PATCH', post: 'POST' }[delivery.op];
      const request = requests.find((item) => item.method === method && !taken.has(item.id));
      if (request) {
        taken.add(request.id);
        this.held.set(delivery, request);
      }
    }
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

  /** The stub carried a request out. */
  serverHandles(request: HeldRequest, answer: ServerAnswer): void {
    const record = this.values.record(answer.recordId, answer.record as never);
    const deliveries = this.sends();
    const at = deliveries.findIndex((delivery) => this.held.get(delivery)?.id === request.id);
    if (at < 0) {
      const { op, pid, body } = this.lateRecord(request);
      const index = this.late.findIndex((item) => JSON.stringify(item) === JSON.stringify({ op, pid, body }));
      if (index < 0) {
        throw new Error('specular: the server handled a request nobody made');
      }
      this.late.splice(index, 1);
      this.write('ServerHandlesLate', { op, pid, body, record, ...this.submit() });
      return;
    }
    const delivery = deliveries[at]!;
    this.handled.add(delivery);
    this.write('ServerHandles', {
      send: at + 1,
      op: delivery.op,
      key: this.values.key(delivery.key),
      answer: answer.status === 200 ? 'ok' : String(answer.status),
      record,
      ...this.submit(),
    });
  }

  private backup(): string {
    const text = storageDevice.storedBackup();
    return text === null ? 'none' : this.disk(text).kind;
  }

  carry(): Carried {
    return {
      tables: this.values.tables,
      instance: this.instance,
      ticks: this.ticks,
      diskBefore: storageDevice.stored(),
      late: [
        ...this.late,
        ...this.sends()
          .filter((delivery) => delivery.op !== 'get' && !this.isHandled(delivery))
          .map((delivery) => this.lateWrite(delivery)),
      ],
    };
  }
}
