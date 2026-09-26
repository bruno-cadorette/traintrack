import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '../app/locale';
import { navigationRef } from '../app/navigation';
import { makeStyles } from '../app/ThemeProvider';
import { getAchievement, getUnlockedAchievementIds } from '../game/achievements';
import { playSound } from '../game/sounds';
import { useProgress } from '../state/ProgressProvider';
import { Badge } from './Badge';
import { TicketIcon } from './Stars';

const SHOW_MS = 3200;
const SLIDE_MS = 260;

/**
 * Announces each newly unlocked achievement with a banner that slides down
 * from the top of the screen, one at a time. Tapping it opens the list.
 */
export function AchievementToaster() {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const { isLoading, markAchievementsSeen, progress } = useProgress();
  const { language, soundEnabled } = progress.settings;
  const [queue, setQueue] = useState<string[]>([]);
  const slide = useRef(new Animated.Value(0)).current;
  const unlocked = useMemo(() => getUnlockedAchievementIds(progress), [progress]);
  const seen = progress.seenAchievements;

  useEffect(() => {
    if (isLoading) {
      return;
    }
    if (seen === null) {
      // First run on an older save: what it had already earned is not news.
      void markAchievementsSeen(unlocked);
      return;
    }
    const fresh = unlocked.filter((id) => !seen.includes(id));
    if (fresh.length === 0) {
      return;
    }
    setQueue((current) => [...current, ...fresh.filter((id) => !current.includes(id))]);
    void markAchievementsSeen(fresh);
  }, [isLoading, markAchievementsSeen, seen, unlocked]);

  const currentId = queue[0];
  useEffect(() => {
    if (!currentId) {
      return;
    }
    playSound('hint', soundEnabled);
    slide.setValue(0);
    const animation = Animated.sequence([
      Animated.timing(slide, { duration: SLIDE_MS, toValue: 1, useNativeDriver: true }),
      Animated.delay(SHOW_MS),
      Animated.timing(slide, { duration: SLIDE_MS, toValue: 0, useNativeDriver: true }),
    ]);
    animation.start(({ finished }) => {
      if (finished) {
        setQueue((current) => current.slice(1));
      }
    });
    return () => animation.stop();
    // Each banner plays once; the sound setting is read when it appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentId, slide]);

  const achievement = currentId ? getAchievement(currentId) : undefined;
  if (!achievement) {
    return null;
  }

  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { paddingTop: insets.top + 8 }]}>
      <Animated.View
        style={{
          opacity: slide,
          transform: [
            { translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [-120, 0] }) },
          ],
        }}
      >
        <Pressable
          accessibilityLabel={`${t(language, 'achievementUnlocked')} : ${t(language, achievement.titleKey)}`}
          accessibilityRole="button"
          onPress={() => {
            setQueue((current) => current.slice(1));
            if (navigationRef.isReady()) {
              navigationRef.navigate('Achievements');
            }
          }}
          style={styles.toast}
        >
          <Badge icon={achievement.icon} size={46} tier={achievement.tier} unlocked />
          <View style={styles.copy}>
            <Text style={styles.eyebrow}>{t(language, 'achievementUnlocked')}</Text>
            <Text numberOfLines={1} style={styles.title}>
              {t(language, achievement.titleKey)}
            </Text>
          </View>
          <View style={styles.reward}>
            <TicketIcon size={18} />
            <Text style={styles.rewardText}>{`+${achievement.reward}`}</Text>
          </View>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  toast: {
    alignItems: 'center',
    alignSelf: 'center',
    backgroundColor: c.surface,
    borderColor: c.outline,
    borderRadius: 18,
    borderWidth: 3,
    elevation: 6,
    flexDirection: 'row',
    gap: 10,
    maxWidth: 420,
    paddingHorizontal: 12,
    paddingVertical: 8,
    shadowColor: '#000000',
    shadowOffset: { height: 4, width: 0 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    width: '92%',
  },
  copy: {
    flex: 1,
    gap: 1,
  },
  eyebrow: {
    color: '#8B5CF6',
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1,
  },
  title: {
    color: c.text,
    fontSize: 17,
    fontWeight: '900',
  },
  reward: {
    alignItems: 'center',
    backgroundColor: '#FFF3C4',
    borderColor: c.outline,
    borderRadius: 10,
    borderWidth: 2,
    flexDirection: 'row',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  rewardText: {
    color: '#1D2B3A',
    fontSize: 14,
    fontVariant: ['tabular-nums'],
    fontWeight: '900',
  },
}));
