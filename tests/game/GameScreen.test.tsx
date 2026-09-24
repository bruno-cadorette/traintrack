import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { Share } from 'react-native';

import { PUZZLES } from '../../src/content/puzzles';
import { createGameState } from '../../src/game/reducer';
import { analyzeGrid } from '../../src/game/rules';
import { GameScreen } from '../../src/screens/GameScreen';
import { useGame } from '../../src/game/useGame';

jest.mock('../../src/game/components/PuzzleBoard', () => ({
  PuzzleBoard: () => null,
}));
jest.mock('../../src/game/useGame', () => ({ useGame: jest.fn() }));

const mockedUseGame = jest.mocked(useGame);
const puzzle = PUZZLES[0];

if (!puzzle) {
  throw new Error('Puzzle de test absent');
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

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it('affiche le temps résolu et le partage dans le puzzle quotidien', () => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2025-01-01T00:00:00.000Z'));

  const state = createGameState(puzzle);
  const analysis = analyzeGrid(puzzle, state.grid);
  const game = {
    state,
    analysis,
    dispatch: jest.fn(),
    dailyStartedAtMs: Date.now(),
    isReady: true,
    canUndo: false,
    canRedo: false,
    hasStorageError: null,
  };
  mockedUseGame.mockReturnValue(game);

  const share = jest
    .spyOn(Share, 'share')
    .mockResolvedValue({ action: Share.sharedAction } as never);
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
  });
  screen.rerender(<GameScreen {...props} />);

  expect(screen.getByText('Temps : 2 s')).toBeTruthy();
  fireEvent.press(screen.getByText('Partager mon temps'));
  expect(share).toHaveBeenCalledWith({
    title: 'Puzzle du jour TrainTrack',
    message: 'TrainTrack : puzzle du jour (2025-01-01)\nRésolu en 2 s.',
  });
});

it('affiche le raisonnement de l’indice le plus évident', () => {
  const state = createGameState(puzzle);
  const analysis = analyzeGrid(puzzle, state.grid);
  mockedUseGame.mockReturnValue({
    state,
    analysis,
    dispatch: jest.fn(),
    dailyStartedAtMs: Date.now(),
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

  fireEvent.press(screen.getByRole('button', { name: 'Fermer l’indice' }));
  expect(screen.queryByText('INDICE DE RAISONNEMENT')).toBeNull();
});
