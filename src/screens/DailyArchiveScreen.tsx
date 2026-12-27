import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { AppLanguage, t } from '../app/locale';
import { RootStackParamList } from '../app/navigation';
import { Palette } from '../app/theme';
import { makeStyles, useColors } from '../app/ThemeProvider';
import { useToday } from '../app/useToday';
import { BackButton, ChunkyFrame, MenuIcon } from '../components/GameMenu';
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

const LATER_GREEN = '#A9DDB6';

const MONTH_NAMES: Record<AppLanguage, readonly string[]> = {
  fr: ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
};

const WEEKDAY_INITIALS: Record<AppLanguage, readonly string[]> = {
  fr: ['D', 'L', 'M', 'M', 'J', 'V', 'S'],
  en: ['S', 'M', 'T', 'W', 'T', 'F', 'S'],
};

function dayColors(c: Palette): Record<ArchiveDayStatus, { face: string; edge: string; text: string }> {
  return {
    solved: { face: c.statusDone, edge: c.statusDoneEdge, text: c.white },
    solvedLater: { face: LATER_GREEN, edge: '#5FAE76', text: c.outline },
    inProgress: { face: c.campaignFace, edge: c.campaignEdge, text: c.white },
    today: { face: c.dailyFace, edge: c.dailyEdge, text: c.white },
    open: { face: c.surface, edge: c.settingsEdge, text: c.text },
    unavailable: { face: 'transparent', edge: 'transparent', text: c.text },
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

function Chevron({ direction }: { direction: 'left' | 'right' }) {
  const c = useColors();
  return (
    <Svg height={20} viewBox="0 0 20 20" width={20}>
      <Path
        d={direction === 'left' ? 'M12.5 4 L6.5 10 L12.5 16' : 'M7.5 4 L13.5 10 L7.5 16'}
        fill="none"
        stroke={c.outline}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={3.5}
      />
    </Svg>
  );
}

function MonthArrow({
  direction,
  disabled,
  label,
  onPress,
}: {
  direction: 'left' | 'right';
  disabled: boolean;
  label: string;
  onPress: () => void;
}) {
  const c = useColors();
  const styles = useStyles();
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={6}
      onPress={onPress}
      style={[styles.arrow, disabled ? styles.disabled : undefined]}
    >
      {({ pressed }) => (
        <ChunkyFrame
          depth={4}
          edge={c.settingsEdge}
          face={c.surface}
          pressed={pressed}
          radius={18}
          style={styles.arrowFace}
        >
          <Chevron direction={direction} />
        </ChunkyFrame>
      )}
    </Pressable>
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
      style={{ height: size, width: size }}
    >
      {({ pressed }) => (
        <ChunkyFrame
          depth={4}
          edge={colors.edge}
          face={colors.face}
          pressed={pressed}
          radius={10}
          style={[styles.dayFace, { height: size - 10 }]}
        >
          <Text style={[styles.dayNumber, { color: colors.text }]}>{day.day}</Text>
          {solved ? (
            <Text style={[styles.dayCheck, { color: colors.text }]}>✓</Text>
          ) : null}
        </ChunkyFrame>
      )}
    </Pressable>
  );
}

export function DailyArchiveScreen({ navigation }: Props) {
  const c = useColors();
  const styles = useStyles();
  const progress = useProgress();
  const language = progress.progress.settings.language;
  const { width } = useWindowDimensions();
  const today = useToday();
  const [todayYear, todayMonth] = today.split('-').map(Number) as [number, number];
  const [startYear, startMonth] = DAILY_ARCHIVE_START.split('-').map(Number) as [number, number];
  const [shown, setShown] = useState({ year: todayYear, month: todayMonth });
  const month = getArchiveMonth(shown.year, shown.month, today, progress.progress);
  const cardWidth = Math.min(430, width - 32);
  const gap = 6;
  const cellSize = Math.floor((cardWidth - 28 - gap * 6) / 7);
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
    <View style={styles.root}>
      <SafeAreaView edges={['top']} style={styles.hud}>
        <View style={styles.hudRow}>
          <BackButton
            accessibilityLabel={t(language, 'backToMenu')}
            onPress={() => navigation.goBack()}
          />
          <Text accessibilityRole="header" numberOfLines={1} style={styles.hudTitle}>
            {t(language, 'archive')}
          </Text>
          <MenuIcon kind="daily" size={34} />
        </View>
      </SafeAreaView>

      <ScrollView contentContainerStyle={styles.content}>
        <SafeAreaView edges={['bottom']} style={[styles.column, { width: cardWidth }]}>
          <ChunkyFrame
            depth={7}
            edge={c.settingsEdge}
            face={c.settingsFace}
            pressed={false}
            radius={22}
            style={styles.card}
          >
            <View style={styles.monthRow}>
              <MonthArrow
                direction="left"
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
                direction="right"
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
          </ChunkyFrame>

          <View style={styles.legend}>
            {(['solved', 'solvedLater', 'inProgress', 'today'] as const).map((status) => (
              <View key={status} style={styles.legendItem}>
                <View
                  style={[
                    styles.legendSwatch,
                    { backgroundColor: dayColors(c)[status].face },
                  ]}
                />
                <Text style={styles.legendText}>{statusLabel(status, language)}</Text>
              </View>
            ))}
          </View>
          <Text style={styles.note}>{t(language, 'archiveStreakNote')}</Text>
        </SafeAreaView>
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: {
    backgroundColor: c.skyMid,
    flex: 1,
  },
  hud: {
    backgroundColor: c.dailyFace,
    borderBottomColor: c.outline,
    borderBottomWidth: 3,
    paddingBottom: 12,
    paddingHorizontal: 16,
  },
  hudRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    paddingTop: 8,
  },
  hudTitle: {
    color: c.white,
    flex: 1,
    fontSize: 26,
    fontWeight: '900',
    letterSpacing: 1,
    textShadowColor: c.outline,
    textShadowOffset: { height: 3, width: 0 },
    textShadowRadius: 0,
  },
  content: {
    alignItems: 'center',
    paddingVertical: 18,
  },
  column: {
    gap: 14,
  },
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
    fontSize: 20,
    fontWeight: '900',
  },
  monthProgress: {
    color: c.text,
    fontSize: 12,
    fontWeight: '700',
    opacity: 0.7,
  },
  arrow: {
    width: 42,
  },
  arrowFace: {
    alignItems: 'center',
    height: 34,
    justifyContent: 'center',
  },
  disabled: {
    opacity: 0.35,
  },
  week: {
    flexDirection: 'row',
  },
  weekday: {
    color: c.text,
    fontSize: 12,
    fontWeight: '900',
    opacity: 0.6,
    textAlign: 'center',
  },
  dayCell: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayFace: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayNumber: {
    fontSize: 15,
    fontVariant: ['tabular-nums'],
    fontWeight: '900',
  },
  dayCheck: {
    fontSize: 10,
    fontWeight: '900',
    lineHeight: 11,
    marginTop: -1,
  },
  dayUnavailable: {
    color: c.text,
    fontSize: 14,
    fontWeight: '700',
    opacity: 0.3,
  },
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'center',
  },
  legendItem: {
    alignItems: 'center',
    backgroundColor: c.surface,
    borderColor: c.outline,
    borderRadius: 10,
    borderWidth: 2,
    flexDirection: 'row',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  legendSwatch: {
    borderColor: c.outline,
    borderRadius: 4,
    borderWidth: 1.5,
    height: 12,
    width: 12,
  },
  legendText: {
    color: c.text,
    fontSize: 11,
    fontWeight: '900',
  },
  note: {
    backgroundColor: c.surfaceGlass,
    borderRadius: 12,
    color: c.text,
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 17,
    overflow: 'hidden',
    paddingHorizontal: 12,
    paddingVertical: 8,
    textAlign: 'center',
  },
}));
