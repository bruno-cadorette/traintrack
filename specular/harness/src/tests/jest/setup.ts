/**
 * Replaces native modules only: everything written in JavaScript is the real
 * code (the app, React Navigation, AsyncStorage's own JS, expo-notifications'
 * own JS, AppState, BackHandler, Alert). Sound, 3D and screenshots are silenced
 * the way the project's own jest.setup.js does it.
 */
import { nativeStorage } from '../device/storage';
import { nativeNotifications } from '../device/notifications';
import { nativeAppState, nativeDialogs } from '../device/phone';
import { realNode as node } from '../node';

jest.mock('expo-audio', () => ({
  createAudioPlayer: jest.fn(() => ({
    addListener: jest.fn(),
    pause: jest.fn(),
    play: jest.fn(),
    seekTo: jest.fn(async () => undefined),
  })),
  setAudioModeAsync: jest.fn(async () => undefined),
}));
jest.mock('expo-gl', () => ({ GLView: () => null }));
jest.mock('react-native-view-shot', () => ({ captureRef: jest.fn(async () => '') }));
// React Native's preset replaces AppState with a stub that never calls back.
jest.mock('react-native/Libraries/AppState/AppState', () =>
  jest.requireActual('react-native/Libraries/AppState/AppState'),
);

// eslint-disable-next-line @typescript-eslint/no-require-imports
const nativeModules = require('react-native/Libraries/BatchedBridge/NativeModules').default;
const define = (name: string, value: unknown) =>
  Object.defineProperty(nativeModules, name, { configurable: true, enumerable: true, value });
define('RNCAsyncStorage', nativeStorage);
define('AppState', nativeAppState);
define('DialogManagerAndroid', nativeDialogs);

// jest-expo pretends to be Expo Go, where reminders are off (features.ts); the
// released app is a build of its own, without the ExpoGo module.
const unimodules = nativeModules.NativeUnimoduleProxy;
delete unimodules.exportedMethods.ExpoGo;
delete unimodules.modulesConstants.ExpoGo;
// eslint-disable-next-line @typescript-eslint/no-require-imports
delete require('expo-modules-core').NativeModulesProxy.ExpoGo;

const expoModules = (globalThis as unknown as { expo: { modules: Record<string, unknown> } }).expo.modules;
expoModules.ExpoNotificationScheduler = nativeNotifications.scheduler;
expoModules.ExpoNotificationPermissionsModule = nativeNotifications.permissions;
expoModules.ExpoNotificationChannelManager = nativeNotifications.channels;
// Required when expo-notifications loads; the app uses neither topics nor channel groups.
expoModules.ExpoTopicSubscriptionModule = {};
expoModules.ExpoNotificationChannelGroupManager = {};

/** The only host the app may reach. The production leaderboard must never see a request. */
const STUB_ORIGIN = 'http://127.0.0.1:18090';
globalThis.fetch = ((input: unknown, init?: RequestInit) => {
  const url = String(input);
  if (new URL(url).origin !== STUB_ORIGIN) {
    throw new Error(`specular: request to ${url} blocked, only ${STUB_ORIGIN} is allowed`);
  }
  return node.fetch(url, init);
}) as typeof fetch;
