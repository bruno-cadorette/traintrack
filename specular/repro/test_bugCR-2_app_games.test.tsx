/**
 * CR-2, part 3: the whole app (real App.tsx, navigator, provider, storage queue),
 * driven by its own buttons. The board only receives the strokes a finger makes.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Alert } from 'react-native';

import App from '../App';
import { navigationRef } from '../src/app/navigation';
import { getDailyPuzzleId } from '../src/content/daily';
import { TUTORIAL_STEPS } from '../src/content/tutorial';
import { getWeeklySelection } from '../src/content/weekly';
import { PuzzleBoard } from '../src/game/components/PuzzleBoard';
import { createInitialGrid, isFixedCell } from '../src/game/rules';
import { Grid, TERRAINS } from '../src/game/types';
import { createEmptyProgress, PROGRESS_STORAGE_KEY, ProgressDocument, serializeProgress } from '../src/storage/progressStorage';

jest.setTimeout(30_000);
const originalFetch = globalThis.fetch;
const pass = async (ms: number) => { await act(async () => { await jest.advanceTimersByTimeAsync(ms); }); };
const stored = async () => JSON.parse((await AsyncStorage.getItem(PROGRESS_STORAGE_KEY))!) as ProgressDocument;
const stack = () => navigationRef.getRootState()!.routes.map(({ name, params }) =>
  name === 'Game' ? `Game(${(params as { mode: string }).mode} ${(params as { date?: string; puzzleId: string }).date ?? (params as { puzzleId: string }).puzzleId})` : name);
const log = (...a: unknown[]) => process.stdout.write(`${a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ')}\n`);

async function save(change: Partial<ProgressDocument>) {
  await AsyncStorage.clear();
  await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, serializeProgress({ ...createEmptyProgress(), tutorialSeen: true, seenTerrains: [...TERRAINS], ...change }));
}
async function start() {
  render(<App />);
  act(() => {
    fireEvent(screen.UNSAFE_root.findByType('RNCSafeAreaProvider' as never), 'insetsChange', {
      nativeEvent: { insets: { top: 24, bottom: 16, left: 0, right: 0 }, frame: { x: 0, y: 0, width: 390, height: 844 } },
    });
  });
  await pass(1000);
}
/**
 * Presses the last matching button: the one of the screen on top. `covered`: the
 * finger lands on the screen just left. The navigator marks it aria-hidden, which
 * hides it from the queries, but nothing in JavaScript stops a touch on it.
 */
function touch(label: string | RegExp, covered = false) {
  const all = screen.queryAllByLabelText(label, { includeHiddenElements: covered });
  const found = all.length ? all : screen.queryAllByText(label, { includeHiddenElements: covered });
  if (!found.length) throw new Error(`no button ${label} on ${stack().join(' > ')}`);
  fireEvent.press(found[found.length - 1]!);
}
const press = async (label: string | RegExp) => { act(() => touch(label)); await pass(1000); };
const board = () => { const all = screen.UNSAFE_getAllByType(PuzzleBoard); return all[all.length - 1]!; };
const grid = () => board().props.grid as Grid;
const tap = async (nth: number) => {
  const { puzzle } = board().props as { puzzle: Parameters<typeof isFixedCell>[0] };
  const cells = createInitialGrid(puzzle).map((_, i) => i).filter((i) => !isFixedCell(puzzle, i));
  act(() => board().props.onCellPress(cells[nth])); await pass(300);
};
const marks = (g: Grid) => g.filter((c) => c.kind === 'uncertain').length;
/** Resets the level through Settings, and says yes to the question. */
async function resetLevel() {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => buttons!.find((b) => b.style === 'destructive')!.onPress!());
  await press('Configuration'); await press('Réinitialiser le niveau');
  expect(alert).toHaveBeenCalledTimes(1);
  alert.mockRestore();
}
/** Presses the hint button until the board is solved, then lets the train arrive. */
async function solveWithHints(arrive = true) {
  for (let i = 0; i < 150 && !board().props.analysis.isSolved; i += 1) { act(() => touch('Indice')); await pass(50); }
  expect(board().props.analysis.isSolved).toBe(true);
  if (arrive) { act(() => board().props.onTrainArrived()); await pass(1000); }
}
const day = (date: string) => new RegExp(date);

beforeEach(() => {
  // As on a phone: the navigator then leaves the screen just below unfrozen.
  (globalThis as { nativeFabricUIManager?: object }).nativeFabricUIManager ??= {};
  jest.useFakeTimers({ now: new Date(2026, 10, 6, 12) });
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  globalThis.fetch = jest.fn(async () => { throw new Error('offline'); }) as never;
});
afterEach(() => { globalThis.fetch = originalFetch; jest.useRealTimers(); jest.restoreAllMocks(); });

it('A weekly game left under the campaign, through the tutorial, is found again as it was', async () => {
  await save({});
  await start();
  await press('Défi de la semaine');
  await tap(0); await tap(1); await tap(2);
  await press('Aide'); await press('Revoir le tutoriel');
  for (let lesson = 1; lesson <= TUTORIAL_STEPS.length; lesson += 1) {
    await solveWithHints();
    await press(lesson < TUTORIAL_STEPS.length ? 'Étape suivante' : 'Commencer la campagne');
  }
  log('A stack', stack());
  expect(stack()).toEqual(['Home', `Game(weekly ${getWeeklySelection(new Date()).week})`, 'Campaign']);
  const kept = (await stored()).weeklyDraft!;
  await pass(120_000);
  act(() => navigationRef.goBack()); await pass(1000);
  log('A back in the weekly game, marks', marks(grid()));
  expect(marks(grid())).toBe(3);
  await tap(3); await press('Retour à l’écran précédent');
  const end = (await stored()).weeklyDraft!;
  log('A marks', marks(kept.grid), '->', marks(end.grid), 'elapsed', kept.elapsedMs, '->', end.elapsedMs);
  expect(stack()).toEqual(['Home']);
  expect(marks(end.grid)).toBe(4);
  expect(end.elapsedMs! - kept.elapsedMs!).toBeLessThan(10_000);
});

/** Daily, then archive, touched before the first transition ends. `gap` null: both in one React batch. */
async function doubleTouch(gap: number | null) {
  await save({});
  await start();
  if (gap === null) act(() => { touch('Puzzle du jour'); touch('Archives'); });
  else { act(() => touch('Puzzle du jour')); if (gap) await pass(gap); act(() => touch('Archives', true)); }
  await pass(1000);
  expect(stack()).toEqual(['Home', 'Game(daily 2026-11-06)', 'DailyArchive']);
}

it.each([0, 16, 100, 300])('B two touches %i ms apart: the older session of the same daily takes the newer board', async (gap) => {
  await doubleTouch(gap);
  await press(day('2026-11-06'));
  expect(stack()).toEqual(['Home', 'Game(daily 2026-11-06)', 'DailyArchive', 'Game(daily 2026-11-06)']);
  await tap(0); await tap(1);
  act(() => navigationRef.goBack()); await pass(1000);
  act(() => navigationRef.goBack()); await pass(1000);
  const shown = marks(grid());
  await tap(2);
  const end = (await stored()).dailyDraft!;
  log(`B gap ${gap} ms: marks shown`, shown, 'stored after one more', marks(end.grid));
  expect([shown, marks(end.grid)]).toEqual([2, 3]);
});

it('B control: both presses in one React batch (no real pair of touches does this)', async () => {
  await doubleTouch(null);
  await press(day('2026-11-06')); await tap(0); await tap(1);
  act(() => navigationRef.goBack()); await pass(1000);
  act(() => navigationRef.goBack()); await pass(1000);
  log('B control, one batch: marks shown', marks(grid()));
});

it('F after midnight, yesterday\u2019s daily left underneath does not replace today\u2019s', async () => {
  await doubleTouch(100);
  await pass(12.5 * 3_600_000);
  await press(day('2026-11-07'));
  expect(stack()).toEqual(['Home', 'Game(daily 2026-11-06)', 'DailyArchive', 'Game(daily 2026-11-07)']);
  await tap(0); await tap(1);
  act(() => navigationRef.goBack()); await pass(1000);
  act(() => navigationRef.goBack()); await pass(1000);
  await tap(0);
  const end = (await stored()).dailyDraft!;
  log('F on', stack(), 'stored', end.date, 'marks', marks(end.grid));
  expect([end.date, marks(end.grid)]).toEqual(['2026-11-07', 2]);
});

it('G a solved archive game is closed by its button and does not come back', async () => {
  await save({});
  await start();
  await press('Archives'); await press(day('2026-11-02'));
  await solveWithHints();
  await press('Retour aux archives');
  const end = await stored();
  log('G', stack(), 'draft', end.archiveDraft, 'best', end.archiveBestTimes);
  expect(stack()).toEqual(['Home', 'DailyArchive']);
  expect(end.archiveDraft).toBeNull();
  expect(Object.keys(end.archiveBestTimes)).toEqual(['2026-11-02']);
});

it('H two archive days, by a double touch and a replay after midnight: the last one worked on is kept', async () => {
  const id = getDailyPuzzleId('2026-11-06');
  await save({ completedDaily: { '2026-11-06': id }, dailyBestTimes: { '2026-11-06': 60_000 } });
  await start();
  await press('Archives');
  await press(day('2026-11-02')); await tap(0); await tap(1); await press('Retour à l’écran précédent');
  act(() => touch(day('2026-11-02'))); await pass(100); act(() => touch(day('2026-11-06'), true)); await pass(1000);
  expect(stack()).toEqual(['Home', 'DailyArchive', 'Game(archive 2026-11-02)', 'DailySummary']);
  await pass(12.5 * 3_600_000);
  await press('Rejouer');
  expect(stack()).toEqual(['Home', 'DailyArchive', 'Game(archive 2026-11-02)', 'Game(archive 2026-11-06)']);
  await pass(5000);
  act(() => navigationRef.goBack()); await pass(1000);
  const looked = (await stored()).archiveDraft!;
  const shown = marks(grid());
  await tap(2);
  const end = (await stored()).archiveDraft!;
  log('H after a look at the replay:', looked.date, marks(looked.grid), '| shown', shown, '| after one more:', end.date, marks(end.grid));
  expect([looked.date, marks(looked.grid), shown, end.date, marks(end.grid)]).toEqual(['2026-11-02', 2, 2, '2026-11-02', 3]);
});

/** Wins the open game, and opens the tutorial while its train is still running. */
async function winThenLookAway() {
  await solveWithHints(false);
  act(() => touch('Aide')); await pass(50);
  act(() => touch('Revoir le tutoriel')); await pass(50);
  expect(stack().pop()).toBe('Tutorial');
  await pass(15_000);
}

it('K daily won, its train arriving under another screen: the replay above it is kept', async () => {
  await save({});
  await start();
  await press('Puzzle du jour');
  await winThenLookAway();
  log('K stack once the train arrived', stack());
  expect(stack()).toEqual(['Home', 'Game(daily 2026-11-06)', 'DailySummary']);
  const won = await stored();
  await press('Rejouer');
  expect(stack()).toEqual(['Home', 'Game(daily 2026-11-06)', 'Game(daily 2026-11-06)']);
  await tap(0); await tap(1);
  await press('Retour à l’écran précédent');
  const solved = board().props.analysis.isSolved;
  await press('Annuler'); await press('Retour à l’écran précédent');
  const end = await stored();
  log('K on', stack(), '| won board shown', solved, '| replay kept', marks(end.dailyDraft!.grid), '| best', won.dailyBestTimes, end.dailyBestTimes);
  expect([stack().length, solved, marks(end.dailyDraft!.grid)]).toEqual([1, true, 2]);
  expect(end.dailyBestTimes).toEqual(won.dailyBestTimes);
});

it('L free trip won, "one more" pressed over another screen: the new trip is kept', async () => {
  await save({});
  await start();
  await press('Voyage libre'); await press('En voiture !');
  await winThenLookAway();
  // The result dialog of the covered game: a phone shows it in its own window, over the tutorial.
  act(() => touch('Encore un', true)); await pass(1000);
  log('L stack', stack());
  expect(stack().map((n) => n.split(' ')[0])).toEqual(['Home', 'FreePlay', 'Game(free', 'Game(free']);
  await tap(0); await tap(1);
  const trip = (await stored()).freeDraft!;
  await press('Retour à l’écran précédent');
  const solved = board().props.analysis.isSolved;
  await press('Annuler'); await press('Retour à l’écran précédent');
  const end = await stored();
  log('L on', stack(), '| won board shown', solved, '| trip kept', end.freeDraft?.puzzleId === trip.puzzleId, marks(end.freeDraft!.grid), '| solves', end.freeSolves);
  expect([solved, end.freeDraft!.puzzleId, marks(end.freeDraft!.grid)]).toEqual([true, trip.puzzleId, 2]);
  expect(Object.values(end.freeSolves)).toEqual([1]);
});

it('M free trip won, "one more" over another screen, then "reset level" on the old board (reported, both versions)', async () => {
  await save({});
  await start();
  await press('Voyage libre'); await press('En voiture !');
  await winThenLookAway();
  act(() => touch('Encore un', true)); await pass(1000);
  await tap(0); await tap(1);
  const trip = (await stored()).freeDraft!;
  await press('Retour à l’écran précédent');
  await resetLevel(); await press('Retour à l’écran précédent');
  const end = (await stored()).freeDraft!;
  log('M before', trip.puzzleId, marks(trip.grid), 'after', end.puzzleId, marks(end.grid), end.puzzleId === trip.puzzleId ? 'KEPT' : 'REPLACED BY A BLANK BOARD');
});

it('C an archive game under way survives a look at another day', async () => {
  await save({});
  await start();
  await press('Archives');
  await press(day('2026-11-02')); await tap(0); await tap(1); await press('Retour à l’écran précédent');
  await press(day('2026-11-03')); await pass(5000); await resetLevel(); await press('Retour à l’écran précédent');
  const end = (await stored()).archiveDraft!;
  log('C stored', end.date, 'marks', marks(end.grid));
  expect([end.date, marks(end.grid)]).toEqual(['2026-11-02', 2]);
  await press(day('2026-11-02'));
  expect(marks(grid())).toBe(2);
});

it('D free play: a look at a new board keeps the trip under way', async () => {
  await save({ freeDraft: null });
  await start();
  await press('Voyage libre');
  await press('En voiture !'); await tap(0); await tap(1); await press('Retour à l’écran précédent');
  const first = (await stored()).freeDraft!;
  await press('En voiture !'); await pass(5000); await press('Retour à l’écran précédent');
  const end = (await stored()).freeDraft!;
  log('D before', first.puzzleId, marks(first.grid), 'after', end.puzzleId, marks(end.grid));
  expect(end).toEqual(first);
});

it('E free play: "reset level" on a new, still blank board (reported, both versions)', async () => {
  await save({ freeDraft: null });
  await start();
  await press('Voyage libre');
  await press('En voiture !'); await tap(0); await tap(1); await press('Retour à l’écran précédent');
  const first = (await stored()).freeDraft!;
  await press('En voiture !'); await pass(5000); await resetLevel(); await press('Retour à l’écran précédent');
  const end = (await stored()).freeDraft!;
  log('E before', first.puzzleId, marks(first.grid), 'after', end.puzzleId, marks(end.grid), end.puzzleId === first.puzzleId ? 'KEPT' : 'REPLACED BY A BLANK BOARD');
});
