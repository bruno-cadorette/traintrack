import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import {
  Pressable,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { fonts } from '../app/fonts';
import { AppLanguage, t } from '../app/locale';
import { RootStackParamList } from '../app/navigation';
import { Palette, theme } from '../app/theme';
import { makeStyles, useColors } from '../app/ThemeProvider';
import { useToday } from '../app/useToday';
import { Icon } from '../components/Icon';
import { COLUMN_WIDTH, ScreenHeader, useScreenStyles } from '../components/Screen';
import { IconButton, Surface } from '../components/ui';
import { getDailyPuzzleId } from '../content/daily';
import {
  ArchiveDay,
  ArchiveDayStatus,
  DAILY_ARCHIVE_START,
  getArchiveMonth,
  shiftMonth,
} from '../game/archive';
import { getLocalDateKey } from '../game/daily';
import { useProgress } from '../state/ProgressProvider';

type Props = NativeStackScreenProps<RootStackParamList, 'DailyArchive'>;

const MONTH_NAMES: Record<AppLanguage, readonly string[]> = {
  fr: ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
};

const WEEKDAY_INITIALS: Record<AppLanguage, readonly string[]> = {
  fr: ['D', 'L', 'M', 'M', 'J', 'V', 'S'],
  en: ['S', 'M', 'T', 'W', 'T', 'F', 'S'],
};

function dayColors(c: Palette): Record<ArchiveDayStatus, { border: string; fill: string; text: string }> {
  return {
    solved: { border: '#3F8566', fill: '#3F8566', text: c.white },
    solvedLater: { border: c.statusDone, fill: c.statusDoneSoft, text: c.statusDone },
    inProgress: { border: c.statusDraft, fill: c.statusDraftSoft, text: c.statusDraft },
    today: { border: c.primary, fill: c.primary, text: c.white },
    open: { border: c.borderStrong, fill: c.surface, text: c.text },
    unavailable: { border: 'transparent', fill: 'transparent', text: c.textMuted },
  };
}

function statusLabel(status: ArchiveDayStatus, language: AppLanguage): string {
  switch (status) {
    case 'solved':
      return t(language, 'archiveLegendSolved');
    case 'solvedLater':
      return t(language, 'archiveLegendLater');
    case 'inProgress':
      return t(language, 'archiveLegendInProgress');
    case 'today':
      return t(language, 'archiveLegendToday');
    default:
      return t(language, 'archiveStatusOpen');
  }
}

function MonthArrow({
  direction,
  disabled,
  label,
  onPress,
}: {
  direction: 'back' | 'forward';
  disabled: boolean;
  label: string;
  onPress: () => void;
}) {
  const styles = useStyles();
  return (
    <View style={disabled ? styles.disabled : undefined}>
      <IconButton
        accessibilityLabel={label}
        disabled={disabled}
        icon={direction}
        onPress={onPress}
        size={40}
      />
    </View>
  );
}

function DayCell({
  day,
  language,
  onPress,
  size,
}: {
  day: ArchiveDay;
  language: AppLanguage;
  onPress: () => void;
  size: number;
}) {
  const c = useColors();
  const styles = useStyles();
  const colors = dayColors(c)[day.status];
  if (day.status === 'unavailable') {
    return (
      <View style={[styles.dayCell, { height: size, width: size }]}>
        <Text style={styles.dayUnavailable}>{day.day}</Text>
      </View>
    );
  }
  const solved = day.status === 'solved' || day.status === 'solvedLater';
  return (
    <Pressable
      accessibilityLabel={t(language, 'archiveDayAccessibility', {
        date: day.date,
        status: statusLabel(day.status, language),
      })}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.dayCell,
        styles.dayFace,
        { backgroundColor: colors.fill, borderColor: colors.border, height: size, width: size },
        pressed ? styles.pressed : undefined,
      ]}
    >
      <Text style={[styles.dayNumber, { color: colors.text }]}>{day.day}</Text>
      {solved ? <Icon color={colors.text} name="check" size={13} weight={3} /> : null}
    </Pressable>
  );
}

export function DailyArchiveScreen({ navigation }: Props) {
  const c = useColors();
  const styles = useStyles();
  const screenStyles = useScreenStyles();
  const progress = useProgress();
  const language = progress.progress.settings.language;
  const { width } = useWindowDimensions();
  const today = useToday();
  const [todayYear, todayMonth] = today.split('-').map(Number) as [number, number];
  const [startYear, startMonth] = DAILY_ARCHIVE_START.split('-').map(Number) as [number, number];
  const [shown, setShown] = useState({ year: todayYear, month: todayMonth });
  const month = getArchiveMonth(shown.year, shown.month, today, progress.progress);
  const gap = 6;
  // Seven days across the card, inside its border and padding.
  const cellSize = Math.floor((Math.min(COLUMN_WIDTH, width - 32) - 30 - gap * 6) / 7);
  const isFirstMonth = shown.year * 12 + shown.month <= startYear * 12 + startMonth;
  const isLastMonth = shown.year * 12 + shown.month >= todayYear * 12 + todayMonth;

  const openDay = (day: ArchiveDay) => {
    const puzzleId = getDailyPuzzleId(day.date);
    // Asked again at the tap: only the day that is really today counts as the daily puzzle.
    if (day.date === getLocalDateKey()) {
      const bestTime = progress.progress.dailyBestTimes[day.date];
      if (progress.isDailyCompleted(day.date) && bestTime !== undefined) {
        navigation.navigate('DailySummary', { date: day.date, puzzleId, durationMs: bestTime });
      } else {
        navigation.navigate('Game', { mode: 'daily', puzzleId, date: day.date });
      }
      return;
    }
    navigation.navigate('Game', { mode: 'archive', puzzleId, date: day.date });
  };

  return (
    <View style={screenStyles.root}>
      <ScreenHeader
        backLabel={t(language, 'backToMenu')}
        onBack={() => navigation.goBack()}
        title={t(language, 'archive')}
      />

      <ScrollView contentContainerStyle={screenStyles.content}>
        <SafeAreaView edges={['bottom']} style={screenStyles.column}>
          <Surface radius={theme.radius.lg} raised style={styles.card}>
            <View style={styles.monthRow}>
              <MonthArrow
                direction="back"
                disabled={isFirstMonth}
                label={t(language, 'archivePreviousMonth')}
                onPress={() => setShown((current) => shiftMonth(current.year, current.month, -1))}
              />
              <View style={styles.monthCopy}>
                <Text style={styles.monthTitle}>
                  {`${MONTH_NAMES[language][shown.month - 1]} ${shown.year}`}
                </Text>
                <Text style={styles.monthProgress}>
                  {t(language, 'archiveMonthProgress', {
                    solved: month.solvedCount,
                    total: month.playableCount,
                  })}
                </Text>
              </View>
              <MonthArrow
                direction="forward"
                disabled={isLastMonth}
                label={t(language, 'archiveNextMonth')}
                onPress={() => setShown((current) => shiftMonth(current.year, current.month, 1))}
              />
            </View>

            <View style={[styles.week, { gap }]}>
              {WEEKDAY_INITIALS[language].map((initial, index) => (
                <Text key={index} style={[styles.weekday, { width: cellSize }]}>
                  {initial}
                </Text>
              ))}
            </View>
            {month.weeks.map((week, weekIndex) => (
              <View key={weekIndex} style={[styles.week, { gap }]}>
                {week.map((day, dayIndex) =>
                  day ? (
                    <DayCell
                      day={day}
                      key={day.date}
                      language={language}
                      onPress={() => openDay(day)}
                      size={cellSize}
                    />
                  ) : (
                    <View key={`blank-${dayIndex}`} style={{ width: cellSize }} />
                  ),
                )}
              </View>
            ))}
          </Surface>

          <View style={styles.legend}>
            {(['solved', 'solvedLater', 'inProgress', 'today'] as const).map((status) => (
              <View key={status} style={styles.legendItem}>
                <View
                  style={[
                    styles.legendSwatch,
                    {
                      backgroundColor: dayColors(c)[status].fill,
                      borderColor: dayColors(c)[status].border,
                    },
                  ]}
                />
                <Text style={styles.legendText}>{statusLabel(status, language)}</Text>
              </View>
            ))}
          </View>
          <Text style={screenStyles.note}>{t(language, 'archiveStreakNote')}</Text>
        </SafeAreaView>
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  card: {
    gap: 6,
    padding: 14,
  },
  monthRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
  },
  monthCopy: {
    alignItems: 'center',
    flex: 1,
  },
  monthTitle: {
    color: c.text,
    fontFamily: fonts.semibold,
    fontSize: 20,
  },
  monthProgress: {
    color: c.textMuted,
    fontFamily: fonts.medium,
    fontSize: 14,
  },
  disabled: {
    opacity: 0.35,
  },
  week: {
    flexDirection: 'row',
  },
  weekday: {
    color: c.textMuted,
    fontFamily: fonts.medium,
    fontSize: 14,
    textAlign: 'center',
  },
  dayCell: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayFace: {
    borderRadius: theme.radius.sm,
    borderWidth: 1,
  },
  pressed: {
    opacity: 0.7,
  },
  dayNumber: {
    fontFamily: fonts.semibold,
    fontSize: 16,
    fontVariant: ['tabular-nums'],
    lineHeight: 18,
  },
  dayUnavailable: {
    color: c.textMuted,
    fontFamily: fonts.medium,
    fontSize: 16,
    fontVariant: ['tabular-nums'],
    opacity: 0.5,
  },
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'center',
    rowGap: 6,
  },
  legendItem: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 6,
  },
  legendSwatch: {
    borderRadius: 4,
    borderWidth: 1,
    height: 14,
    width: 14,
  },
  legendText: {
    color: c.text,
    fontFamily: fonts.medium,
    fontSize: 14,
  },
}));
