jest.mock(
  '@react-native-async-storage/async-storage',
  () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

jest.mock('expo-audio', () => ({
  createAudioPlayer: jest.fn(() => ({
    addListener: jest.fn(),
    pause: jest.fn(),
    play: jest.fn(),
    seekTo: jest.fn(async () => undefined),
  })),
  setAudioModeAsync: jest.fn(async () => undefined),
}));
