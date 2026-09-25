import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React from 'react';
import {
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { RootStackParamList } from '../app/navigation';
import { AppLanguage, t, translateStorageError } from '../app/locale';
import { theme } from '../app/theme';
import { formatDailyTime, getDailyProgressSummary } from '../game/dailyProgress';
import { useProgress } from '../state/ProgressProvider';

type Props = NativeStackScreenProps<RootStackParamList, 'DailySummary'>;

const WEEKDAY_LABELS: Record<
  AppLanguage,
  { short: readonly string[]; long: readonly string[] }
> = {
  fr: {
    short: ['Di', 'Lu', 'Ma', 'Me', 'Je', 'Ve', 'Sa'],
    long: ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'],
  },
  en: {
    short: ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'],
    long: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  },
};

function SummaryButton({
  children,
  onPress,
  secondary = false,
}: {
  children: string;
  onPress: () => void;
  secondary?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        secondary ? styles.secondaryButton : undefined,
        pressed ? styles.buttonPressed : undefined,
      ]}
    >
      <Text style={[styles.buttonText, secondary ? styles.secondaryButtonText : undefined]}>
        {children}
      </Text>
    </Pressable>
  );
}

export function DailySummaryScreen({ navigation, route }: Props) {
  const { date, durationMs, puzzleId } = route.params;
  const progress = useProgress();
  const language = progress.progress.settings.language;
  const completedDaily = {
    ...progress.progress.completedDaily,
    [date]: puzzleId,
  };
  const currentDateBest = progress.progress.dailyBestTimes[date];
  const resultTimeMs = durationMs ?? currentDateBest;
  const dailyBestTimes =
    durationMs === undefined
      ? progress.progress.dailyBestTimes
      : {
          ...progress.progress.dailyBestTimes,
          [date]: Math.min(currentDateBest ?? durationMs, durationMs),
        };
  const summary = getDailyProgressSummary(
    completedDaily,
    dailyBestTimes,
    date,
  );
  const bestTimeMs = summary.bestTimeMs;

  const shareResult = () => {
    if (resultTimeMs === undefined) {
      return;
    }
    return Share.share({
      title: t(language, 'shareDailyTitle'),
      message: t(language, 'shareDailyMessage', {
        dateSuffix: ` (${date})`,
        duration: formatDailyTime(resultTimeMs),
      }),
    });
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable
          accessibilityLabel={t(language, 'backToMenu')}
          accessibilityRole="button"
          onPress={() => navigation.navigate('Home')}
          style={styles.backButton}
        >
          <Text style={styles.backText}>{t(language, 'back')}</Text>
        </Pressable>

        <View style={styles.resultHeader}>
          <View style={styles.resultBadge}>
            <Text style={styles.resultBadgeCheck}>✓</Text>
          </View>
          <Text style={styles.eyebrow}>{t(language, 'resultEyebrow')}</Text>
          <Text style={styles.title}>{t(language, 'resultTitle')}</Text>
          <Text style={styles.date}>{date}</Text>
          <Text style={styles.subtitle}>{t(language, 'dailyResult')}</Text>
          <View style={styles.timePanel}>
            <Text style={styles.metricLabel}>{t(language, 'time')}</Text>
            <Text
              style={[
                styles.timeValue,
                resultTimeMs === undefined ? styles.noTimeValue : undefined,
              ]}
            >
              {resultTimeMs === undefined
                ? t(language, 'noRecordYet')
                : formatDailyTime(resultTimeMs)}
            </Text>
          </View>
        </View>

        <View style={styles.summaryCard}>
          <Text style={styles.cardLabel}>{t(language, 'lastSevenDays')}</Text>
          <View style={styles.weekRow}>
            {summary.days.map((day) => {
              const completed = day.status === 'completed';
              const marker = completed ? '✓' : day.isToday ? '·' : '—';
              const statusLabel = completed
                ? t(language, 'completed')
                : day.status === 'missed'
                  ? t(language, 'dailyMissed')
                  : t(language, 'toPlay');

              return (
                <View
                  accessible
                  accessibilityLabel={t(language, 'dailyDayAccessibility', {
                    weekday: WEEKDAY_LABELS[language].long[day.weekdayIndex],
                    date: day.date,
                    status: statusLabel,
                  })}
                  key={day.date}
                  style={styles.weekDay}
                >
                  <Text style={styles.weekdayName}>
                    {WEEKDAY_LABELS[language].short[day.weekdayIndex]}
                  </Text>
                  <Text style={styles.dateNumber}>{day.date.slice(-2)}</Text>
                  <View
                    style={[
                      styles.statusMark,
                      completed
                        ? styles.statusCompleted
                        : day.isToday
                          ? styles.statusToday
                          : styles.statusMissed,
                      day.isToday ? styles.statusCurrent : undefined,
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusMarkText,
                        completed
                          ? styles.statusCompletedText
                          : day.isToday
                            ? styles.statusTodayText
                            : styles.statusMissedText,
                      ]}
                    >
                      {marker}
                    </Text>
                  </View>
                </View>
              );
            })}
          </View>

          <View style={styles.metricsRow}>
            <View style={styles.metric}>
              <Text style={styles.metricLabel}>{t(language, 'streak')}</Text>
              <View style={styles.streakValueRow}>
                <Text style={styles.metricValue}>{summary.currentStreak}</Text>
                <Text style={styles.metricUnit}>
                  {t(language, summary.currentStreak === 1 ? 'day' : 'days')}
                </Text>
              </View>
            </View>
            <View style={styles.metric}>
              <Text style={styles.metricLabel}>{t(language, 'bestTime')}</Text>
              <Text
                style={[
                  styles.metricValue,
                  bestTimeMs === null ? styles.noTimeValue : undefined,
                ]}
              >
                {bestTimeMs === null
                  ? t(language, 'noRecordYet')
                  : formatDailyTime(bestTimeMs)}
              </Text>
            </View>
          </View>
        </View>

        {progress.storageError ? (
          <Text style={styles.storageWarning}>
            {translateStorageError(progress.storageError, language)}
          </Text>
        ) : null}

        <View style={styles.actions}>
          {resultTimeMs !== undefined ? (
            <SummaryButton onPress={() => void shareResult()}>
              {t(language, 'shareMyTime')}
            </SummaryButton>
          ) : null}
          <SummaryButton
            onPress={() =>
              navigation.replace('Game', { mode: 'daily', puzzleId, date })
            }
            secondary
          >
            {t(language, 'replay')}
          </SummaryButton>
          <SummaryButton onPress={() => navigation.navigate('Home')} secondary>
            {t(language, 'backToMenu')}
          </SummaryButton>
        </View>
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
  backButton: {
    alignSelf: 'flex-start',
    justifyContent: 'center',
    minHeight: 48,
  },
  backText: {
    color: theme.colors.primary,
    fontSize: theme.text.body,
    fontWeight: '800',
  },
  resultHeader: {
    alignItems: 'center',
    backgroundColor: theme.colors.panel,
    borderColor: theme.colors.line,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    gap: theme.spacing.sm,
    padding: theme.spacing.lg,
  },
  resultBadge: {
    alignItems: 'center',
    backgroundColor: theme.colors.success,
    borderRadius: 28,
    height: 56,
    justifyContent: 'center',
    width: 56,
  },
  resultBadgeCheck: {
    color: theme.colors.panel,
    fontSize: 30,
    fontWeight: '900',
  },
  eyebrow: {
    color: theme.colors.accent,
    fontSize: theme.text.small,
    fontWeight: '900',
    letterSpacing: 1.5,
    marginTop: theme.spacing.xs,
  },
  title: {
    color: theme.colors.ink,
    fontSize: theme.text.heading,
    fontWeight: '900',
    textAlign: 'center',
  },
  date: {
    color: theme.colors.muted,
    fontSize: theme.text.body,
    fontWeight: '700',
  },
  subtitle: {
    color: theme.colors.muted,
    fontSize: theme.text.small,
    lineHeight: 20,
    textAlign: 'center',
  },
  timePanel: {
    alignItems: 'center',
    backgroundColor: theme.colors.paper,
    borderRadius: theme.radius.sm,
    gap: 2,
    marginTop: theme.spacing.sm,
    minWidth: 136,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.sm,
  },
  timeValue: {
    color: theme.colors.ink,
    fontSize: 26,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  noTimeValue: {
    color: theme.colors.muted,
    fontSize: theme.text.small,
  },
  summaryCard: {
    backgroundColor: theme.colors.panel,
    borderColor: theme.colors.line,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    gap: theme.spacing.md,
    padding: theme.spacing.md,
  },
  cardLabel: {
    color: theme.colors.muted,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1,
  },
  weekRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  weekDay: {
    alignItems: 'center',
    flex: 1,
    gap: 4,
  },
  weekdayName: {
    color: theme.colors.muted,
    fontSize: 10,
    fontWeight: '800',
  },
  dateNumber: {
    color: theme.colors.ink,
    fontSize: 12,
    fontWeight: '700',
  },
  statusMark: {
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    height: 24,
    justifyContent: 'center',
    width: 24,
  },
  statusCompleted: {
    backgroundColor: theme.colors.success,
    borderColor: theme.colors.success,
  },
  statusMissed: {
    backgroundColor: theme.colors.paper,
    borderColor: theme.colors.line,
  },
  statusToday: {
    backgroundColor: theme.colors.panel,
    borderColor: theme.colors.accent,
  },
  statusCurrent: {
    borderColor: theme.colors.accent,
    borderWidth: 2,
  },
  statusMarkText: {
    fontSize: 13,
    fontWeight: '900',
    lineHeight: 17,
  },
  statusCompletedText: {
    color: theme.colors.panel,
  },
  statusMissedText: {
    color: theme.colors.muted,
  },
  statusTodayText: {
    color: theme.colors.accent,
  },
  metricsRow: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
  },
  metric: {
    backgroundColor: theme.colors.paper,
    borderRadius: theme.radius.sm,
    flex: 1,
    gap: 4,
    minHeight: 68,
    padding: theme.spacing.sm,
  },
  metricLabel: {
    color: theme.colors.muted,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  streakValueRow: {
    alignItems: 'baseline',
    flexDirection: 'row',
    gap: 5,
  },
  metricValue: {
    color: theme.colors.ink,
    fontSize: 20,
    fontWeight: '900',
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  metricUnit: {
    color: theme.colors.muted,
    fontSize: theme.text.small,
    fontWeight: '700',
  },
  storageWarning: {
    color: theme.colors.danger,
    fontSize: theme.text.small,
    lineHeight: 18,
  },
  actions: {
    gap: theme.spacing.sm,
  },
  button: {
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
  buttonPressed: {
    opacity: 0.8,
  },
  buttonText: {
    color: theme.colors.panel,
    fontSize: theme.text.body,
    fontWeight: '800',
  },
  secondaryButtonText: {
    color: theme.colors.primaryDark,
  },
});
