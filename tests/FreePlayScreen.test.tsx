import { fireEvent, render } from '@testing-library/react-native';

import { parseFreePuzzleId } from '../src/content/freePlay';
import { FreePlayScreen } from '../src/screens/FreePlayScreen';
import { createEmptyProgress, ProgressDocument } from '../src/storage/progressStorage';
import { useProgress } from '../src/state/ProgressProvider';

jest.mock('../src/state/ProgressProvider', () => ({
  useProgress: jest.fn(),
}));

const mockedUseProgress = jest.mocked(useProgress);

function mockProgress(edit: (progress: ProgressDocument) => void = () => {}) {
  const progress = createEmptyProgress();
  progress.tutorialSeen = true;
  edit(progress);
  mockedUseProgress.mockReturnValue({ progress, isLoading: false } as ReturnType<
    typeof useProgress
  >);
}

function renderFreePlay() {
  const navigation = { goBack: jest.fn(), navigate: jest.fn() };
  const screen = render(
    <FreePlayScreen
      navigation={navigation as never}
      route={{ key: 'FreePlay', name: 'FreePlay', params: undefined } as never}
    />,
  );
  return { navigation, screen };
}

function startedPuzzle(navigation: { navigate: jest.Mock }) {
  const [screenName, params] = navigation.navigate.mock.calls.at(-1) as [
    string,
    { mode: string; puzzleId: string },
  ];
  expect(screenName).toBe('Game');
  expect(params.mode).toBe('free');
  return parseFreePuzzleId(params.puzzleId);
}

beforeEach(() => mockProgress());

it('starts a board with the size and grounds picked', () => {
  const { navigation, screen } = renderFreePlay();

  // New players start on 6×6 with trees.
  expect(screen.getByRole('switch', { name: 'Arbres' }).props.accessibilityState).toMatchObject({
    checked: true,
  });
  fireEvent.press(screen.getByRole('button', { name: '8×8' }));
  fireEvent.press(screen.getByRole('switch', { name: 'Arbres' }));
  fireEvent.press(screen.getByRole('switch', { name: 'Glace' }));
  fireEvent.press(screen.getByRole('switch', { name: 'Pont' }));
  expect(screen.getByText('8×8 · Glace + Pont')).toBeTruthy();
  fireEvent.press(screen.getByRole('button', { name: 'En voiture !' }));

  expect(startedPuzzle(navigation)).toMatchObject({ size: 8, terrains: ['ice', 'bridge'] });
});

it('keeps the bridge off boards smaller than 5×5', () => {
  const { navigation, screen } = renderFreePlay();

  fireEvent.press(screen.getByRole('switch', { name: 'Pont' }));
  fireEvent.press(screen.getByRole('button', { name: '4×4' }));

  expect(screen.getByRole('switch', { name: 'Pont' }).props.accessibilityState).toMatchObject({
    checked: false,
    disabled: true,
  });
  expect(screen.getByText('dès 5×5')).toBeTruthy();
  fireEvent.press(screen.getByRole('switch', { name: 'Arbres' }));
  expect(screen.getByText('Aucun terrain choisi : les règles de base.')).toBeTruthy();
  fireEvent.press(screen.getByRole('button', { name: 'En voiture !' }));

  expect(startedPuzzle(navigation)).toMatchObject({ size: 4, terrains: [] });
});

it('resumes the board left on the table and starts from its settings', () => {
  mockProgress((progress) => {
    progress.freeDraft = {
      puzzleId: 'free-7x7-si-abc123',
      grid: [{ kind: 'unknown' }],
      elapsedMs: 3000,
    };
    progress.freeSolves = { '7x7': 4 };
  });
  const { navigation, screen } = renderFreePlay();

  expect(screen.getByText('En cours · 7×7')).toBeTruthy();
  expect(screen.getByText('Gares + Glace')).toBeTruthy();
  expect(screen.getByText(/4 trajets terminés/)).toBeTruthy();
  fireEvent.press(screen.getByRole('button', { name: 'Reprendre le trajet en cours' }));
  expect(navigation.navigate).toHaveBeenCalledWith('Game', {
    mode: 'free',
    puzzleId: 'free-7x7-si-abc123',
  });

  fireEvent.press(screen.getByRole('button', { name: 'En voiture !' }));
  expect(startedPuzzle(navigation)).toMatchObject({ size: 7, terrains: ['station', 'ice'] });
});
