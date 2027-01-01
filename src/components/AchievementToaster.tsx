import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { fonts } from '../app/fonts';
import { t } from '../app/locale';
import { navigationRef } from '../app/navigation';
import { theme } from '../app/theme';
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
    borderColor: c.border,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    boxShadow: '0px 2px 6px rgba(20, 30, 40, 0.1), 0px 10px 28px rgba(20, 30, 40, 0.18)',
    flexDirection: 'row',
    gap: 12,
    maxWidth: 420,
    paddingHorizontal: 12,
    paddingVertical: 10,
    width: '92%',
  },
  copy: {
    flex: 1,
    gap: 1,
  },
  eyebrow: {
    color: c.textMuted,
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  title: {
    color: c.text,
    fontFamily: fonts.semibold,
    fontSize: 17,
  },
  reward: {
    alignItems: 'center',
    backgroundColor: c.surfaceGold,
    borderRadius: theme.radius.sm,
    flexDirection: 'row',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  rewardText: {
    color: c.text,
    fontFamily: fonts.semibold,
    fontSize: 15,
    fontVariant: ['tabular-nums'],
  },
}));
