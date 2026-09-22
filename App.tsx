import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AppNavigation } from './src/app/navigation';
import { ProgressProvider } from './src/state/ProgressProvider';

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
