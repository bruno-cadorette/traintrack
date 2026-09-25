import { NativeStackScreenProps } from '@react-navigation/native-stack';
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
import { TrainIllustration } from '../components/TrainIllustration';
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
  const dailyBestTimes = {
    ...progress.progress.dailyBestTimes,
    [date]: Math.min(currentDateBest ?? durationMs, durationMs),
  };
  const summary = getDailyProgressSummary(
    completedDaily,
    dailyBestTimes,
    date,
  );
  const bestTimeMs = summary.bestTimeMs ?? durationMs;

  const shareResult = () => {
    return Share.share({
      title: t(language, 'shareDailyTitle'),
      message: t(language, 'shareDailyMessage', {
        dateSuffix: ` (${date})`,
        duration: formatDailyTime(durationMs),
      }),
    });
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          accessibilityLabel={t(language, 'backToMenu')}
          accessibilityRole="button"
          onPress={() => navigation.navigate('Home')}
          style={styles.backButton}
        >
          <Text style={styles.backArrow}>‹</Text>
          <Text style={styles.backText}>{t(language, 'back')}</Text>
        </Pressable>

        <View style={styles.resultHeader}>
          <View style={styles.resultHeading}>
            <View style={styles.resultBadge}>
              <Text style={styles.resultBadgeCheck}>✓</Text>
            </View>
            <View style={styles.resultHeadingCopy}>
              <Text style={styles.eyebrow}>{t(language, 'resultEyebrow')}</Text>
              <Text style={styles.title}>{t(language, 'resultTitle')}</Text>
            </View>
          </View>
          <View style={styles.dateRow}>
            <View style={styles.dateStation} />
            <Text style={styles.date}>{date}</Text>
          </View>
          <Text style={styles.subtitle}>{t(language, 'dailyResult')}</Text>
          <View style={styles.arrivalScene}>
            <View style={styles.arrivalMarker} />
            <TrainIllustration arcade height={110} width={196} />
          </View>
          <View style={styles.timeTicket}>
            <View style={styles.ticketPunchLeft} />
            <View style={styles.ticketPunchRight} />
            <View style={styles.ticketTopRow}>
              <Text style={styles.ticketLabel}>{t(language, 'resultTicketLabel')}</Text>
              <Text style={styles.ticketDate}>{date.slice(5).replace('-', '/')}</Text>
            </View>
            <View style={styles.ticketDivider} />
            <View style={styles.ticketBody}>
              <View>
                <Text style={styles.metricLabel}>{t(language, 'time')}</Text>
                <Text style={styles.timeValue}>{formatDailyTime(durationMs)}</Text>
              </View>
              <View style={styles.ticketStamp}>
                <Text style={styles.ticketStampText}>OK</Text>
              </View>
            </View>
          </View>
        </View>

        <View style={styles.summaryCard}>
          <View style={styles.weekHeader}>
            <View style={styles.weekHeaderLamp} />
            <Text style={styles.cardLabel}>{t(language, 'lastSevenDays')}</Text>
          </View>
          <View style={styles.weekRow}>
            <View pointerEvents="none" style={styles.weekTrack}>
              <View style={styles.weekRail} />
              <View style={styles.weekSleepers}>
                {Array.from({ length: 8 }, (_, index) => (
                  <View key={index} style={styles.weekSleeper} />
                ))}
              </View>
            </View>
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
              <Text style={styles.metricValue}>
                {formatDailyTime(bestTimeMs)}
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
          <SummaryButton onPress={() => void shareResult()}>
            {t(language, 'shareMyTime')}
          </SummaryButton>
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
    alignSelf: 'center',
    gap: theme.spacing.md,
    maxWidth: 560,
    padding: theme.spacing.md,
    paddingBottom: theme.spacing.xl,
    width: '100%',
  },
  backButton: {
    alignSelf: 'flex-start',
    alignItems: 'center',
    flexDirection: 'row',
    gap: 5,
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: theme.spacing.xs,
  },
  backArrow: {
    color: theme.colors.primary,
    fontSize: 32,
    fontWeight: '500',
    lineHeight: 34,
    marginTop: -3,
  },
  backText: {
    color: theme.colors.primary,
    fontSize: theme.text.small,
    fontWeight: '900',
  },
  resultHeader: {
    backgroundColor: theme.arcade.panel,
    borderBottomColor: theme.arcade.cyan,
    borderBottomWidth: 4,
    borderColor: theme.arcade.border,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    gap: theme.spacing.sm,
    overflow: 'hidden',
    padding: theme.spacing.lg,
  },
  resultHeading: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: theme.spacing.md,
  },
  resultBadge: {
    alignItems: 'center',
    backgroundColor: theme.arcade.gold,
    borderColor: theme.arcade.ink,
    borderRadius: 28,
    borderWidth: 2,
    height: 56,
    justifyContent: 'center',
    width: 56,
  },
  resultBadgeCheck: {
    color: theme.arcade.ink,
    fontSize: 30,
    fontWeight: '900',
  },
  resultHeadingCopy: {
    flex: 1,
    gap: 4,
  },
  eyebrow: {
    color: theme.arcade.cyan,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
  title: {
    color: theme.arcade.ink,
    fontSize: 22,
    fontWeight: '900',
  },
  dateRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 7,
    marginLeft: 2,
  },
  dateStation: {
    backgroundColor: theme.gameHud.coral,
    borderColor: theme.arcade.ink,
    borderRadius: 4,
    borderWidth: 1,
    height: 8,
    width: 8,
  },
  date: {
    color: theme.arcade.muted,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
    fontWeight: '800',
  },
  subtitle: {
    color: theme.arcade.muted,
    fontSize: theme.text.small,
    lineHeight: 20,
  },
  arrivalScene: {
    alignItems: 'center',
    height: 102,
    justifyContent: 'center',
    marginTop: theme.spacing.xs,
    position: 'relative',
  },
  arrivalMarker: {
    backgroundColor: theme.arcade.gold,
    borderColor: theme.arcade.ink,
    borderRadius: 7,
    borderWidth: 2,
    height: 15,
    left: 0,
    position: 'absolute',
    top: 39,
    width: 15,
  },
  timeTicket: {
    backgroundColor: theme.gameHud.panelWarm,
    borderColor: theme.arcade.border,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    gap: theme.spacing.sm,
    marginTop: theme.spacing.xs,
    padding: theme.spacing.md,
    position: 'relative',
  },
  ticketPunchLeft: {
    backgroundColor: theme.arcade.panel,
    borderRadius: 7,
    height: 14,
    left: -7,
    position: 'absolute',
    top: '50%',
    width: 14,
  },
  ticketPunchRight: {
    backgroundColor: theme.arcade.panel,
    borderRadius: 7,
    height: 14,
    position: 'absolute',
    right: -7,
    top: '50%',
    width: 14,
  },
  ticketTopRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  ticketLabel: {
    color: theme.arcade.cyan,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1,
  },
  ticketDate: {
    color: theme.gameHud.muted,
    fontSize: 10,
    fontVariant: ['tabular-nums'],
    fontWeight: '800',
  },
  ticketDivider: {
    borderBottomColor: theme.gameHud.controlLine,
    borderBottomWidth: 1,
    borderStyle: 'dashed',
  },
  ticketBody: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  ticketStamp: {
    alignItems: 'center',
    borderColor: theme.arcade.green,
    borderRadius: 20,
    borderStyle: 'dashed',
    borderWidth: 2,
    height: 40,
    justifyContent: 'center',
    transform: [{ rotate: '-8deg' }],
    width: 40,
  },
  ticketStampText: {
    color: theme.arcade.green,
    fontSize: 22,
    fontWeight: '900',
  },
  timeValue: {
    color: theme.gameHud.ink,
    fontSize: 30,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    lineHeight: 34,
  },
  summaryCard: {
    backgroundColor: theme.gameHud.panel,
    borderColor: theme.colors.line,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    gap: theme.spacing.md,
    padding: theme.spacing.md,
  },
  weekHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: theme.spacing.sm,
  },
  cardLabel: {
    color: theme.gameHud.muted,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1,
  },
  weekHeaderLamp: {
    backgroundColor: theme.gameHud.yellow,
    borderColor: theme.gameHud.controlLine,
    borderRadius: 4,
    borderWidth: 1,
    height: 10,
    width: 10,
  },
  weekRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    position: 'relative',
  },
  weekDay: {
    alignItems: 'center',
    flex: 1,
    gap: 4,
    zIndex: 1,
  },
  weekdayName: {
    color: theme.gameHud.muted,
    fontSize: 10,
    fontWeight: '800',
  },
  dateNumber: {
    color: theme.gameHud.ink,
    fontSize: 12,
    fontWeight: '700',
  },
  weekTrack: {
    height: 12,
    left: '4%',
    position: 'absolute',
    right: '4%',
    top: 41,
  },
  weekRail: {
    backgroundColor: theme.gameHud.rail,
    borderBottomColor: theme.gameHud.controlLine,
    borderBottomWidth: 1,
    borderTopColor: theme.gameHud.controlLine,
    borderTopWidth: 1,
    height: 8,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 2,
  },
  weekSleepers: {
    alignItems: 'center',
    flexDirection: 'row',
    height: 12,
    justifyContent: 'space-between',
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
  },
  weekSleeper: {
    backgroundColor: theme.gameHud.panelWarm,
    borderRadius: 2,
    height: 12,
    width: 3,
  },
  statusMark: {
    alignItems: 'center',
    borderRadius: 13,
    borderWidth: 1,
    height: 26,
    justifyContent: 'center',
    width: 26,
  },
  statusCompleted: {
    backgroundColor: theme.gameHud.green,
    borderColor: theme.gameHud.panel,
  },
  statusMissed: {
    backgroundColor: theme.gameHud.panel,
    borderColor: theme.gameHud.controlLine,
  },
  statusToday: {
    backgroundColor: theme.gameHud.yellow,
    borderColor: theme.gameHud.tealDark,
  },
  statusCurrent: {
    borderColor: theme.gameHud.coral,
    borderWidth: 2.5,
  },
  statusMarkText: {
    fontSize: 13,
    fontWeight: '900',
    lineHeight: 17,
  },
  statusCompletedText: {
    color: theme.gameHud.panel,
  },
  statusMissedText: {
    color: theme.gameHud.muted,
  },
  statusTodayText: {
    color: theme.gameHud.ink,
  },
  metricsRow: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
  },
  metric: {
    backgroundColor: theme.gameHud.panelWarm,
    borderColor: theme.gameHud.fixed,
    borderRadius: theme.radius.sm,
    borderWidth: 1,
    flex: 1,
    gap: 4,
    minHeight: 68,
    padding: theme.spacing.sm,
  },
  metricLabel: {
    color: theme.gameHud.muted,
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
    color: theme.gameHud.ink,
    fontSize: 20,
    fontWeight: '900',
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  metricUnit: {
    color: theme.gameHud.muted,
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
    backgroundColor: theme.arcade.gold,
    borderBottomColor: theme.arcade.coral,
    borderBottomWidth: 5,
    borderColor: theme.arcade.ink,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 56,
    paddingHorizontal: theme.spacing.md,
  },
  secondaryButton: {
    backgroundColor: theme.arcade.panel,
    borderBottomColor: theme.arcade.track,
    borderBottomWidth: 4,
    borderColor: theme.arcade.cyan,
    borderWidth: 1,
  },
  buttonPressed: {
    borderBottomWidth: 2,
    opacity: 0.9,
    transform: [{ translateY: 3 }],
  },
  buttonText: {
    color: theme.arcade.ink,
    fontSize: theme.text.body,
    fontWeight: '800',
  },
  secondaryButtonText: {
    color: theme.arcade.ink,
  },
});
