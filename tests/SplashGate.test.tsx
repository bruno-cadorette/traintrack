import { render } from '@testing-library/react-native';
import * as SplashScreen from 'expo-splash-screen';

import { holdSplashScreen, SplashGate } from '../src/state/SplashGate';
import { useProgress } from '../src/state/ProgressProvider';

jest.mock('expo-splash-screen', () => ({
  hide: jest.fn(),
  preventAutoHideAsync: jest.fn(async () => true),
  setOptions: jest.fn(),
}));
jest.mock('../src/state/ProgressProvider', () => ({ useProgress: jest.fn() }));

const mockedUseProgress = jest.mocked(useProgress);

function mockLoading(isLoading: boolean) {
  mockedUseProgress.mockReturnValue({ isLoading } as ReturnType<typeof useProgress>);
}

it('holds the splash screen with a short fade', () => {
  holdSplashScreen();

  expect(SplashScreen.preventAutoHideAsync).toHaveBeenCalled();
  expect(SplashScreen.setOptions).toHaveBeenCalledWith({ duration: 300, fade: true });
});

it('lifts the splash screen once the saved progress is read', () => {
  mockLoading(true);
  const screen = render(<SplashGate />);
  expect(SplashScreen.hide).not.toHaveBeenCalled();

  mockLoading(false);
  screen.rerender(<SplashGate />);
  expect(SplashScreen.hide).toHaveBeenCalledTimes(1);
});
