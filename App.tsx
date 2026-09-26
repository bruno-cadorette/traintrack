import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AppNavigation } from './src/app/navigation';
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
        <SplashGate />
        <DailyReminderSync />
        <StatusBar style="dark" />
        <AppNavigation />
      </ProgressProvider>
    </SafeAreaProvider>
  );
}
