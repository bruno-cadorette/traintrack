import { act, render } from '@testing-library/react-native';
import { AppState, AppStateStatus } from 'react-native';

import { LeaderboardError, removeScore, submitScore } from '../src/leaderboard/api';
import { LeaderboardSync } from '../src/leaderboard/LeaderboardSync';
import { useProgress } from '../src/state/ProgressProvider';
import { createEmptyProgress } from '../src/storage/progressStorage';
import { mockProgressContext } from './mocks';

jest.mock('../src/state/ProgressProvider', () => ({ useProgress: jest.fn() }));
jest.mock('../src/leaderboard/api', () => ({
  ...jest.requireActual('../src/leaderboard/api'),
  isLeaderboardConfigured: () => true,
  removeScore: jest.fn(),
  submitScore: jest.fn(),
}));

const submit = jest.mocked(submitScore);
const remove = jest.mocked(removeScore);
const stateListeners: ((status: AppStateStatus) => void)[] = [];
type Context = ReturnType<typeof useProgress>;

function player(name: string, stars = 0): Partial<Context> {
  const progress = createEmptyProgress();
  progress.playerId = 'abc123abc123abc123abc123';
  progress.ticketDay = { date: '2026-11-06', startTickets: 0 };
  progress.settings.playerName = name;
  if (stars) {
    progress.completedCampaignIds = ['a'];
    progress.campaignStars = { a: 3 };
  }
  return { progress };
}

function show(overrides: Partial<Context>) {
  const context = mockProgressContext(overrides);
  jest.mocked(useProgress).mockReturnValue(context);
  return context;
}

async function pass(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 10, 6, 12) });
  stateListeners.length = 0;
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    stateListeners.push(listener);
    return {
      remove: () => stateListeners.splice(stateListeners.indexOf(listener), 1),
    } as never;
  });
  submit.mockReset().mockResolvedValue(undefined);
  remove.mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('sends the totals once, after a short wait', async () => {
  show(player('Bruno', 3));
  render(<LeaderboardSync />);
  expect(submit).not.toHaveBeenCalled();
  await pass(2000);
  expect(submit).toHaveBeenCalledWith(expect.objectContaining({ name: 'Bruno', stars: 3 }));
  await pass(3600_000);
  expect(submit).toHaveBeenCalledTimes(1);
});

it('tries a failed send again, less and less often, and at once when the player is back', async () => {
  submit.mockRejectedValue(new LeaderboardError('network', ''));
  show(player('Bruno'));
  render(<LeaderboardSync />);
  await pass(2000);
  expect(submit).toHaveBeenCalledTimes(1);
  await pass(15_000);
  expect(submit).toHaveBeenCalledTimes(2);
  await pass(15_000);
  expect(submit).toHaveBeenCalledTimes(2);
  await pass(15_000);
  expect(submit).toHaveBeenCalledTimes(3);

  submit.mockResolvedValue(undefined);
  act(() => stateListeners.forEach((listener) => listener('active')));
  await pass(0);
  expect(submit).toHaveBeenCalledTimes(4);
  await pass(3600_000);
  expect(submit).toHaveBeenCalledTimes(4);
});

it('does not insist when the server refuses the record', async () => {
  submit.mockRejectedValue(new LeaderboardError('server', '', 400));
  show(player('Bruno'));
  render(<LeaderboardSync />);
  await pass(3600_000);
  expect(submit).toHaveBeenCalledTimes(1);
});

it('waits for the send under way, then sends only the newest values', async () => {
  let finish: () => void = () => undefined;
  submit.mockImplementationOnce(() => new Promise<void>((resolve) => (finish = resolve)));
  show(player('A'));
  const screen = render(<LeaderboardSync />);
  await pass(2000);
  show(player('B'));
  screen.rerender(<LeaderboardSync />);
  await pass(5000);
  show(player('C'));
  screen.rerender(<LeaderboardSync />);
  await pass(5000);
  expect(submit).toHaveBeenCalledTimes(1);

  finish();
  await pass(0);
  expect(submit.mock.calls.map(([score]) => score.name)).toEqual(['A', 'C']);
});

it('sends nothing and makes no player id while the save cannot be read', async () => {
  const progress = createEmptyProgress();
  progress.settings.playerName = 'Bruno';
  const context = show({ canPersist: false, progress });
  render(<LeaderboardSync />);
  await pass(60_000);
  expect(context.setPlayerId).not.toHaveBeenCalled();
  expect(submit).not.toHaveBeenCalled();
});

it('takes a player who cleared their name off the boards, once', async () => {
  const { progress } = player('');
  const context = show({ progress: { ...progress!, leaderboardRemoval: true } });
  render(<LeaderboardSync />);
  await pass(2000);
  expect(remove).toHaveBeenCalledWith('abc123abc123abc123abc123');
  expect(context.markLeaderboardRemoved).toHaveBeenCalledTimes(1);
  expect(submit).not.toHaveBeenCalled();

  // A player who never had a name has nothing to remove.
  remove.mockClear();
  show(player(''));
  render(<LeaderboardSync />);
  await pass(60_000);
  expect(remove).not.toHaveBeenCalled();
});
