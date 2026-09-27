import { isRunningInExpoGo } from 'expo';

/**
 * Features that can be switched off without removing their code.
 *
 * Daily reminders need expo-notifications, which Expo Go no longer ships on
 * Android: importing it there raises an error at launch. They stay off in Expo
 * Go and turn on by themselves in a development or store build.
 */
export const FEATURES = {
  dailyReminders: !isRunningInExpoGo(),
};
