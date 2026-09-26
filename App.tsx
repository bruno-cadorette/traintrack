import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AppNavigation } from './src/app/navigation';
import { preloadSounds } from './src/game/sounds';
import { DailyReminderSync } from './src/state/DailyReminderSync';
import { ProgressProvider } from './src/state/ProgressProvider';

preloadSounds();

export default function App() {
  return (
    <SafeAreaProvider>
      <ProgressProvider>
        <DailyReminderSync />
        <StatusBar style="dark" />
        <AppNavigation />
      </ProgressProvider>
    </SafeAreaProvider>
  );
}
