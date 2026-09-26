/**
 * Features that can be switched off without removing their code.
 *
 * Daily reminders need expo-notifications, which Expo Go no longer ships on
 * Android: importing it there raises an error at launch. Turn them back on for
 * a development or store build.
 */
export const FEATURES = {
  dailyReminders: false,
};
