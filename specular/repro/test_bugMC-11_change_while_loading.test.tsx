/**
 * MC-11: a setting changed while the save is loading is lost.
 *
 * Drives the unmodified <App /> with taps on its own buttons. The only help is
 * timing (escalation level 1): the answer of AsyncStorage.getItem is late.
 *
 * The native splash screen can hide this window, so it is modelled instead of
 * being ignored: `mockSplash.kept` follows expo-splash-screen 57.0.9 for Android
 * (SplashScreenManager.kt:17 starts true, :101 hide() sets it to false, nothing
 * sets it back to true in the same process). tap() refuses to press anything
 * while it is up.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, fireEvent, render } from '@testing-library/react-native';

import App from '../App';
import { getLocalDateKey } from '../src/game/daily';
import {
  createEmptyProgress,
  PROGRESS_STORAGE_KEY,
  ProgressDocument,
  saveProgress,
} from '../src/storage/progressStorage';

const mockSplash = { kept: true, held: 0 };
jest.mock('expo-splash-screen', () => ({
  setOptions: () => undefined,
  preventAutoHideAsync: async () => {
    mockSplash.held += 1;
    return true;
  },
  hide: () => {
    mockSplash.kept = false;
  },
}));

type Screen = ReturnType<typeof render>;

const storage = jest.mocked(AsyncStorage);
const readNow = storage.getItem.getMockImplementation()!;
/** How long the phone takes to answer the read of the save. */
let readMs = 0;
let log: string[] = [];
let mountedAt = 0;

const say = (line: string) => log.push(line);
const at = () => `t=${String(Date.now() - mountedAt).padStart(5)} ms`;

jest.setTimeout(20000);

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date(2026, 10, 2, 8, 0, 0) });
  globalThis.fetch = jest.fn(async () => {
    throw new Error('offline');
  }) as never;
  readMs = 0;
  log = [];
  storage.getItem.mockImplementation(async (key, callback) => {
    const value = await readNow(key, callback);
    if (key === PROGRESS_STORAGE_KEY && readMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, readMs));
    }
    return value;
  });
  await AsyncStorage.clear();
  // A returning player: tutorial done, all settings at their defaults.
  await saveProgress({
    ...createEmptyProgress(),
    tutorialSeen: true,
    playerId: 'savedplayer0000000000001',
    ticketDay: { date: getLocalDateKey(new Date()), startTickets: 0 },
  });
});

afterEach(() => {
  cleanup();
  jest.useRealTimers();
  process.stdout.write(`\n### ${expect.getState().currentTestName}\n${log.map((l) => `    ${l}\n`).join('')}`);
});

async function pass(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

async function mount(): Promise<Screen> {
  mountedAt = Date.now();
  const screen = render(<App />);
  // First native layout pass of the SafeAreaProvider.
  await act(async () => {
    fireEvent(screen.UNSAFE_root.findByType('RNCSafeAreaProvider' as never), 'insetsChange', {
      nativeEvent: {
        insets: { top: 24, bottom: 16, left: 0, right: 0 },
        frame: { x: 0, y: 0, width: 390, height: 844 },
      },
    });
  });
  return screen;
}

/** The process starts: the splash screen is up until hide(). */
async function coldStart(): Promise<Screen> {
  mockSplash.kept = true;
  return mount();
}

/**
 * Android destroys and creates the activity again (font size, display size or
 * language changed, or "Don't keep activities") while the process lives:
 * ReactDelegate.unloadApp() stops the surface, loadApp() starts a new one in the
 * same JavaScript runtime. App.tsx is not evaluated again and the splash screen
 * singleton keeps its state.
 */
async function recreateActivity(screen: Screen): Promise<Screen> {
  screen.unmount();
  return mount();
}

function tap(screen: Screen, role: 'button' | 'switch', name: string): boolean {
  if (mockSplash.kept) {
    say(`${at()}  tap "${name}": impossible, the splash screen covers the menu`);
    return false;
  }
  fireEvent.press(screen.getByRole(role, { name }));
  say(`${at()}  tap "${name}"`);
  return true;
}

const switchOn = (screen: Screen, name: string) =>
  screen.getByRole('switch', { name }).props.accessibilityState.checked as boolean;

async function stored(): Promise<ProgressDocument> {
  return JSON.parse((await readNow(PROGRESS_STORAGE_KEY))!) as ProgressDocument;
}

const WARNING = /sauvegard(ée|er)\.|indisponible|pas pu/i;
const warningShown = (screen: Screen) =>
  screen.queryAllByText(WARNING, { includeHiddenElements: true }).length > 0;

// Assumed pace of a quick player, from the first frame of the menu.
const OPEN_SETTINGS_AT = 300;
const TAP_SWITCH_AT = 700;

async function changeSound(screen: Screen) {
  await pass(OPEN_SETTINGS_AT);
  if (!tap(screen, 'button', 'Configuration')) {
    return false;
  }
  await pass(TAP_SWITCH_AT - OPEN_SETTINGS_AT);
  return tap(screen, 'switch', 'Effets sonores');
}

it('LEVEL 0 cold start, read answers at once: the change is kept', async () => {
  const screen = await coldStart();
  await pass(0);
  expect(await changeSound(screen)).toBe(true);
  await pass(3000);
  say(`switch on screen: ${switchOn(screen, 'Effets sonores') ? 'ON' : 'OFF'}, stored soundEnabled: ${(await stored()).settings.soundEnabled}`);
  expect(switchOn(screen, 'Effets sonores')).toBe(false);
  expect((await stored()).settings.soundEnabled).toBe(false);
});

it('LEVEL 0 activity recreated, read answers at once: the change is kept', async () => {
  const first = await coldStart();
  await pass(1000);
  const screen = await recreateActivity(first);
  await pass(0);
  expect(await changeSound(screen)).toBe(true);
  await pass(3000);
  say(`switch on screen: ${switchOn(screen, 'Effets sonores') ? 'ON' : 'OFF'}, stored soundEnabled: ${(await stored()).settings.soundEnabled}`);
  expect((await stored()).settings.soundEnabled).toBe(false);
});

it('LEVEL 0 control: a change that cannot be written does show a warning', async () => {
  const screen = await coldStart();
  await pass(1000);
  expect(warningShown(screen)).toBe(false);
  storage.setItem.mockRejectedValueOnce(new Error('disk full'));
  expect(await changeSound(screen)).toBe(true);
  await pass(1000);
  say(`write refused; warning shown: ${warningShown(screen)}`);
  expect(warningShown(screen)).toBe(true);
});

it('LEVEL 1 cold start, read takes 1500 ms: the splash screen prevents the tap', async () => {
  readMs = 1500;
  const screen = await coldStart();
  expect(await changeSound(screen)).toBe(false);
  await pass(1100);
  expect(mockSplash.kept).toBe(true);
  say(`${at()}  splash screen still up, save not read`);
  await pass(200);
  expect(mockSplash.kept).toBe(false);
  say(`${at()}  save read, splash screen lifted`);
});

it('LEVEL 1 activity recreated, read takes 1500 ms: THE CHANGE IS LOST', async () => {
  const first = await coldStart();
  await pass(1000);
  const heldBefore = mockSplash.held;
  readMs = 1500;
  say('--- activity recreated in the living process ---');
  const screen = await recreateActivity(first);
  expect(mockSplash.held).toBe(heldBefore); // holdSplashScreen() is not called again
  expect(mockSplash.kept).toBe(false); // so nothing covers the loading menu
  const writes = storage.setItem.mock.calls.length;

  expect(await changeSound(screen)).toBe(true);
  await pass(0);
  const during = switchOn(screen, 'Effets sonores');
  say(`${at()}  switch on screen: ${during ? 'ON' : 'OFF'}  (the player sees the change)`);
  expect(during).toBe(false);

  await pass(1000);
  const after = switchOn(screen, 'Effets sonores');
  const warned = warningShown(screen);
  say(`${at()}  save loaded; switch on screen: ${after ? 'ON' : 'OFF'}, warning shown: ${warned}`);

  await pass(10000);
  const disk = (await stored()).settings.soundEnabled;
  const written = storage.setItem.mock.calls.slice(writes)
    .filter(([key, value]) => key === PROGRESS_STORAGE_KEY && !JSON.parse(value).settings.soundEnabled).length;
  say(`${at()}  stored soundEnabled: ${disk}; writes that carried the change: ${written}`);

  readMs = 0;
  screen.unmount();
  const next = await coldStart();
  await pass(1000);
  tap(next, 'button', 'Configuration');
  const relaunch = switchOn(next, 'Effets sonores');
  say(`next launch: switch on screen: ${relaunch ? 'ON' : 'OFF'}`);

  // Expected: OFF everywhere, or a message. Actual:
  expect({ after, warned, disk, written, relaunch }).toEqual({
    after: true, warned: false, disk: true, written: 0, relaunch: true,
  });
  say('BUG: the change was shown, then undone; never written; no message');
});

it('LEVEL 1 same window, the other settings are lost too', async () => {
  const first = await coldStart();
  await pass(1000);
  readMs = 1500;
  const screen = await recreateActivity(first);
  await pass(300);
  tap(screen, 'button', 'Configuration');
  await pass(200);
  tap(screen, 'switch', 'Vibration');
  tap(screen, 'button', 'Sombre');
  const name = screen.getByLabelText('Ton nom');
  fireEvent.changeText(name, 'Alex');
  fireEvent(name, 'blur');
  say(`${at()}  type the player name "Alex"`);
  tap(screen, 'button', 'English');
  await pass(0);
  expect(screen.getByRole('switch', { name: 'Vibration' }).props.accessibilityState.checked).toBe(false);
  say(`${at()}  dialog in English: ${screen.queryAllByText('Sound effects').length > 0}`);
  await pass(10000);
  const { vibrationEnabled, themeMode, playerName, language } = (await stored()).settings;
  say(`stored: ${JSON.stringify({ vibrationEnabled, themeMode, playerName, language })}, warning shown: ${warningShown(screen)}`);
  expect({ vibrationEnabled, themeMode, playerName, language }).toEqual({
    vibrationEnabled: true, themeMode: 'system', playerName: '', language: 'fr',
  });
});

// The player taps the switch 700 ms after the menu appears.
it.each([
  [0, false], [20, false], [100, false], [400, false], [699, false], [701, true], [1000, true],
])('SWEEP read %i ms: change lost = %s', async (ms, lost) => {
  const first = await coldStart();
  await pass(1000);
  readMs = ms;
  const screen = await recreateActivity(first);
  expect(await changeSound(screen)).toBe(true);
  await pass(5000);
  const { soundEnabled } = (await stored()).settings;
  say(`read ${ms} ms, switch tapped at ${TAP_SWITCH_AT} ms: change ${soundEnabled ? 'LOST' : 'kept'}`);
  expect(soundEnabled).toBe(lost);
});
