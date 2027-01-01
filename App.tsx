import { PropsWithChildren } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { useFontsReady } from './src/app/fonts';
import { AppNavigation } from './src/app/navigation';
import { ThemedStatusBar, ThemeProvider } from './src/app/ThemeProvider';
import { AchievementToaster } from './src/components/AchievementToaster';
import { AlertHost } from './src/components/AppAlert';
import { preloadSounds } from './src/game/sounds';
import { LeaderboardSync } from './src/leaderboard/LeaderboardSync';
import { DailyReminderSync } from './src/state/DailyReminderSync';
import { ProgressProvider } from './src/state/ProgressProvider';
import { holdSplashScreen, SplashGate } from './src/state/SplashGate';

holdSplashScreen();
preloadSounds();

/** Draws nothing until the typeface is there; the splash screen stays up meanwhile. */
function FontGate({ children }: PropsWithChildren) {
  return useFontsReady() ? children : null;
}

export default function App() {
  return (
    <SafeAreaProvider>
      <ProgressProvider>
        <ThemeProvider>
          <DailyReminderSync />
          <LeaderboardSync />
          <FontGate>
            <SplashGate />
            <ThemedStatusBar />
            <AppNavigation />
            <AchievementToaster />
            <AlertHost />
          </FontGate>
        </ThemeProvider>
      </ProgressProvider>
    </SafeAreaProvider>
  );
}
