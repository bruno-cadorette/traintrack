/**
 * CR-D-40 - replaying a won campaign level after a hint.
 *
 * Level 0 (black box): the whole <App/> is rendered on an empty mocked AsyncStorage and driven only
 * through what a player touches: menu buttons, the map station, the board's touch events, the hint
 * button, the settings dialog, the native confirmation alert and the Android back button.
 * No source change, no injected progress, no mocked app module. "Reduce motion" (an OS setting) is
 * on, so the train's victory run is skipped.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AccessibilityInfo, Alert, Dimensions, Modal } from 'react-native';

import App from '../App';
import { getPuzzleById } from '../src/content/puzzles';
import { getBoardMetrics } from '../src/game/components/PuzzleBoard';
import { getLocalDateKey } from '../src/game/daily';
import { getTicketBalance } from '../src/game/wallet';
import { getLeaderboardStats } from '../src/leaderboard/stats';
import { PROGRESS_STORAGE_KEY, ProgressDocument } from '../src/storage/progressStorage';

jest.setTimeout(60_000);

const LEVEL = 'campaign-01';
const puzzle = getPuzzleById(LEVEL)!;
const log = (line: string) => process.stdout.write(`    ${line}\n`);

let fetchMock: jest.Mock;

beforeEach(async () => {
  await AsyncStorage.clear();
  fetchMock = jest.fn(async () => {
    throw new Error('offline');
  });
  (globalThis as { fetch: unknown }).fetch = fetchMock;
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
});

afterEach(() => {
  jest.restoreAllMocks();
});

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 60));
  });
}

async function stored(): Promise<ProgressDocument> {
  return JSON.parse((await AsyncStorage.getItem(PROGRESS_STORAGE_KEY))!) as ProgressDocument;
}

async function press(label: string | RegExp) {
  const byLabel = screen.queryAllByLabelText(label);
  const target = byLabel[byLabel.length - 1] ?? screen.getAllByText(label).pop()!;
  fireEvent.press(target);
  await settle();
}

/** First launch: the tutorial opens by itself; the player goes back to the menu, then to the map. */
async function launchToMap(firstLaunch: boolean) {
  render(<App />);
  // The native safe-area view reports its insets once laid out; nothing renders before that.
  const { width, height } = Dimensions.get('window');
  fireEvent(screen.root, 'insetsChange', {
    nativeEvent: {
      insets: { top: 0, right: 0, bottom: 0, left: 0 },
      frame: { x: 0, y: 0, width, height },
    },
  });
  await settle();
  if (firstLaunch) {
    await waitFor(() => expect(screen.getAllByLabelText('Retour à l’écran précédent')).toBeTruthy());
    await press('Retour à l’écran précédent');
  }
  await press('Jouer la campagne');
}

async function openLevel() {
  await press(/^Niveau 1, grille/);
  await waitFor(() => expect(screen.getByLabelText('Indice')).toBeTruthy());
}

/** One finger stroke over the whole route, through the board's own touch handlers. */
async function drawRoute() {
  const { width, height } = Dimensions.get('window');
  const { cellSize } = getBoardMetrics(width, height, puzzle.rows, puzzle.columns);
  const at = (row: number, column: number) => ({
    pageX: (column + 0.5) * cellSize,
    pageY: (row + 0.5) * cellSize,
  });
  const [first, ...rest] = puzzle.solution!;
  const cell = screen.getByLabelText(
    new RegExp(`^Ligne ${first!.row + 1}, colonne ${first!.column + 1}\\b`),
  );
  fireEvent(cell, 'pressIn', {
    nativeEvent: {
      ...at(first!.row, first!.column),
      locationX: cellSize / 2,
      locationY: cellSize / 2,
    },
  });
  for (const { row, column } of rest) {
    fireEvent(cell, 'touchMove', { nativeEvent: at(row, column) });
  }
  const last = rest[rest.length - 1]!;
  fireEvent(cell, 'touchEnd', { nativeEvent: at(last.row, last.column) });
  await settle();
}

/** What the result card tells the player. */
async function resultCard() {
  const stars = await waitFor(() => screen.getByLabelText(/étoiles sur 3$/));
  // One mark per criterion, in the card's order: finished, no hint, under the target time.
  expect(screen.getByText('Sans indice')).toBeTruthy();
  const criteria = screen.getAllByText(/^[✓✗]$/).map((node) => node.props.children as string);
  expect(criteria).toHaveLength(3);
  return {
    stars: Number(/^\d/.exec(stars.props.accessibilityLabel as string)![0]),
    finished: criteria[0],
    noHint: criteria[1],
    underTarget: criteria[2],
  };
}

/** Android back button (Escape on the web) on the result card. */
async function dismissResult() {
  const modal = screen.UNSAFE_getAllByType(Modal).filter((node) => node.props.visible).pop()!;
  await act(async () => modal.props.onRequestClose());
  await settle();
}

async function resetInPlace() {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  await press('Configuration');
  await press('Réinitialiser le niveau');
  const buttons = alert.mock.calls[alert.mock.calls.length - 1]![2]!;
  await act(async () => buttons.find(({ style }) => style === 'destructive')!.onPress!());
  await settle();
}

async function report(title: string, card: Awaited<ReturnType<typeof resultCard>>) {
  const document = await stored();
  log(
    `${title}: card=${card.stars}/3 [finished ${card.finished}, no hint ${card.noHint}, under target ${card.underTarget}]` +
      ` | stored stars=${document.campaignStars[LEVEL]} tickets=${getTicketBalance(document)}` +
      ` leaderboard stars=${getLeaderboardStats(document, getLocalDateKey(new Date())).stars}`,
  );
  return document;
}

async function winWithHint() {
  await launchToMap(true);
  await openLevel();
  await press('Indice');
  await drawRoute();
  const card = await resultCard();
  const document = await report('  1st solve, hint used       ', card);
  expect(card).toMatchObject({ stars: 2, noHint: '✗', underTarget: '✓' });
  expect(document.campaignDrafts[LEVEL]).toBeUndefined();
}

describe('CR-D-40: second, hint-free solve of a level first won with a hint', () => {
  it('path A (reference): leave, reopen from the map, solve without a hint', async () => {
    log('path A: win with hint -> back to campaign -> reopen -> solve without hint');
    await winWithHint();
    await press('Retour à la campagne');
    await openLevel();
    await drawRoute();
    const card = await resultCard();
    const document = await report('  2nd solve, NO hint, reopened', card);
    expect(card).toMatchObject({ stars: 3, noHint: '✓', underTarget: '✓' });
    expect(document.campaignStars[LEVEL]).toBe(3);
  });

  it('path B: reset in place, solve without a hint', async () => {
    log('path B: win with hint -> reset in place -> solve without hint');
    await winWithHint();
    await dismissResult();
    await resetInPlace();
    log(`  draft written by the reset: hintUsed=${(await stored()).campaignDrafts[LEVEL]?.hintUsed}`);
    await drawRoute();
    const card = await resultCard();
    const document = await report('  2nd solve, NO hint, reset   ', card);
    expect(card).toMatchObject({ stars: 3, noHint: '✓', underTarget: '✓' });
    expect(document.campaignStars[LEVEL]).toBe(3);
  });

  it('path C: reset in place, quit the app, relaunch, solve without a hint', async () => {
    log('path C: win with hint -> reset in place -> quit app -> relaunch -> solve without hint');
    await winWithHint();
    await dismissResult();
    await resetInPlace();
    screen.unmount();
    log(`  draft on disk after quitting: hintUsed=${(await stored()).campaignDrafts[LEVEL]?.hintUsed}`);
    await launchToMap(false);
    await openLevel();
    await drawRoute();
    const card = await resultCard();
    const document = await report('  2nd solve, NO hint, relaunch', card);
    expect(card).toMatchObject({ stars: 3, noHint: '✓', underTarget: '✓' });
    expect(document.campaignStars[LEVEL]).toBe(3);
  });

  it('control: same in-place reset after a hint-free win', async () => {
    log('control 1: win without hint -> reset in place -> solve without hint');
    await launchToMap(true);
    await openLevel();
    await drawRoute();
    await resultCard();
    await dismissResult();
    await resetInPlace();
    await drawRoute();
    const card = await resultCard();
    await report('  2nd solve, NO hint, reset   ', card);
    expect(card).toMatchObject({ stars: 3, noHint: '✓', underTarget: '✓' });
  });

  it('control: documented rule, a hint still costs the star when an UNFINISHED level is reset', async () => {
    log('control 2: hint -> reset before finishing -> solve without another hint');
    await launchToMap(true);
    await openLevel();
    await press('Indice');
    await resetInPlace();
    await drawRoute();
    const card = await resultCard();
    await report('  1st solve, hint before reset', card);
    expect(card).toMatchObject({ stars: 2, noHint: '✗', underTarget: '✓' });
  });

  afterEach(() => {
    // Nothing may leave the machine: the player has no name, so nothing is submitted either.
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
