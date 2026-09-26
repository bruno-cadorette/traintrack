import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AppNavigation } from './src/app/navigation';
import { ThemedStatusBar, ThemeProvider } from './src/app/ThemeProvider';
import { AchievementToaster } from './src/components/AchievementToaster';
import { preloadSounds } from './src/game/sounds';
import { DailyReminderSync } from './src/state/DailyReminderSync';
import { ProgressProvider } from './src/state/ProgressProvider';
import { holdSplashScreen, SplashGate } from './src/state/SplashGate';

holdSplashScreen();
preloadSounds();

export default function App() {
  return (
    <SafeAreaProvider>
      <ProgressProvider>
        <ThemeProvider>
          <SplashGate />
          <DailyReminderSync />
          <ThemedStatusBar />
          <AppNavigation />
          <AchievementToaster />
        </ThemeProvider>
      </ProgressProvider>
    </SafeAreaProvider>
  );
}
