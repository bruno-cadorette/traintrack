import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AppNavigation } from './src/app/navigation';
import { preloadSounds } from './src/game/sounds';
import { ProgressProvider } from './src/state/ProgressProvider';

preloadSounds();

export default function App() {
  return (
    <SafeAreaProvider>
      <ProgressProvider>
        <StatusBar style="dark" />
        <AppNavigation />
      </ProgressProvider>
    </SafeAreaProvider>
  );
}
