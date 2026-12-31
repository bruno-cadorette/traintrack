import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import type { RootStackParamList } from './navigation';

/**
 * Calls `onChange` with false when the player leaves the screen, for another
 * one opened over it or for another app, and with true once they are back.
 */
export function useScreenActivity(
  navigation: Pick<NativeStackNavigationProp<RootStackParamList>, 'addListener' | 'isFocused'>,
  onChange: (active: boolean) => void,
) {
  useEffect(() => {
    let focused = navigation.isFocused();
    let foreground = true;
    const report = () => onChange(focused && foreground);
    const stopFocus = navigation.addListener('focus', () => {
      focused = true;
      report();
    });
    const stopBlur = navigation.addListener('blur', () => {
      focused = false;
      report();
    });
    const subscription = AppState.addEventListener('change', (status) => {
      foreground = status === 'active';
      report();
    });
    return () => {
      stopFocus();
      stopBlur();
      subscription.remove();
    };
  }, [navigation, onChange]);
}
