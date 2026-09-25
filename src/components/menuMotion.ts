import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, EasingFunction } from 'react-native';

export function useReduceMotion(): boolean {
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted && enabled) {
          setReduceMotion(true);
        }
      })
      .catch(() => undefined);
    const subscription = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      setReduceMotion,
    );
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  return reduceMotion;
}

/** A value looping from 0 to 1 forever; frozen at 0 when `enabled` is false. */
export function useLoopProgress(
  durationMs: number,
  enabled: boolean,
  easing: EasingFunction = Easing.linear,
): Animated.Value {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    progress.setValue(0);
    if (!enabled) {
      return undefined;
    }
    const animation = Animated.loop(
      Animated.timing(progress, {
        duration: durationMs,
        easing,
        toValue: 1,
        useNativeDriver: true,
      }),
    );
    animation.start();
    return () => animation.stop();
  }, [durationMs, easing, enabled, progress]);

  return progress;
}

/** Shifts a 0→1 looping progress by `offset` so several elements can share one clock. */
export function shiftPhase(
  progress: Animated.Value | Animated.AnimatedInterpolation<number>,
  offset: number,
): Animated.AnimatedInterpolation<number> {
  const wrapped = offset % 1;
  if (wrapped === 0) {
    return progress.interpolate({ inputRange: [0, 1], outputRange: [0, 1] });
  }
  const turn = 1 - wrapped;
  return progress.interpolate({
    inputRange: [0, turn, turn + 0.0001, 1],
    outputRange: [wrapped, 1, 0, wrapped],
  });
}
