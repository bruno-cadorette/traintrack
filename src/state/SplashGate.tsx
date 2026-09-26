import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';

import { useProgress } from './ProgressProvider';

/** Keeps the native splash screen up until it is told the app is ready. */
export function holdSplashScreen() {
  SplashScreen.setOptions({ duration: 300, fade: true });
  void SplashScreen.preventAutoHideAsync().catch(() => undefined);
}

/**
 * Lifts the splash screen once the saved progress is read, so the menu never
 * shows its loading state or flashes before the tutorial opens.
 */
export function SplashGate() {
  const { isLoading } = useProgress();

  useEffect(() => {
    if (!isLoading) {
      SplashScreen.hide();
    }
  }, [isLoading]);

  return null;
}
