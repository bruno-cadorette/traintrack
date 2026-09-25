import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import {
  AppState,
  AppStateStatus,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { RootStackParamList } from '../app/navigation';
import { t, translateStorageError } from '../app/locale';
import { theme } from '../app/theme';
import { CAMPAIGN_PUZZLE_IDS } from '../content/campaign';
import { getDailySelectionForDate } from '../content/daily';
import { useProgress } from '../state/ProgressProvider';

type Props = NativeStackScreenProps<RootStackParamList, 'Home'>;

function useCurrentDailySelection() {
  const [selection, setSelection] = useState(() => getDailySelectionForDate(new Date()));

  useEffect(() => {
    let midnightTimer: ReturnType<typeof setTimeout> | undefined;

    const refresh = () => {
      setSelection(getDailySelectionForDate(new Date()));
    };
    const scheduleMidnightRefresh = () => {
      if (midnightTimer) {
        clearTimeout(midnightTimer);
      }
      const now = new Date();
      const nextMidnight = new Date(now);
      nextMidnight.setHours(24, 0, 0, 50);
      midnightTimer = setTimeout(() => {
        refresh();
        scheduleMidnightRefresh();
      }, Math.max(1000, nextMidnight.getTime() - now.getTime()));
    };
    const onAppStateChange = (status: AppStateStatus) => {
      if (status === 'active') {
        refresh();
        scheduleMidnightRefresh();
      }
    };

    const subscription = AppState.addEventListener('change', onAppStateChange);
    refresh();
    scheduleMidnightRefresh();
    return () => {
      subscription.remove();
      if (midnightTimer) {
        clearTimeout(midnightTimer);
      }
    };
  }, []);

  return selection;
}

function PrimaryButton({
  children,
  onPress,
  disabled = false,
  secondary = false,
}: {
  children: string;
  onPress: () => void;
  disabled?: boolean;
  secondary?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.primaryButton,
        secondary ? styles.secondaryButton : undefined,
        pressed ? styles.buttonPressed : undefined,
        disabled ? styles.buttonDisabled : undefined,
      ]}
    >
      <Text style={[styles.primaryButtonText, secondary ? styles.secondaryButtonText : undefined]}>
        {children}
      </Text>
    </Pressable>
  );
}

export function HomeScreen({ navigation }: Props) {
  const progress = useProgress();
  const language = progress.progress.settings.language;
  const daily = useCurrentDailySelection();
  const currentDailyBestTime = progress.progress.dailyBestTimes[daily.date];
  const dailyDone =
    progress.isDailyCompleted(daily.date) && currentDailyBestTime !== undefined;
  const dailyDraft = progress.getDailyDraft(daily.date, daily.puzzleId);
  const completedCampaignCount = CAMPAIGN_PUZZLE_IDS.filter((id) =>
    progress.isCampaignCompleted(id),
  ).length;

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.hero}>
          <Text style={styles.eyebrow}>TRAIN TRACK</Text>
          <Text style={styles.title}>{t(language, 'homeTitle')}</Text>
          <Text style={styles.subtitle}>{t(language, 'homeSubtitle')}</Text>
        </View>

        <View style={styles.actionStack}>
          <PrimaryButton
            disabled={progress.isLoading}
            onPress={() => navigation.navigate('Campaign')}
          >
            {t(language, 'playCampaign')}
          </PrimaryButton>
          <PrimaryButton
            disabled={progress.isLoading}
            onPress={() => {
              if (dailyDone) {
                navigation.navigate('DailySummary', {
                  date: daily.date,
                  puzzleId: daily.puzzleId,
                  durationMs: currentDailyBestTime,
                });
                return;
              }

              navigation.navigate('Game', {
                mode: 'daily',
                puzzleId: daily.puzzleId,
                date: daily.date,
              });
            }}
            secondary
          >
            {t(language, 'dailyPuzzle')}
          </PrimaryButton>
        </View>

        <View style={styles.cards}>
          <View style={styles.infoCard}>
            <Text style={styles.cardLabel}>{t(language, 'campaign')}</Text>
            <Text style={styles.cardValue}>
              {completedCampaignCount} / {CAMPAIGN_PUZZLE_IDS.length}
            </Text>
            <Text style={styles.cardText}>{t(language, 'levelsCompleted')}</Text>
          </View>
          <View style={styles.infoCard}>
            <Text style={styles.cardLabel}>{t(language, 'today')}</Text>
            <Text style={styles.cardValue}>{daily.date}</Text>
            <Text style={styles.cardText}>
              {dailyDone
                ? t(language, 'completed')
                : dailyDraft
                  ? t(language, 'inProgress')
                  : t(language, 'toPlay')}
            </Text>
          </View>
        </View>

        {progress.storageError ? (
          <Text style={styles.storageWarning}>
            {translateStorageError(progress.storageError, language)}
          </Text>
        ) : null}
        <Text style={styles.offlineNote}>{t(language, 'offlineNote')}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    backgroundColor: theme.colors.paper,
    flex: 1,
  },
  content: {
    gap: theme.spacing.lg,
    padding: theme.spacing.lg,
    paddingBottom: theme.spacing.xl,
  },
  hero: {
    gap: theme.spacing.sm,
    paddingTop: theme.spacing.lg,
  },
  eyebrow: {
    color: theme.colors.accent,
    fontSize: theme.text.small,
    fontWeight: '900',
    letterSpacing: 2,
  },
  title: {
    color: theme.colors.ink,
    fontSize: theme.text.title,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  subtitle: {
    color: theme.colors.muted,
    fontSize: theme.text.body,
    lineHeight: 24,
    maxWidth: 330,
  },
  actionStack: {
    gap: theme.spacing.sm,
  },
  primaryButton: {
    alignItems: 'center',
    backgroundColor: theme.colors.primary,
    borderRadius: theme.radius.md,
    justifyContent: 'center',
    minHeight: 56,
    paddingHorizontal: theme.spacing.md,
  },
  secondaryButton: {
    backgroundColor: theme.colors.panel,
    borderColor: theme.colors.primary,
    borderWidth: 1,
  },
  primaryButtonText: {
    color: theme.colors.panel,
    fontSize: theme.text.body,
    fontWeight: '800',
  },
  secondaryButtonText: {
    color: theme.colors.primaryDark,
  },
  buttonPressed: {
    opacity: 0.8,
  },
  buttonDisabled: {
    opacity: 0.45,
  },
  cards: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
  },
  infoCard: {
    backgroundColor: theme.colors.panel,
    borderColor: theme.colors.line,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    flex: 1,
    gap: 3,
    minHeight: 118,
    padding: theme.spacing.md,
  },
  cardLabel: {
    color: theme.colors.muted,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1,
  },
  cardValue: {
    color: theme.colors.ink,
    fontSize: 21,
    fontWeight: '900',
    marginTop: theme.spacing.sm,
  },
  cardText: {
    color: theme.colors.muted,
    fontSize: theme.text.small,
  },
  storageWarning: {
    color: theme.colors.danger,
    fontSize: theme.text.small,
    lineHeight: 18,
  },
  offlineNote: {
    color: theme.colors.muted,
    fontSize: theme.text.small,
    textAlign: 'center',
  },
});
