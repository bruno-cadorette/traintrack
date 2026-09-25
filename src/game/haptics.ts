import * as Haptics from 'expo-haptics';

export function playLightHaptic(enabled = true) {
  if (!enabled) {
    return;
  }

  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
    () => undefined,
  );
}
