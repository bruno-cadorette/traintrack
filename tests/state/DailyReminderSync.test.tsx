import { act, render } from '@testing-library/react-native';
import { AppState, AppStateStatus } from 'react-native';

import { syncDailyReminders } from '../../src/app/reminders';
import { DailyReminderSync } from '../../src/state/DailyReminderSync';
import { useProgress } from '../../src/state/ProgressProvider';
import { createEmptyProgress } from '../../src/storage/progressStorage';
import { mockProgressContext } from '../mocks';

jest.mock('../../src/state/ProgressProvider', () => ({ useProgress: jest.fn() }));
jest.mock('../../src/app/reminders', () => ({ syncDailyReminders: jest.fn(async () => undefined) }));

const sync = jest.mocked(syncDailyReminders);
const stateListeners: ((status: AppStateStatus) => void)[] = [];

function comeBack() {
  act(() => stateListeners.forEach((listener) => listener('active')));
}

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 10, 6, 23, 59, 0) });
  stateListeners.length = 0;
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    stateListeners.push(listener);
    return { remove: jest.fn() } as never;
  });
  sync.mockClear();
  const progress = createEmptyProgress();
  progress.settings.reminderEnabled = true;
  progress.completedDaily = { '2026-11-06': 'daily-2026-11-06' };
  jest.mocked(useProgress).mockReturnValue(mockProgressContext({ progress }));
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('plans again at midnight while the app stays open', () => {
  render(<DailyReminderSync />);
  expect(sync).toHaveBeenLastCalledWith(expect.objectContaining({ streak: 1, todayDone: true }));

  act(() => jest.advanceTimersByTime(61_000));

  expect(sync).toHaveBeenCalledTimes(2);
  expect(sync).toHaveBeenLastCalledWith(expect.objectContaining({ streak: 1, todayDone: false }));
});

it('plans again when the player comes back, in case the permission changed', () => {
  render(<DailyReminderSync />);
  expect(sync).toHaveBeenCalledTimes(1);
  comeBack();
  expect(sync).toHaveBeenCalledTimes(2);
});

it('plans again when the time zone changed', () => {
  const offset = jest.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(300);
  const screen = render(<DailyReminderSync />);
  screen.rerender(<DailyReminderSync />);
  expect(sync).toHaveBeenCalledTimes(1);

  offset.mockReturnValue(-60);
  screen.rerender(<DailyReminderSync />);
  expect(sync).toHaveBeenCalledTimes(2);
});
