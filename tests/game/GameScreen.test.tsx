import { act, fireEvent, render } from '@testing-library/react-native';
import { Alert } from 'react-native';

import { getPuzzleById } from '../../src/content/puzzles';
import { createGameState } from '../../src/game/reducer';
import { analyzeGrid } from '../../src/game/rules';
import { GameScreen } from '../../src/screens/GameScreen';
import { useGame } from '../../src/game/useGame';
import { createEmptyProgress } from '../../src/storage/progressStorage';
import { useProgress } from '../../src/state/ProgressProvider';
import { FULL_LINE_TEST_PUZZLE } from '../puzzleFixtures';

const mockBoardProps: { current: { onTrainArrived?: () => void; trainRunning?: boolean } } = {
  current: {},
};
jest.mock('../../src/game/components/PuzzleBoard', () => ({
  PuzzleBoard: (props: { onTrainArrived?: () => void; trainRunning?: boolean }) => {
    mockBoardProps.current = props;
    return null;
  },
}));
jest.mock('../../src/game/useGame', () => ({ useGame: jest.fn() }));
jest.mock('../../src/state/ProgressProvider', () => ({
  useProgress: jest.fn(),
}));
jest.mock('../../src/content/puzzles', () => ({
  getPuzzleById: jest.fn(),
}));

const mockedUseGame = jest.mocked(useGame);
const mockedUseProgress = jest.mocked(useProgress);
const puzzle = FULL_LINE_TEST_PUZZLE;
const mockedGetPuzzleById = jest.mocked(getPuzzleById);
const setLanguage = jest.fn(async () => true);
const setVibrationEnabled = jest.fn(async () => true);
const setSoundEnabled = jest.fn(async () => true);

function createProgressContext() {
  return {
    progress: createEmptyProgress(),
    isLoading: false,
    storageError: null,
    saveCampaignDraft: jest.fn(async () => true),
    completeCampaign: jest.fn(async () => true),
    prepareDailySession: jest.fn(async () => true),
    saveDailyDraft: jest.fn(async () => true),
    completeDaily: jest.fn(async () => true),
    getCampaignDraft: () => undefined,
    getDailyDraft: () => undefined,
    isCampaignCompleted: () => false,
    isDailyCompleted: () => false,
    setLanguage,
    setVibrationEnabled,
    setSoundEnabled,
    setBoard3d: jest.fn(async () => true),
    setReverseDragErases: jest.fn(async () => true),
    setPlayerName: jest.fn(async () => true),
    setTicketDay: jest.fn(async () => true),
    setPlayerId: jest.fn(async () => true),
    replaceProgress: jest.fn(async () => true),
    markTutorialSeen: jest.fn(async () => true),
    markTerrainSeen: jest.fn(async () => true),
    saveWeeklyDraft: jest.fn(async () => true),
    completeWeekly: jest.fn(async () => true),
    getWeeklyDraft: () => undefined,
    saveFreeDraft: jest.fn(async () => true),
    completeFree: jest.fn(async () => true),
    saveHellDraft: jest.fn(async () => true),
    completeHell: jest.fn(async () => true),
    getHellDraft: jest.fn(() => undefined),
    getFreeDraft: () => undefined,
    saveArchiveDraft: jest.fn(async () => true),
    completeArchive: jest.fn(async () => true),
    getArchiveDraft: () => undefined,
    getCampaignStars: () => undefined,
    setReminder: jest.fn(async () => true),
    buyCosmetic: jest.fn(async () => true),
    equipCosmetic: jest.fn(async () => true),
    setThemeMode: jest.fn(async () => true),
    markAchievementsSeen: jest.fn(async () => true),
  };
}

const navigation = {
  goBack: jest.fn(),
  navigate: jest.fn(),
  replace: jest.fn(),
};
const route = {
  key: 'Game',
  name: 'Game',
  params: { mode: 'daily' as const, puzzleId: puzzle.id, date: '2025-01-01' },
};

beforeEach(() => {
  setLanguage.mockClear();
  setVibrationEnabled.mockClear();
  setSoundEnabled.mockClear();
  navigation.navigate.mockClear();
  navigation.replace.mockClear();
  mockedUseProgress.mockReturnValue(createProgressContext());
  mockedGetPuzzleById.mockReturnValue(puzzle);
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it('ouvre la page de bilan après la victoire au défi quotidien', () => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2025-01-01T00:00:00.000Z'));

  const state = createGameState(puzzle);
  const analysis = analyzeGrid(puzzle, state.grid);
  const game = {
    state,
    analysis,
    dispatch: jest.fn(),
    startedAtMs: Date.now(),
    completionDurationMs: null,
    hintUsed: false,
    markHintUsed: jest.fn(),
    campaignResult: null,
    isReady: true,
    canUndo: false,
    canRedo: false,
    hasStorageError: null,
  };
  mockedUseGame.mockReturnValue(game);

  const props = {
    navigation: navigation as never,
    route: route as never,
  };
  const screen = render(<GameScreen {...props} />);

  expect(screen.getByText('00:00')).toBeTruthy();
  act(() => jest.advanceTimersByTime(2900));
  expect(screen.getByText('00:02')).toBeTruthy();

  mockedUseGame.mockReturnValue({
    ...game,
    analysis: { ...analysis, isSolved: true },
    completionDurationMs: 2900,
  });
  screen.rerender(<GameScreen {...props} />);

  // The summary waits for the train to run the whole track.
  expect(mockBoardProps.current.trainRunning).toBe(true);
  expect(navigation.replace).not.toHaveBeenCalled();
  act(() => mockBoardProps.current.onTrainArrived?.());

  expect(mockBoardProps.current.trainRunning).toBe(false);
  expect(navigation.replace).toHaveBeenCalledWith('DailySummary', {
    date: '2025-01-01',
    puzzleId: puzzle.id,
    durationMs: 2900,
  });
  expect(screen.queryByText('Partager mon temps')).toBeNull();
});

it('affiche le raisonnement de l’indice le plus évident', () => {
  const state = createGameState(puzzle);
  const analysis = analyzeGrid(puzzle, state.grid);
  const dispatch = jest.fn();
  mockedUseGame.mockReturnValue({
    state,
    analysis,
    dispatch,
    startedAtMs: Date.now(),
    completionDurationMs: null,
    hintUsed: false,
    markHintUsed: jest.fn(),
    campaignResult: null,
    isReady: true,
    canUndo: false,
    canRedo: false,
    hasStorageError: null,
  });

  const screen = render(
    <GameScreen
      navigation={navigation as never}
      route={route as never}
    />,
  );

  fireEvent.press(screen.getByRole('button', { name: 'Indice' }));

  expect(screen.getByText('INDICE DE RAISONNEMENT')).toBeTruthy();
  expect(screen.getByText(/3 rails pour 3 cases/)).toBeTruthy();
  expect(screen.getByText('L1 · C2')).toBeTruthy();
  // The cell the hint is sure about gets an "undecided" mark.
  expect(dispatch).toHaveBeenCalledWith({
    type: 'setCell',
    index: 1,
    cell: { kind: 'uncertain' },
  });

  fireEvent.press(screen.getByRole('button', { name: 'Fermer l’indice' }));
  expect(screen.queryByText('INDICE DE RAISONNEMENT')).toBeNull();
});

it('ouvre les règles et les mouvements depuis le bouton d’aide', () => {
  const state = createGameState(puzzle);
  const analysis = analyzeGrid(puzzle, state.grid);
  mockedUseGame.mockReturnValue({
    state,
    analysis,
    dispatch: jest.fn(),
    startedAtMs: Date.now(),
    completionDurationMs: null,
    hintUsed: false,
    markHintUsed: jest.fn(),
    campaignResult: null,
    isReady: true,
    canUndo: false,
    canRedo: false,
    hasStorageError: null,
  });

  const screen = render(
    <GameScreen
      navigation={navigation as never}
      route={route as never}
    />,
  );

  fireEvent.press(screen.getByRole('button', { name: 'Aide' }));

  expect(screen.getByText('Règles du jeu')).toBeTruthy();
  expect(screen.getByText('LIRE LES INDICES')).toBeTruthy();
  expect(screen.getByText('TRACER AU DOIGT')).toBeTruthy();
  expect(screen.getByText('LES AUTRES OUTILS')).toBeTruthy();

  fireEvent.press(screen.getByRole('button', { name: 'Fermer l’aide' }));
  expect(screen.queryByText('Règles du jeu')).toBeNull();
});

it('ouvre les paramètres, modifie les préférences et réinitialise le niveau', () => {
  const dispatch = jest.fn();
  const state = createGameState(puzzle);
  const analysis = analyzeGrid(puzzle, state.grid);
  mockedUseGame.mockReturnValue({
    state,
    analysis,
    dispatch,
    startedAtMs: Date.now(),
    completionDurationMs: null,
    hintUsed: false,
    markHintUsed: jest.fn(),
    campaignResult: null,
    isReady: true,
    canUndo: false,
    canRedo: false,
    hasStorageError: null,
  });

  const alert = jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => {
    buttons?.find((button) => button.style === 'destructive')?.onPress?.();
  });
  const screen = render(
    <GameScreen
      navigation={navigation as never}
      route={route as never}
    />,
  );

  fireEvent.press(screen.getByRole('button', { name: 'Configuration' }));
  expect(screen.getByText('Paramètres')).toBeTruthy();
  fireEvent.press(screen.getByRole('button', { name: 'English' }));
  expect(setLanguage).toHaveBeenCalledWith('en');
  fireEvent.press(screen.getByRole('switch', { name: 'Vibration' }));
  expect(setVibrationEnabled).toHaveBeenCalledWith(false);
  fireEvent.press(screen.getByRole('switch', { name: 'Effets sonores' }));
  expect(setSoundEnabled).toHaveBeenCalledWith(false);

  fireEvent.press(screen.getByRole('button', { name: 'Réinitialiser le niveau' }));

  expect(alert).toHaveBeenCalledWith(
    'Réinitialiser le niveau ?',
    'La grille de ce niveau sera remise à son état initial.',
    expect.any(Array),
  );
  expect(dispatch).toHaveBeenCalledWith({ type: 'restart' });
});

it('shows the stars earned on a campaign level and what each one needs', () => {
  const state = createGameState(puzzle);
  const analysis = analyzeGrid(puzzle, state.grid);
  const markHintUsed = jest.fn();
  const game = {
    state,
    analysis,
    dispatch: jest.fn(),
    startedAtMs: Date.now(),
    completionDurationMs: null,
    hintUsed: false,
    markHintUsed,
    campaignResult: null,
    isReady: true,
    canUndo: false,
    canRedo: false,
    hasStorageError: null,
  };
  mockedUseGame.mockReturnValue(game);
  const campaignRoute = {
    key: 'Game',
    name: 'Game',
    params: { mode: 'campaign' as const, puzzleId: puzzle.id },
  };
  const props = { navigation: navigation as never, route: campaignRoute as never };
  const screen = render(<GameScreen {...props} />);

  // The campaign timer shows the target time of the third star (47 s on 3×3).
  expect(screen.getByText('/ 00:47')).toBeTruthy();
  fireEvent.press(screen.getByRole('button', { name: 'Indice' }));
  expect(markHintUsed).toHaveBeenCalled();
  expect(screen.getByText(/retire l’étoile « sans indice »/)).toBeTruthy();
  fireEvent.press(screen.getByRole('button', { name: 'Fermer l’indice' }));

  mockedUseGame.mockReturnValue({
    ...game,
    analysis: { ...analysis, isSolved: true },
    completionDurationMs: 30000,
    campaignResult: { stars: 2, noHint: false, underTarget: true, targetMs: 47000 },
  });
  screen.rerender(<GameScreen {...props} />);
  act(() => mockBoardProps.current.onTrainArrived?.());

  expect(screen.getByLabelText('2 étoiles sur 3')).toBeTruthy();
  expect(screen.getByText('Sans indice')).toBeTruthy();
  expect(screen.getByText('En moins de 00:47')).toBeTruthy();
  expect(screen.getByText('✗')).toBeTruthy();
});

it('returns archive wins to the archive instead of the daily summary', () => {
  const state = createGameState(puzzle);
  const analysis = analyzeGrid(puzzle, state.grid);
  const game = {
    state,
    analysis: { ...analysis, isSolved: true },
    dispatch: jest.fn(),
    startedAtMs: Date.now(),
    completionDurationMs: 65000,
    hintUsed: false,
    markHintUsed: jest.fn(),
    campaignResult: null,
    isReady: true,
    canUndo: false,
    canRedo: false,
    hasStorageError: null,
  };
  mockedUseGame.mockReturnValue(game);
  const archiveRoute = {
    key: 'Game',
    name: 'Game',
    params: { mode: 'archive' as const, puzzleId: puzzle.id, date: '2025-02-02' },
  };
  const screen = render(
    <GameScreen navigation={navigation as never} route={archiveRoute as never} />,
  );
  act(() => mockBoardProps.current.onTrainArrived?.());

  expect(navigation.replace).not.toHaveBeenCalled();
  expect(screen.getByText('Temps : 1 min 5 s')).toBeTruthy();
  fireEvent.press(screen.getByRole('button', { name: 'Retour aux archives' }));
  expect(navigation.navigate).toHaveBeenCalledWith('DailyArchive');
});

it('shows the weekly challenge result with its time and reward', () => {
  const state = createGameState(puzzle);
  const analysis = analyzeGrid(puzzle, state.grid);
  mockedUseGame.mockReturnValue({
    state,
    analysis: { ...analysis, isSolved: true },
    dispatch: jest.fn(),
    startedAtMs: Date.now(),
    completionDurationMs: 125000,
    hintUsed: false,
    markHintUsed: jest.fn(),
    campaignResult: null,
    isReady: true,
    canUndo: false,
    canRedo: false,
    hasStorageError: null,
  });
  const weeklyRoute = {
    key: 'Game',
    name: 'Game',
    params: { mode: 'weekly' as const, puzzleId: puzzle.id, date: '2026-W39' },
  };
  const screen = render(
    <GameScreen navigation={navigation as never} route={weeklyRoute as never} />,
  );

  expect(screen.getByText('Semaine 39')).toBeTruthy();
  expect(screen.getByText('3×3 · Défi de la semaine')).toBeTruthy();
  act(() => mockBoardProps.current.onTrainArrived?.());

  expect(navigation.replace).not.toHaveBeenCalled();
  expect(screen.getByText(/Défi de la semaine relevé ! \+100 tickets/)).toBeTruthy();
  expect(screen.getByText('Temps : 2 min 5 s')).toBeTruthy();
  fireEvent.press(screen.getByRole('button', { name: 'Retour au menu' }));
  expect(navigation.navigate).toHaveBeenCalledWith('Home');
});

it('offers one more free play board with the same settings', () => {
  const freeId = 'free-6x6-ti-abc123';
  const state = createGameState(puzzle);
  const analysis = analyzeGrid(puzzle, state.grid);
  mockedUseGame.mockReturnValue({
    state,
    analysis: { ...analysis, isSolved: true },
    dispatch: jest.fn(),
    startedAtMs: Date.now(),
    completionDurationMs: 42000,
    hintUsed: false,
    markHintUsed: jest.fn(),
    campaignResult: null,
    isReady: true,
    canUndo: false,
    canRedo: false,
    hasStorageError: null,
  });
  mockedGetPuzzleById.mockReturnValue({ ...puzzle, id: freeId });
  const freeRoute = {
    key: 'Game',
    name: 'Game',
    params: { mode: 'free' as const, puzzleId: freeId },
  };
  const screen = render(
    <GameScreen navigation={navigation as never} route={freeRoute as never} />,
  );

  expect(screen.getByText('Voyage libre')).toBeTruthy();
  expect(screen.getByText('3×3 · Trajet n° 1')).toBeTruthy();
  act(() => mockBoardProps.current.onTrainArrived?.());

  expect(screen.getByText('Trajet terminé ! +5 tickets.')).toBeTruthy();
  expect(screen.getByText('Temps : 42 s')).toBeTruthy();
  expect(screen.queryByText('Rejouer')).toBeNull();
  fireEvent.press(screen.getByRole('button', { name: 'Encore un' }));
  const [screenName, params] = navigation.replace.mock.calls[0] as [
    string,
    { mode: string; puzzleId: string },
  ];
  expect(screenName).toBe('Game');
  expect(params.mode).toBe('free');
  expect(params.puzzleId).toMatch(/^free-6x6-ti-[a-z0-9]{6}$/);
  expect(params.puzzleId).not.toBe(freeId);
  screen.unmount();

  const again = render(
    <GameScreen navigation={navigation as never} route={freeRoute as never} />,
  );
  act(() => mockBoardProps.current.onTrainArrived?.());
  fireEvent.press(again.getByRole('button', { name: 'Changer les réglages' }));
  expect(navigation.navigate).toHaveBeenCalledWith('FreePlay');
});

it('marque d’un X la case que l’indice veut laisser vide', () => {
  const state = createGameState(puzzle);
  state.grid[1] = { kind: 'uncertain' };
  state.grid[2] = { kind: 'uncertain' };
  const dispatch = jest.fn();
  mockedUseGame.mockReturnValue({
    state,
    analysis: analyzeGrid(puzzle, state.grid),
    dispatch,
    startedAtMs: Date.now(),
    completionDurationMs: null,
    hintUsed: false,
    markHintUsed: jest.fn(),
    campaignResult: null,
    isReady: true,
    canUndo: false,
    canRedo: false,
    hasStorageError: null,
  });

  const screen = render(
    <GameScreen
      navigation={navigation as never}
      route={route as never}
    />,
  );

  fireEvent.press(screen.getByRole('button', { name: 'Indice' }));

  expect(screen.getByText('Cette case doit rester vide')).toBeTruthy();
  expect(dispatch).toHaveBeenCalledWith(
    expect.objectContaining({ type: 'setCell', cell: { kind: 'empty' } }),
  );
});
