import { act, fireEvent, render } from '@testing-library/react-native';
import { Alert } from 'react-native';

import { getHellPuzzleId } from '../../src/content/hell';
import { getPuzzleById } from '../../src/content/puzzles';
import { createGameState } from '../../src/game/reducer';
import { analyzeGrid } from '../../src/game/rules';
import { GameScreen } from '../../src/screens/GameScreen';
import { useGame } from '../../src/game/useGame';
import { createEmptyProgress, ProgressDocument } from '../../src/storage/progressStorage';
import { useProgress } from '../../src/state/ProgressProvider';
import { FULL_LINE_TEST_PUZZLE } from '../puzzleFixtures';
import { mockGame, mockNavigation, mockProgressContext } from '../mocks';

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
  return mockProgressContext({
    setLanguage,
    setVibrationEnabled,
    setSoundEnabled,
  });
}

const navigation = mockNavigation();
const route = {
  key: 'Game',
  name: 'Game',
  params: { mode: 'daily' as const, puzzleId: puzzle.id, date: '2025-01-01' },
};

beforeEach(() => {
  jest.clearAllMocks();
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
  const game = mockGame(puzzle, {
    state,
    analysis,
    dispatch: jest.fn(),
    getElapsedMs: () => Date.now() - Date.parse('2025-01-01T00:00:00.000Z'),
  });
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

it('pose l’action de l’indice sans ouvrir de fenêtre', () => {
  const state = createGameState(puzzle);
  const analysis = analyzeGrid(puzzle, state.grid);
  const dispatch = jest.fn();
  mockedUseGame.mockReturnValue(mockGame(puzzle, {
    state,
    analysis,
    dispatch,
  }));

  const screen = render(
    <GameScreen
      navigation={navigation as never}
      route={route as never}
    />,
  );

  fireEvent.press(screen.getByRole('button', { name: 'Indice' }));

  // The cell the hint is sure about gets an "undecided" mark, and that's all.
  expect(dispatch).toHaveBeenCalledWith({
    type: 'setCell',
    index: 1,
    cell: { kind: 'uncertain' },
  });
  expect(screen.queryByText(/3 rails pour 3 cases/)).toBeNull();
});

it('ouvre les règles et les mouvements depuis le bouton d’aide', () => {
  const state = createGameState(puzzle);
  const analysis = analyzeGrid(puzzle, state.grid);
  mockedUseGame.mockReturnValue(mockGame(puzzle, {
    state,
    analysis,
    dispatch: jest.fn(),
  }));

  const screen = render(
    <GameScreen
      navigation={navigation as never}
      route={route as never}
    />,
  );

  fireEvent.press(screen.getByRole('button', { name: 'Aide' }));

  expect(screen.getByText('Règles du jeu')).toBeTruthy();
  expect(screen.getByText('Lire les indices')).toBeTruthy();
  expect(screen.getByText('Tracer au doigt')).toBeTruthy();
  expect(screen.getByText('Les autres outils')).toBeTruthy();

  fireEvent.press(screen.getByRole('button', { name: 'Fermer l’aide' }));
  expect(screen.queryByText('Règles du jeu')).toBeNull();
});

it('ouvre les paramètres, modifie les préférences et réinitialise le niveau', () => {
  const dispatch = jest.fn();
  const state = createGameState(puzzle);
  const analysis = analyzeGrid(puzzle, state.grid);
  mockedUseGame.mockReturnValue(mockGame(puzzle, {
    state,
    analysis,
    dispatch,
  }));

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
  const game = mockGame(puzzle, {
    state,
    analysis,
    dispatch: jest.fn(),
    markHintUsed,
  });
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
  expect(screen.getByLabelText('En moins de 00:47 : Terminé')).toBeTruthy();
  expect(screen.getByLabelText('Sans indice : Non terminé')).toBeTruthy();
});

it('returns archive wins to the archive instead of the daily summary', () => {
  const state = createGameState(puzzle);
  const analysis = analyzeGrid(puzzle, state.grid);
  const game = mockGame(puzzle, {
    state,
    analysis: { ...analysis, isSolved: true },
    dispatch: jest.fn(),
    completionDurationMs: 65000,
  });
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
  expect(navigation.popTo).toHaveBeenCalledWith('DailyArchive');
});

it('shows the weekly challenge result with its time and reward', () => {
  const state = createGameState(puzzle);
  const analysis = analyzeGrid(puzzle, state.grid);
  mockedUseGame.mockReturnValue(mockGame(puzzle, {
    state,
    analysis: { ...analysis, isSolved: true },
    dispatch: jest.fn(),
    completionDurationMs: 125000,
  }));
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
  expect(navigation.popToTop).toHaveBeenCalled();
});

it('announces tickets for the first win only when the board is replayed at once', () => {
  const fresh = mockGame(puzzle);
  const won = {
    ...fresh,
    analysis: { ...fresh.analysis, isSolved: true },
    completionDurationMs: 125000,
  };
  /** Wins the board twice on the same screen; the win is recorded after the first time. */
  const winTwice = (params: object, record: (progress: ProgressDocument) => void) => {
    const context = createProgressContext();
    mockedUseProgress.mockReturnValue(context);
    mockedUseGame.mockReturnValue(won);
    const props = {
      navigation: navigation as never,
      route: { key: 'Game', name: 'Game', params } as never,
    };
    const screen = render(<GameScreen {...props} />);
    const draw = (solved: boolean) => {
      mockedUseGame.mockReturnValue(solved ? won : fresh);
      screen.rerender(<GameScreen {...props} />);
    };
    const announcesTickets = () => {
      act(() => mockBoardProps.current.onTrainArrived?.());
      expect(screen.getByText('Temps : 2 min 5 s')).toBeTruthy();
      return screen.queryByText(/\+\d+ (tickets|billets)/) !== null;
    };

    const announced = [announcesTickets()];
    const progress = createEmptyProgress();
    record(progress);
    mockedUseProgress.mockReturnValue({ ...context, progress });
    draw(true);
    fireEvent.press(screen.getByRole('button', { name: 'Rejouer' }));
    draw(false);
    draw(true);
    announced.push(announcesTickets());
    screen.unmount();
    return announced;
  };

  expect(
    winTwice({ mode: 'weekly', puzzleId: puzzle.id, date: '2026-W39' }, (progress) => {
      progress.weeklyBestTimes = { '2026-W39': 125000 };
    }),
  ).toEqual([true, false]);

  const hellPuzzle = { ...puzzle, id: getHellPuzzleId(1) };
  mockedGetPuzzleById.mockReturnValue(hellPuzzle);
  expect(
    winTwice({ mode: 'hell', puzzleId: hellPuzzle.id }, (progress) => {
      progress.hellCleared = 1;
    }),
  ).toEqual([true, false]);
});

it('offers one more free play board with the same settings', () => {
  const freeId = 'free-6x6-ti-abc123';
  const state = createGameState(puzzle);
  const analysis = analyzeGrid(puzzle, state.grid);
  mockedUseGame.mockReturnValue(mockGame(puzzle, {
    state,
    analysis: { ...analysis, isSolved: true },
    dispatch: jest.fn(),
    completionDurationMs: 42000,
  }));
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
  expect(navigation.popTo).toHaveBeenCalledWith('FreePlay');
});

it('marque d’un X la case que l’indice veut laisser vide', () => {
  const state = createGameState(puzzle);
  state.grid[1] = { kind: 'uncertain' };
  state.grid[2] = { kind: 'uncertain' };
  const dispatch = jest.fn();
  mockedUseGame.mockReturnValue(mockGame(puzzle, {
    state,
    analysis: analyzeGrid(puzzle, state.grid),
    dispatch,
  }));

  const screen = render(
    <GameScreen
      navigation={navigation as never}
      route={route as never}
    />,
  );

  fireEvent.press(screen.getByRole('button', { name: 'Indice' }));

  expect(dispatch).toHaveBeenCalledWith(
    expect.objectContaining({ type: 'setCell', cell: { kind: 'empty' } }),
  );
});
