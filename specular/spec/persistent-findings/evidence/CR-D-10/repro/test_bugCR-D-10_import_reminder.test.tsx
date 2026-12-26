/**
 * CR-D-10: importing a save that has reminders on, on a device that has not
 * granted notification permission, shows "Daily reminder: on" but never asks
 * for the permission and never schedules anything.
 *
 * Level 0: the real <App /> is driven only through its own buttons and fields.
 * The save code is produced by the real export of a first device on which the
 * player turned the switch on by hand. Nothing in src/ is mocked or patched.
 *
 * Only the phone is faked, at the expo-notifications boundary: a permission
 * state and a list of scheduled notifications. The "never asked" response is
 * what expo-notifications' NotificationPermissionsModule.kt (getPermissionsWithPromiseImplApi33)
 * returns on a fresh Android 13+ install: granted=false, canAskAgain=true.
 *
 * Run with test_bugCR-D-10_run.sh.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { Alert, AppState, Platform, Share } from 'react-native';

import App from '../App';
import { FEATURES } from '../src/app/features';

type PhonePermission = 'never-asked' | 'granted' | 'blocked';

const mockPhone = {
  permission: 'never-asked' as PhonePermission,
  answer: 'granted' as PhonePermission,
  prompts: 0,
  syncs: 0,
  scheduled: [] as Date[],
};

jest.mock('expo-notifications', () => {
  const response = () => ({
    status: mockPhone.permission === 'granted' ? 'granted' : 'denied',
    granted: mockPhone.permission === 'granted',
    canAskAgain: mockPhone.permission !== 'blocked',
    expires: 'never',
  });
  return {
    AndroidImportance: { DEFAULT: 3 },
    SchedulableTriggerInputTypes: { DATE: 'date' },
    getPermissionsAsync: async () => response(),
    requestPermissionsAsync: async () => {
      mockPhone.prompts += 1;
      mockPhone.permission = mockPhone.answer;
      return response();
    },
    cancelAllScheduledNotificationsAsync: async () => {
      mockPhone.syncs += 1;
      mockPhone.scheduled = [];
    },
    setNotificationChannelAsync: async () => null,
    scheduleNotificationAsync: async (request: { trigger: { date: Date } }) => {
      mockPhone.scheduled.push(request.trigger.date);
      return `id-${mockPhone.scheduled.length}`;
    },
  };
});

// The library's own jest mock: without it the provider waits for a native size.
jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default,
);

// jest-expo pretends to be Expo Go, where the app hides reminders. A development
// or store build has them on (src/app/features.ts); the project's own tests set
// the same flag (tests/app/reminders.test.ts, tests/HomeScreen.test.tsx).
FEATURES.dailyReminders = true;

const log = (line: string) => process.stdout.write(`${line}\n`);
const appStateListeners = new Set<(status: string) => void>();
const wait = (ms: number) => act(async () => new Promise((done) => setTimeout(done, ms)));

function newPhone(permission: PhonePermission, answer: PhonePermission = 'granted') {
  Object.assign(mockPhone, { permission, answer, prompts: 0, syncs: 0, scheduled: [] });
}

function setClock(iso: string) {
  jest.setSystemTime(new Date(iso));
}

async function resumeApp() {
  await act(async () => {
    appStateListeners.forEach((listener) => listener('background'));
    appStateListeners.forEach((listener) => listener('active'));
  });
  await wait(50);
}

async function launchApp() {
  const screen = render(<App />);
  // A new phone opens the tutorial first: the player skips it.
  const skip = { name: /^(Passer le tutoriel|Skip the tutorial)$/ };
  await wait(300);
  if (screen.queryByRole('button', skip)) {
    fireEvent.press(screen.getByRole('button', skip));
  }
  await waitFor(() => screen.getByRole('button', { name: /^(Configuration|Settings)$/ }), {
    timeout: 10000,
  });
  await wait(50);
  return screen;
}
type Screen = Awaited<ReturnType<typeof launchApp>>;

async function openSettings(screen: Screen) {
  fireEvent.press(screen.getByRole('button', { name: /^(Configuration|Settings)$/ }));
  await waitFor(() => reminderSwitch(screen));
}
const reminderSwitch = (screen: Screen) =>
  screen.getByRole('switch', { name: /^(Rappel quotidien|Daily reminder)$/ });
const switchIsOn = (screen: Screen) =>
  reminderSwitch(screen).props.accessibilityState.checked as boolean;
const blockedMessage = (screen: Screen) =>
  screen.queryByText(/Les notifications sont bloquées|Notifications are blocked/) !== null;

function report(label: string, screen: Screen) {
  log(
    `  ${label.padEnd(58)} switch=${switchIsOn(screen) ? 'ON ' : 'OFF'} prompts=${mockPhone.prompts}` +
      ` syncs=${mockPhone.syncs} scheduled=${mockPhone.scheduled.length} warning=${blockedMessage(screen)}`,
  );
}

/** Device A: the player turns reminders on by hand, then exports the save. */
async function exportSaveWithRemindersOn(): Promise<string> {
  await AsyncStorage.clear();
  newPhone('never-asked');
  const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' });
  const screen = await launchApp();
  await openSettings(screen);
  fireEvent.press(reminderSwitch(screen));
  await waitFor(() => expect(switchIsOn(screen)).toBe(true));
  await wait(50);
  report('device A, switch turned on by hand', screen);
  expect(mockPhone.prompts).toBe(1);
  expect(mockPhone.scheduled.length).toBeGreaterThan(0);

  fireEvent.press(screen.getByRole('button', { name: /^(Exporter|Export)$/ }));
  fireEvent.press(screen.getByRole('button', { name: /^(Partager le code|Share the code)$/ }));
  await wait(20);
  const code = (share.mock.calls[0]![0] as { message: string }).message;
  screen.unmount();
  await AsyncStorage.clear();
  return code;
}

/** Device B: pastes the code in Settings, Import, and confirms the dialog. */
async function importSave(screen: Screen, code: string) {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  fireEvent.press(screen.getByRole('button', { name: /^(Importer|Import)$/ }));
  fireEvent.changeText(screen.getByPlaceholderText('TRAINTRACK1.…'), code);
  fireEvent.press(screen.getByRole('button', { name: /^(Importer ce code|Import this code)$/ }));
  const buttons = alert.mock.calls[0]![2]!;
  await act(async () => buttons.find((button) => button.style === 'destructive')!.onPress!());
  await waitFor(() => screen.getByText(/^(Partie importée !|Game imported!)$/));
  await wait(50);
}

beforeEach(() => {
  jest.useFakeTimers({
    now: new Date('2026-12-10T10:00:00'),
    doNotFake: [
      'hrtime', 'nextTick', 'performance', 'queueMicrotask', 'requestAnimationFrame',
      'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback', 'setImmediate',
      'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout',
    ],
  });
  globalThis.fetch = jest.fn(async () => {
    throw new Error('offline');
  }) as never;
  appStateListeners.clear();
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((type: string, listener: never) => {
    if (type === 'change') {
      appStateListeners.add(listener);
    }
    return { remove: () => appStateListeners.delete(listener) };
  }) as never);
});

afterEach(() => {
  cleanup();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

jest.setTimeout(120000);

it('environment: a phone build with reminders available', () => {
  log(`\n[${Platform.OS}] FEATURES.dailyReminders=${FEATURES.dailyReminders}`);
  expect(['android', 'ios']).toContain(Platform.OS);
  expect(FEATURES.dailyReminders).toBe(true);
});

it('control: the same import on a phone that already allows notifications', async () => {
  log(`\n[${Platform.OS}] CONTROL permission already granted`);
  const code = await exportSaveWithRemindersOn();
  newPhone('granted');
  const screen = await launchApp();
  await openSettings(screen);
  await importSave(screen, code);
  report('device B, after import', screen);
  expect(switchIsOn(screen)).toBe(true);
  expect(mockPhone.scheduled.length).toBeGreaterThan(0);
});

it('BUG: import with reminders on, permission never asked, player keeps playing for days', async () => {
  log(`\n[${Platform.OS}] BUG permission never asked`);
  const code = await exportSaveWithRemindersOn();
  newPhone('never-asked');
  let screen = await launchApp();
  await openSettings(screen);
  report('device B, before import', screen);
  await importSave(screen, code);
  report('device B, after import', screen);

  // The hour buttons only show while the switch is on; choosing one does not help.
  fireEvent.press(screen.getByRole('button', { name: /^(9 h|9:00)$/ }));
  await wait(50);
  report('player picks another reminder hour', screen);

  for (const day of ['11', '12', '13']) {
    setClock(`2026-12-${day}T08:00:00`);
    await resumeApp();
    report(`app resumed on 2026-12-${day}`, screen);
  }
  screen.unmount();
  setClock('2026-12-14T08:00:00');
  screen = await launchApp();
  await openSettings(screen);
  report('app killed and started again on 2026-12-14', screen);

  const observed = {
    switchOn: switchIsOn(screen),
    prompts: mockPhone.prompts,
    scheduled: mockPhone.scheduled.length,
    warning: blockedMessage(screen),
  };
  log(`  observed after 5 days: ${JSON.stringify(observed)}`);
  // Correct behaviour: "on" means reminders are scheduled, or the player is
  // asked for the permission, or told that notifications are blocked.
  expect(
    !observed.switchOn || observed.scheduled > 0 || observed.prompts > 0 || observed.warning,
  ).toBe(true);
});

it('BUG: permission then granted in the system settings, app resumed the same day', async () => {
  log(`\n[${Platform.OS}] BUG permission granted later in the system settings`);
  const code = await exportSaveWithRemindersOn();
  newPhone('never-asked');
  const screen = await launchApp();
  await openSettings(screen);
  await importSave(screen, code);
  report('device B, after import', screen);

  mockPhone.permission = 'granted';
  await resumeApp();
  report('permission granted in system settings, resumed same day', screen);
  const sameDay = mockPhone.scheduled.length;

  setClock('2026-12-11T08:00:00');
  await resumeApp();
  report('resumed the next day', screen);
  log(`  scheduled: same day=${sameDay}, next day=${mockPhone.scheduled.length}`);
  expect(sameDay).toBeGreaterThan(0);
});

it('workaround: switching off and on again asks for the permission', async () => {
  log(`\n[${Platform.OS}] WORKAROUND off then on`);
  const code = await exportSaveWithRemindersOn();
  newPhone('never-asked');
  const screen = await launchApp();
  await openSettings(screen);
  await importSave(screen, code);
  report('device B, after import', screen);
  fireEvent.press(reminderSwitch(screen));
  await waitFor(() => expect(switchIsOn(screen)).toBe(false));
  fireEvent.press(reminderSwitch(screen));
  await waitFor(() => expect(switchIsOn(screen)).toBe(true));
  await wait(50);
  report('switched off and on again', screen);
  expect(mockPhone.prompts).toBe(1);
  expect(mockPhone.scheduled.length).toBeGreaterThan(0);
});
