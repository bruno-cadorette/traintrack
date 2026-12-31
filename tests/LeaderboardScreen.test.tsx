import { act, render } from '@testing-library/react-native';

import { fetchLeaderboard, fetchRank } from '../src/leaderboard/api';
import { LeaderboardScreen } from '../src/screens/LeaderboardScreen';
import { useProgress } from '../src/state/ProgressProvider';
import { createEmptyProgress } from '../src/storage/progressStorage';
import { mockNavigation, mockProgressContext } from './mocks';

jest.mock('../src/state/ProgressProvider', () => ({ useProgress: jest.fn() }));
jest.mock('../src/leaderboard/api', () => ({
  ...jest.requireActual('../src/leaderboard/api'),
  isLeaderboardConfigured: () => true,
  fetchLeaderboard: jest.fn(),
  fetchRank: jest.fn(),
}));

const board = jest.mocked(fetchLeaderboard);
const rank = jest.mocked(fetchRank);
const MY_RECORD = 'abc123abc123abc';

function player(playerName: string) {
  const progress = createEmptyProgress();
  progress.playerId = `${MY_RECORD}123abc123`;
  progress.settings.playerName = playerName;
  return progress;
}

async function open(overrides: Parameters<typeof mockProgressContext>[0]) {
  jest.mocked(useProgress).mockReturnValue(mockProgressContext(overrides));
  const screen = render(
    <LeaderboardScreen
      navigation={mockNavigation() as never}
      route={{ key: 'Leaderboard', name: 'Leaderboard', params: undefined } as never}
    />,
  );
  await act(async () => undefined);
  return screen;
}

const others = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    recordId: `other${index}`,
    name: `Joueur ${index}`,
    value: 200 - index,
  }));

beforeEach(() => {
  board.mockReset().mockResolvedValue(others(50));
  rank.mockReset().mockResolvedValue(84);
});

it('asks for the real rank of a player past the end of the list', async () => {
  const screen = await open({ progress: player('Bruno') });
  expect(rank).toHaveBeenCalledWith(
    'stars',
    expect.any(String),
    { recordId: MY_RECORD, value: 0 },
    expect.anything(),
  );
  expect(screen.getByText('84')).toBeTruthy();
  expect(screen.queryByText('51')).toBeNull();
});

it('does not make up a rank when the server cannot tell', async () => {
  rank.mockRejectedValue(new Error('offline'));
  const screen = await open({ progress: player('Bruno') });
  expect(screen.getByText('51+')).toBeTruthy();
});

it('ranks from the list itself when it is not full', async () => {
  board.mockResolvedValue(others(3));
  const screen = await open({ progress: player('Bruno') });
  expect(screen.getByText('4')).toBeTruthy();
  expect(rank).not.toHaveBeenCalled();
});

it('hides the record of a player who has just cleared their name', async () => {
  board.mockResolvedValue([{ recordId: MY_RECORD, name: 'Bruno', value: 12 }, ...others(1)]);
  const screen = await open({ progress: player('') });
  expect(screen.queryByText(/Bruno/)).toBeNull();
  expect(screen.getByText('Joueur 0')).toBeTruthy();
});

it('says that nothing is saved instead of asking for a name that would be lost', async () => {
  const screen = await open({
    canPersist: false,
    progress: player(''),
    storageError: 'La progression locale est indisponible pour le moment.',
  });
  expect(screen.queryByText('Choisir mon nom')).toBeNull();
  expect(screen.getByText(/rien n’est sauvegardé/)).toBeTruthy();
});
