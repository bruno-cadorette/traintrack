/**
 * Drives the real <App />: taps its buttons, draws on its board, moves the
 * clock, and controls the phone and the server around it.
 */
import { act, cleanup, fireEvent, render, within } from '@testing-library/react-native';
import { DeviceEventEmitter } from 'react-native';

import App from '../../App';
import { t, TranslationKey, TranslationValues } from '../../src/app/locale';
import { navigationRef } from '../../src/app/navigation';
import { CAMPAIGN_LEVELS } from '../../src/content/campaignLevels';
import { getDailySelectionForDate } from '../../src/content/daily';
import { getHintAction, getMostObviousHint } from '../../src/content/hints';
import { getPuzzleById } from '../../src/content/puzzles';
import { FEATURES } from '../../src/app/features';
import { formatDateKey } from '../../src/game/daily';
import { getUnlockedAchievementIds } from '../../src/game/achievements';
import { createGameState, drawPathGrid, gameReducer } from '../../src/game/reducer';
import { createInitialGrid, isFixedCell, sameCell } from '../../src/game/rules';
import { Grid, PuzzleDefinition, TERRAINS } from '../../src/game/types';
import { getEarnedTickets } from '../../src/game/wallet';
import { getWeeklySelection } from '../../src/content/weekly';
import { LEADERBOARD_URL } from '../../src/leaderboard/config';
import { getLeaderboardStats } from '../../src/leaderboard/stats';
import { connectTrace, probes } from '../../src/specular/trace';
import { createEmptyProgress, ProgressDocument, serializeProgress } from '../../src/storage/progressStorage';
import { exportSaveCode } from '../../src/storage/saveCode';
import { pressDialogButton } from './device/phone';
import { notificationDevice } from './device/notifications';
import { storageDevice } from './device/storage';
import { deviceDir, phase, realNode, traceDir, waitFor } from './node';
import { Carried, HeldRequest, Recorder } from './recorder';
import { recordIdOf, server, ServerRequest } from './server';
import { solutionGrid } from '../routeSolution';
import { countRight, ScenarioConfig, Tables } from './values';

type Node = ReturnType<typeof render>['UNSAFE_root'];

const fs = realNode.require('node:fs') as typeof import('node:fs');
const SESSION = `${deviceDir}/session.json`;
const LANGUAGE = 'fr';
const DAY_MS = 24 * 60 * 60 * 1000;

/** Monday, day 1 of every scenario. */
const BASE = { year: 2026, month: 11, day: 2 };
const HOME_TZ = 'Etc/GMT+5';

export type Options = Partial<ScenarioConfig> & {
  /** What is stored at launch: a save, raw text, or nothing (first launch ever). */
  save?: ProgressDocument | string | null;
  /** Changes the stored text of `save`, for a save that is partly invalid. */
  damage?: (text: string) => string;
  /** Local time of the first launch. */
  at?: string;
  notifGranted?: boolean;
  /** The server already holds what the save gives on the first day. */
  record?: boolean;
};

type Session = Carried & { clock: number; tz: string };

/** State of the phone's storage while the app starts. */
export type StorageAtLaunch = 'fine' | 'slow' | 'broken';

function setTimeZone(tz: string): void {
  realNode.process.env.TZ = tz;
}

export function label(key: TranslationKey, values?: TranslationValues): string {
  return t(LANGUAGE, key, values);
}

export function dateOf(day: number): string {
  const date = new Date(BASE.year, BASE.month - 1, BASE.day + day - 1);
  return formatDateKey(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

// --- saves -----------------------------------------------------------------------------

/** A returning player: tutorial done, grounds met, an id, the ticket day of `day` begun. */
export function save(day: number, change: (document: ProgressDocument) => void = () => undefined, playerId: string | null = 'savedplayer0000000000001'): ProgressDocument {
  const document = { ...createEmptyProgress(), tutorialSeen: true, seenTerrains: [...TERRAINS], playerId };
  change(document);
  document.seenAchievements = getUnlockedAchievementIds(document);
  document.ticketDay ??= { date: dateOf(day), startTickets: getEarnedTickets(document) };
  return document;
}

export const boards = {
  daily: (day: number) => getPuzzleById(getDailySelectionForDate(dateOf(day)).puzzleId)!,
  weekly: (day: number) => getPuzzleById(getWeeklySelection(dateOf(day)).puzzleId)!,
  campaign: (level: number) => getPuzzleById(CAMPAIGN_LEVELS[level - 1]!.id)!,
  hell: (level: number) => getPuzzleById(`hell-${level}`)!,
  byId: (id: string) => getPuzzleById(id)!,
};

/** The board with the first part of its route laid by the game's own reducer. */
export function gridAt(puzzle: PuzzleDefinition, share: number): Grid {
  const route = routeOf(puzzle);
  const initial = createInitialGrid(puzzle);
  if (share >= 1) {
    return drawPathGrid(puzzle, initial, route);
  }
  for (let end = 1; end < route.length; end += 1) {
    const grid = drawPathGrid(puzzle, initial, route.slice(0, end + 1));
    const { right, total } = countRight(puzzle, grid);
    if (right / total >= share) {
      return grid;
    }
  }
  throw new Error('specular: no such share');
}

/** A board on which the player has marked cells until the next hint is sure enough to lay a rail. */
export function gridBeforeRailHint(puzzle: PuzzleDefinition): Grid {
  let state = createGameState(puzzle);
  for (let marks = 0; marks < 200; marks += 1) {
    const action = getHintAction(puzzle, state.grid, getMostObviousHint(puzzle, state.grid, LANGUAGE));
    if (!action) {
      break;
    }
    const next = gameReducer(state, { type: 'setCell', ...action }, puzzle);
    if (countRight(puzzle, next.grid).right > countRight(puzzle, state.grid).right) {
      return state.grid;
    }
    state = next;
  }
  throw new Error(`specular: no hint lays a rail on ${puzzle.id}`);
}

export function routeOf(puzzle: PuzzleDefinition): number[] {
  return puzzle.solution!.map(({ row, column }) => row * puzzle.columns + column);
}

/** Milliseconds of a local clock time on a scenario day. */
export function timeOf(day: number, clock: string): number {
  const [hours, minutes, seconds = 0] = clock.split(':').map(Number) as [number, number, number?];
  return new Date(BASE.year, BASE.month - 1, BASE.day + day - 1, hours, minutes, seconds).getTime();
}

// --- the app ------------------------------------------------------------------------------

export class TrainTrack {
  private recorder!: Recorder;
  private screen: ReturnType<typeof render> | null = null;
  private config: ScenarioConfig;
  private notifGranted: boolean;
  private tz = HOME_TZ;

  constructor(
    private readonly name: string,
    private readonly options: Options,
  ) {
    this.config = {
      modes: ['daily'], levels: 1, maxDay: 3, day: 1, gridMax: 2,
      tickMs: 30 * DAY_MS, cosmeticPrice: 120, ...pick(options),
    };
    this.notifGranted = options.notifGranted ?? true;
  }

  // --- launch, kill, remount -----------------------------------------------------------------

  /** Phase 1 prepares the phone and the server; a later phase finds them as the kill left them. */
  async launch(storage: StorageAtLaunch = 'fine'): Promise<void> {
    if (LEADERBOARD_URL !== 'http://127.0.0.1:18090') {
      throw new Error(`specular: refusing to run against ${LEADERBOARD_URL}`);
    }
    if (!FEATURES.dailyReminders) {
      throw new Error('specular: the app believes it runs in Expo Go');
    }
    const file = `${traceDir}/${this.name}.ndjson`;
    notificationDevice.setGranted(this.notifGranted);
    if (phase === 1) {
      const { at = '08:00', record = false } = this.options;
      setTimeZone(this.tz);
      fakeClock(0);
      const t0 = timeOf(this.config.day, at);
      fakeClock(t0);
      const tables: Tables = {
        baseDate: dateOf(1), t0, freeIds: {}, playerIds: {}, dayStarts: {}, histories: {}, submissions: {},
      };
      this.recorder = new Recorder(file, this.config, this.notifGranted, tables, null);
      const { save: stored = null } = this.options;
      const text = stored === null || typeof stored === 'string' ? stored : serializeProgress(stored);
      if (stored !== null && typeof stored !== 'string') {
        this.know(stored);
      }
      const { damage = (saved: string) => saved } = this.options;
      storageDevice.install(text === null ? null : damage(text));
      await server.reset(record ? this.recordOf(stored as ProgressDocument) : {});
      this.recorder.config(record);
    } else {
      const session = JSON.parse(fs.readFileSync(SESSION, 'utf8')) as Session;
      this.tz = session.tz;
      setTimeZone(session.tz);
      fakeClock(session.clock + 1000);
      this.recorder = new Recorder(file, this.config, this.notifGranted, session.tables, session);
    }
    if (storage === 'slow') {
      await storageDevice.holdAll();
    } else if (storage === 'broken') {
      await storageDevice.breakAll();
    }
    await this.mount();
  }

  private async mount(): Promise<void> {
    this.screen = render(<App />);
    // The first layout pass of the native SafeAreaProvider lets the app appear.
    act(() => {
      fireEvent(this.screen!.UNSAFE_root.findByType('RNCSafeAreaProvider' as never), 'insetsChange', {
        nativeEvent: {
          insets: { top: 24, bottom: 16, left: 0, right: 0 },
          frame: { x: 0, y: 0, width: 390, height: 844 },
        },
      });
    });
    await this.settle();
  }

  /** SIGKILL, now. `applied`: the write under way reaches the file first, its answer never the app. */
  async kill({ applied = false } = {}): Promise<never> {
    const session: Session = {
      ...this.recorder.carry(),
      clock: Date.now(),
      tz: this.tz,
    };
    fs.writeFileSync(SESSION, JSON.stringify(session));
    if (applied) {
      storageDevice.release();
      storageDevice.blockUntilStored(this.recorder.written!);
    }
    this.check();
    fs.writeFileSync(`${deviceDir}/killed`, String(phase));
    realNode.process.kill(realNode.process.pid, 'SIGKILL');
    return new Promise(() => undefined) as Promise<never>;
  }

  /** Android recreates the activity: the tree is built again in the same JavaScript runtime. */
  async remount(): Promise<void> {
    this.recorder.unmounting = true;
    this.screen!.unmount();
    this.recorder.unmounting = false;
    await this.mount();
  }

  /** Also after a failure: an open storage thread would keep jest from exiting. */
  async close(): Promise<void> {
    connectTrace(null);
    cleanup();
    this.screen = null;
    await storageDevice.close();
    jest.useRealTimers();
  }

  check(): void {
    if (this.recorder.failures.length > 0) {
      throw this.recorder.failures[0];
    }
  }

  // --- letting the app run -----------------------------------------------------------------------

  /** Runs `action` as one React event, then everything it set in motion, unless the phone holds it back. */
  async event(action: () => void): Promise<void> {
    act(() => {
      action();
    });
    await this.settle();
  }

  async settle(): Promise<void> {
    for (let round = 0; round < 6; round += 1) {
      await act(async () => {
        await realNode.immediate();
        await realNode.immediate();
        if (!storageDevice.held()) {
          await waitFor(() => storageDevice.pendingCalls() === 0 && probes.waitingWrite() === null, 'storage');
        }
        if (!notificationDevice.held()) {
          await waitFor(() => notificationDevice.pendingCalls() === 0, 'notifications');
        }
        await realNode.immediate();
      });
      this.run(1);
    }
    this.check();
  }

  /** Lets app time pass in the foreground: timers run. */
  private run(ms: number): void {
    act(() => {
      jest.advanceTimersByTime(ms);
    });
  }

  /**
   * Time passes, timers included, and every midnight, reminder hour and clock
   * unit on the way is reported when it is reached.
   */
  async pass(ms: number): Promise<void> {
    await this.travel(ms, (step) => this.run(step));
    await this.settle();
  }

  async passUntil(day: number, clock: string): Promise<void> {
    await this.pass(timeOf(day, clock) - Date.now());
  }

  private async travel(ms: number, move: (ms: number) => void): Promise<void> {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const now = Date.now();
      const local = new Date(now);
      const midnight = new Date(local.getFullYear(), local.getMonth(), local.getDate() + 1).getTime();
      const hour = probes.provider!.progressRef.current.settings.reminderHour;
      const reminder = new Date(local.getFullYear(), local.getMonth(), local.getDate(), hour).getTime();
      const { t0 } = this.recorder.values.tables;
      const tick = t0 + (this.recorder.ticks + 1) * this.config.tickMs;
      const stops = [end, midnight, tick, ...(reminder > now ? [reminder] : [])];
      const next = Math.min(...stops);
      move(next - now);
      if (next === tick) {
        this.recorder.tick();
      }
      if (next === reminder) {
        this.recorder.environment('ReminderHourPasses');
      }
      if (next === midnight) {
        this.recorder.environment('Midnight');
      }
    }
  }

  /** A held or failing storage call answers now; React hears of it as in the running app. */
  async storageAnswers(): Promise<void> {
    await act(async () => {
      await storageDevice.idle();
    });
    await this.settle();
  }

  // --- the phone ----------------------------------------------------------------------------------

  /** The app leaves the screen; its timers stand still until it is back. */
  async leaveApp(): Promise<void> {
    await this.event(() => DeviceEventEmitter.emit('appStateDidChange', { app_state: 'background' }));
  }
  async sleepUntil(day: number, clock: string): Promise<void> {
    await this.sleep(timeOf(day, clock) - Date.now());
  }
  async sleep(ms: number): Promise<void> {
    await this.travel(ms, (step) => jest.setSystemTime(Date.now() + step));
  }
  async returnToApp(): Promise<void> {
    await this.event(() => DeviceEventEmitter.emit('appStateDidChange', { app_state: 'active' }));
  }
  /** The usual pocket trip: away, time passes, back. */
  async awayUntil(day: number, clock: string): Promise<void> {
    await this.leaveApp();
    await this.sleepUntil(day, clock);
    await this.returnToApp();
  }

  /** The phone's time zone moves one hour west, back over midnight. */
  async stepDateBack(): Promise<void> {
    this.tz = 'Etc/GMT+6';
    setTimeZone(this.tz);
    this.recorder.environment('DateStepBack');
    await this.settle();
  }

  async systemBack(): Promise<void> {
    await this.event(() => DeviceEventEmitter.emit('hardwareBackPress'));
  }

  reportHang(): void {
    this.recorder.environment('HangWrite');
  }

  // --- the screen on top ---------------------------------------------------------------------------

  private top(): Node {
    const { routes } = navigationRef.getRootState()!;
    const { key } = routes[routes.length - 1]!;
    return this.screen!.UNSAFE_root.findAll(
      ({ props }: Node) => (props as { screenId?: string }).screenId === key,
    )[0]!;
  }

  private find(text: string | RegExp): Node {
    const screen = within(this.top());
    const found = [...screen.queryAllByLabelText(text), ...screen.queryAllByText(text)][0];
    if (!found) {
      throw new Error(`specular: nothing on screen reads ${String(text)}`);
    }
    return found;
  }

  async tap(key: TranslationKey | RegExp, values?: TranslationValues): Promise<void> {
    const target = this.find(key instanceof RegExp ? key : label(key, values));
    await this.event(() => fireEvent.press(target));
  }

  async answer(key: TranslationKey): Promise<void> {
    await this.event(() => pressDialogButton(label(key)));
  }

  async type(key: TranslationKey, text: string): Promise<void> {
    const field = this.find(label(key));
    await this.event(() => fireEvent.changeText(field, text));
  }

  async submitField(key: TranslationKey): Promise<void> {
    const field = this.find(label(key));
    await this.event(() => fireEvent(field, 'submitEditing'));
  }

  /** Android's back on an open dialog closes the dialog only. */
  async closeDialog(): Promise<void> {
    const dialog = this.top().findAll(
      ({ type, props }: Node) => type === ('Modal' as never) && (props as { visible?: boolean }).visible === true,
    )[0]!;
    await this.event(() => fireEvent(dialog, 'requestClose'));
  }

  openDay(day: number): Promise<void> {
    return this.tap(new RegExp(`^${dateOf(day)} : `));
  }

  openLevel(level: number): Promise<void> {
    return this.tap(new RegExp(`^Niveau ${level}, `));
  }

  // --- the board ------------------------------------------------------------------------------------

  private board(): { puzzle: PuzzleDefinition; grid: Grid } {
    const { routes } = navigationRef.getRootState()!;
    const session = probes.sessions.get(routes[routes.length - 1]!.key)!;
    return { puzzle: session.puzzle, grid: session.stateRef.current.grid };
  }

  /** One stroke of the finger along the route, until `share` of the board is right (1 = solved). */
  async draw(share: number): Promise<void> {
    const { puzzle, grid } = this.board();
    const route = routeOf(puzzle);
    const { start, end } = strokeFor(puzzle, grid, share);
    const cells = route.slice(start, end + 1);
    const cell = (index: number) => {
      const position = { row: Math.floor(index / puzzle.columns), column: index % puzzle.columns };
      return this.top().findAll(
        ({ props }: Node) => {
          const { index: at, onDragStart } = props as { index?: number; onDragStart?: unknown };
          return at === index && typeof onDragStart === 'function';
        },
      ).map((node: Node) => ({ node, position, size: (node.props as { size: number }).size }))[0]!;
    };
    const first = cell(cells[0]!);
    const pressable = within(first.node).UNSAFE_getAllByProps({ accessibilityRole: 'button' })[0]!;
    const at = (index: number) => {
      const { position, size } = cell(index);
      return { pageX: (position.column + 0.5) * size, pageY: (position.row + 0.5) * size };
    };
    await this.event(() => {
      fireEvent(pressable, 'pressIn', {
        nativeEvent: { ...at(cells[0]!), locationX: first.size / 2, locationY: first.size / 2 },
      });
    });
    for (const index of cells.slice(1)) {
      act(() => {
        fireEvent(pressable, 'touchMove', { nativeEvent: at(index) });
      });
    }
    await this.event(() => {
      fireEvent(pressable, 'touchEnd', { nativeEvent: at(cells[cells.length - 1]!) });
    });
    const { right, total } = countRight(puzzle, this.board().grid);
    if (right / total < share) {
      throw new Error(`specular: the stroke left ${right}/${total} cells right, wanted ${share}`);
    }
  }

  /** Share of right cells on the board now. */
  share(): number {
    const { puzzle, grid } = this.board();
    const { right, total } = countRight(puzzle, grid);
    return right / total;
  }

  /** The train runs over the solved track; then the result or the summary shows. */
  async watchTrain(): Promise<void> {
    await this.pass(9000);
  }

  /** Help > Replay the tutorial, through all its boards with hints, then one of its two buttons. */
  async tutorialTo(target: 'backToMenu' | 'tutorialStartCampaign'): Promise<void> {
    await this.tap('help');
    await this.tap('tutorialReplay');
    for (const last of [false, false, true]) {
      for (let hints = 0; hints < 80 && !this.shows(last ? 'tutorialFinished' : 'tutorialNextStep'); hints += 1) {
        if (this.top().findAll(({ props }: Node) => (props as { testID?: string }).testID === 'train-run').length > 0) {
          await this.watchTrain();
        } else {
          await this.tap('hint');
        }
      }
      await this.tap(last ? target : 'tutorialNextStep');
    }
  }

  private shows(key: TranslationKey): boolean {
    return within(this.top()).queryAllByText(label(key)).length > 0;
  }

  // --- settings ----------------------------------------------------------------------------------------

  openSettings = () => this.tap('settings');
  closeSettings = () => this.tap('closeSettings');

  async rename(name: string): Promise<void> {
    await this.type('playerName', name);
    await this.submitField('playerName');
  }

  /** Settings > Import > paste > Import this code > Replace, with the dialog already open. */
  async importSave(document: ProgressDocument): Promise<void> {
    this.know(document);
    await this.tap('saveImport');
    await this.type('saveCodeLabel', exportSaveCode(document));
    await this.tap('saveImportRun');
    await this.answer('saveImportConfirm');
  }

  // --- the server --------------------------------------------------------------------------------------

  /** Requests the server holds, oldest first, once `count` of them have arrived. */
  async requests(count: number): Promise<ServerRequest[]> {
    for (let attempt = 0; attempt < 400; attempt += 1) {
      const requests = await server.requests();
      if (requests.filter(({ applied }) => applied === null).length >= count) {
        this.recorder.sees(requests.filter(({ applied, gone }) => applied === null && !gone).map(held));
        return requests;
      }
      await realNode.immediate();
      await new Promise<void>((resolve) => realNode.require('node:timers').setTimeout(resolve, 5));
    }
    throw new Error(`specular: the server never received ${count} requests`);
  }

  /** The server carries the request out; its answer stays on the way. */
  async serverHandles(request: ServerRequest): Promise<void> {
    const { status, recordId, record } = await server.apply(request.id);
    this.recorder.serverHandles(held(request), { status, recordId, record });
  }

  /** Waits for the next event of the given kind while real sockets do their work. */
  private async until(names: string[], action: () => Promise<unknown>): Promise<void> {
    const seen = this.recorder.events.length;
    await act(async () => {
      await action();
      await waitFor(
        () => this.recorder.failures.length > 0 || this.recorder.events.slice(seen).some((name) => names.includes(name)),
        names.join(' or '),
      );
    });
    await this.settle();
  }

  answerArrives(request: ServerRequest): Promise<void> {
    return this.until(['ClientSees'], () => server.respond(request.id));
  }
  connectionDrops(request: ServerRequest): Promise<void> {
    return this.until(['NetworkFails'], () => server.drop(request.id));
  }
  serverRefuses(request: ServerRequest): Promise<void> {
    return this.until(['NetworkFails'], () => server.refuse(request.id));
  }
  /** The client gives up after 10 s (api.ts); the server keeps the request. */
  timeoutPasses(): Promise<void> {
    return this.until(['ClientTimeout'], async () => jest.advanceTimersByTime(10000));
  }

  /** The 2 s after the last change; returns the requests now at the server. */
  async sendDelay(waiting = 1): Promise<ServerRequest[]> {
    await this.pass(2100);
    return this.requests(waiting);
  }

  /** The request the open delivery waits for: the newest one the server has not carried out. */
  async nextRequest(): Promise<ServerRequest> {
    return (await this.requests(1)).filter(({ applied, gone }) => applied === null && !gone).pop()!;
  }

  /** One undisturbed step of a delivery: request, server, answer. */
  async step(): Promise<ServerRequest> {
    const request = await this.nextRequest();
    await this.serverHandles(request);
    await this.answerArrives(request);
    return request;
  }

  /** One undisturbed delivery: a GET, then the PATCH or POST that follows. */
  async exchange(): Promise<void> {
    await this.step();
    if (probes.sends.some(({ open }) => open)) {
      await this.step();
    }
  }

  private recordOf(document: ProgressDocument): Record<string, object> {
    const day = dateOf(this.config.day);
    const { playerId } = document;
    const fields = { name: document.settings.playerName, day, ...getLeaderboardStats(document, day) };
    this.recorder.values.registerSubmission(JSON.stringify({ score: { playerId, ...fields } }), document);
    return { [playerId!.slice(0, 15)]: { ...fields, rev: 0 } };
  }

  // --- numbers for ids that come from outside --------------------------------------------------------------

  private know(document: ProgressDocument): void {
    const { tables } = this.recorder.values;
    if (document.playerId) {
      tables.playerIds[document.playerId] ??= 80 + Object.values(tables.playerIds).filter((id) => id >= 80).length;
    }
    for (const id of [document.freeLastSolvedId, document.freeDraft?.puzzleId, ...document.freeSolvedIds]) {
      if (id) {
        tables.freeIds[id] ??= 50 + Object.values(tables.freeIds).filter((number) => number >= 50).length;
      }
    }
    if (document.ticketDay) {
      const { date, startTickets } = document.ticketDay;
      const earned = getEarnedTickets(document);
      if (startTickets !== earned) {
        throw new Error('specular: stored ticket days start from the document they are in');
      }
      this.recorder.values.registerDayStart(date, startTickets, this.recorder.values.modelTickets(document));
    }
  }
}

/** Where a stroke starts and ends on the route so that `share` of the cells is right afterwards. */
function strokeFor(puzzle: PuzzleDefinition, grid: Grid, share: number): { start: number; end: number } {
  const route = routeOf(puzzle);
  const start = firstOpen(puzzle, grid, route);
  if (share >= 1) {
    return { start, end: route.length - 1 };
  }
  for (let end = start + 1; end < route.length; end += 1) {
    const next = drawPathGrid(puzzle, grid, route.slice(start, end + 1));
    const { right, total } = countRight(puzzle, next);
    if (right / total >= share) {
      return { start, end };
    }
  }
  throw new Error('specular: no stroke gives that share');
}

/** The last laid cell before the first gap in the route. */
function firstOpen(puzzle: PuzzleDefinition, grid: Grid, route: number[]): number {
  const solution = solutionGrid(puzzle, puzzle.solution!);
  const gap = route.findIndex(
    (cell) => !isFixedCell(puzzle, cell) && !sameCell(grid[cell]!, solution[cell]!),
  );
  if (gap < 1) {
    throw new Error('specular: the board is already solved');
  }
  return gap - 1;
}

function pick(options: Options): Partial<ScenarioConfig> {
  const { save: _save, damage: _damage, at: _at, notifGranted: _granted, record: _record, ...config } = options;
  return config;
}

function held(request: ServerRequest): HeldRequest {
  return { id: request.id, method: request.method, recordId: recordIdOf(request), body: request.body };
}

/** The app's clock: jest's timers and performance.now, but real promises, I/O callbacks and timestamps. */
function fakeClock(now: number): void {
  jest.useFakeTimers({
    now,
    doNotFake: ['hrtime', 'nextTick', 'queueMicrotask', 'setImmediate', 'clearImmediate'],
  });
}

/**
 * One trace. Each phase is one operating system process; a phase that ends with
 * `kill()` is followed by the next one, started by run-scenarios.mjs.
 */
export function scenario(name: string, options: () => Options, phases: ((app: TrainTrack) => Promise<void>)[]): void {
  it(`${name}, process ${phase}`, async () => {
    setTimeZone(HOME_TZ);
    fakeClock(0);
    const app = new TrainTrack(name, options());
    try {
      await phases[phase - 1]!(app);
      app.check();
    } finally {
      await app.close();
    }
  });
}
