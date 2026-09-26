import { act, fireEvent, render } from '@testing-library/react-native';

import { TUTORIAL_STEPS } from '../src/content/tutorial';
import { createGameState } from '../src/game/reducer';
import { analyzeGrid } from '../src/game/rules';
import { PuzzleDefinition } from '../src/game/types';
import { useGame } from '../src/game/useGame';
import { TutorialScreen } from '../src/screens/TutorialScreen';
import { createEmptyProgress } from '../src/storage/progressStorage';
import { useProgress } from '../src/state/ProgressProvider';

const mockBoardProps: { current: { onTrainArrived?: () => void; trainRunning?: boolean } } = {
  current: {},
};
jest.mock('../src/game/components/PuzzleBoard', () => ({
  PuzzleBoard: (props: { onTrainArrived?: () => void; trainRunning?: boolean }) => {
    mockBoardProps.current = props;
    return null;
  },
}));
jest.mock('../src/game/useGame', () => ({ useGame: jest.fn() }));
jest.mock('../src/state/ProgressProvider', () => ({
  useProgress: jest.fn(),
}));

const mockedUseGame = jest.mocked(useGame);
const mockedUseProgress = jest.mocked(useProgress);
const markTutorialSeen = jest.fn(async () => true);
const navigation = {
  goBack: jest.fn(),
  navigate: jest.fn(),
  replace: jest.fn(),
};
let solved = false;

function gameFor(puzzle: PuzzleDefinition): ReturnType<typeof useGame> {
  const state = createGameState(puzzle);
  const analysis = analyzeGrid(puzzle, state.grid);
  return {
    state,
    analysis: { ...analysis, isSolved: solved },
    dispatch: jest.fn(),
    startedAtMs: null,
    completionDurationMs: null,
    hintUsed: false,
    markHintUsed: jest.fn(),
    campaignResult: null,
    isReady: true,
    canUndo: false,
    canRedo: false,
    hasStorageError: null,
  };
}

function renderTutorial() {
  const props = {
    navigation: navigation as never,
    route: { key: 'Tutorial', name: 'Tutorial', params: undefined } as never,
  };
  const screen = render(<TutorialScreen {...props} />);
  return { screen, rerender: () => screen.rerender(<TutorialScreen {...props} />) };
}

function solveCurrentStep(rerender: () => void) {
  solved = true;
  rerender();
  act(() => mockBoardProps.current.onTrainArrived?.());
}

beforeEach(() => {
  solved = false;
  jest.clearAllMocks();
  mockedUseGame.mockImplementation(({ puzzle }) => gameFor(puzzle));
  mockedUseProgress.mockReturnValue({
    progress: createEmptyProgress(),
    markTutorialSeen,
  } as unknown as ReturnType<typeof useProgress>);
});

it('marks the tutorial as seen as soon as it opens', () => {
  renderTutorial();

  expect(markTutorialSeen).toHaveBeenCalledTimes(1);
});

it('plays the lesson boards without saving them', () => {
  const { screen } = renderTutorial();

  expect(screen.getByText('Étape 1 / 3')).toBeTruthy();
  expect(screen.getByText('Trace la voie')).toBeTruthy();
  expect(mockedUseGame).toHaveBeenLastCalledWith({
    mode: 'tutorial',
    puzzle: TUTORIAL_STEPS[0]!.puzzle,
  });
});

it('moves to the next lesson once the train has arrived', () => {
  const { screen, rerender } = renderTutorial();

  solved = true;
  rerender();
  expect(screen.queryByText('Bravo !')).toBeNull();
  act(() => mockBoardProps.current.onTrainArrived?.());
  expect(screen.getByText('Bravo !')).toBeTruthy();

  solved = false;
  fireEvent.press(screen.getByRole('button', { name: 'Étape suivante' }));

  expect(screen.getByText('Étape 2 / 3')).toBeTruthy();
  expect(screen.getByText('Lis les indices')).toBeTruthy();
  expect(screen.queryByText('Bravo !')).toBeNull();
});

it('ends by sending the player to the campaign', () => {
  const { screen, rerender } = renderTutorial();

  for (let step = 1; step < TUTORIAL_STEPS.length; step += 1) {
    solveCurrentStep(rerender);
    solved = false;
    fireEvent.press(screen.getByRole('button', { name: 'Étape suivante' }));
  }
  solveCurrentStep(rerender);

  expect(screen.getByText('TUTORIEL TERMINÉ')).toBeTruthy();
  fireEvent.press(screen.getByRole('button', { name: 'Commencer la campagne' }));
  expect(navigation.replace).toHaveBeenCalledWith('Campaign');
});

it('can be skipped at any time', () => {
  const { screen } = renderTutorial();

  fireEvent.press(screen.getByRole('button', { name: 'Passer le tutoriel' }));

  expect(navigation.goBack).toHaveBeenCalled();
});
