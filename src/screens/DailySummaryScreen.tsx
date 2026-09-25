import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { StatusBar } from 'expo-status-bar';
import {
  ScrollView,
  Share,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

import { RootStackParamList } from '../app/navigation';
import { AppLanguage, t, translateStorageError } from '../app/locale';
import { theme } from '../app/theme';
import { ZONE_NAME_KEYS, ZONE_THEMES } from '../components/CampaignMap';
import { CartoonTrain, TRAIN_RAIL_Y, TRAIN_VIEW_HEIGHT, TRAIN_VIEW_WIDTH } from '../components/CartoonTrain';
import { dailySceneryIndex, GameBackdrop } from '../components/GameBackdrop';
import {
  BackButton,
  ChunkyCard,
  ChunkyFrame,
  GameButton,
  Medallion,
} from '../components/GameMenu';
import { useReduceMotion } from '../components/menuMotion';
import { formatDailyTime, getDailyProgressSummary } from '../game/dailyProgress';
import { useProgress } from '../state/ProgressProvider';

type Props = NativeStackScreenProps<RootStackParamList, 'DailySummary'>;

const c = theme.menu;
const NIGHT_ZONE = 4;
const ARRIVAL_TRAIN_WIDTH = 190;
const ARRIVAL_HEIGHT = 118;
const ARRIVAL_RAIL_TOP = 14;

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

/** The big cartoon train pulling into the station. */
function ArrivalScene({ animated }: { animated: boolean }) {
  const scale = ARRIVAL_TRAIN_WIDTH / TRAIN_VIEW_WIDTH;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={styles.arrival}
    >
      <Svg height={ARRIVAL_RAIL_TOP} style={styles.arrivalRail} width="100%">
        {Array.from({ length: 16 }, (_, index) => (
          <Rect
            fill={c.sleeper}
            height={8}
            key={index}
            rx={2}
            stroke={c.outline}
            strokeWidth={1.5}
            width={12}
            x={`${index * 6.5}%`}
            y={5}
          />
        ))}
        <Rect fill={c.rail} height={6} rx={2} stroke={c.outline} strokeWidth={2} width="100%" x={0} y={1} />
      </Svg>
      <View
        style={[
          styles.arrivalTrain,
          {
            bottom: ARRIVAL_RAIL_TOP - 1 - (TRAIN_VIEW_HEIGHT - TRAIN_RAIL_Y) * scale,
            marginLeft: -ARRIVAL_TRAIN_WIDTH / 2,
          },
        ]}
      >
        <CartoonTrain animated={animated} groundSpeed={40} width={ARRIVAL_TRAIN_WIDTH} />
      </View>
    </View>
  );
}

function MetricIcon({ kind }: { kind: 'streak' | 'best' }) {
  return (
    <Svg height={26} viewBox="0 0 32 32" width={26}>
      <G stroke={c.outline} strokeLinejoin="round" strokeWidth={2.5}>
        {kind === 'streak' ? (
          <>
            <Path
              d="M16 3 C19 9 26 12 26 20 A10 10 0 0 1 6 20 C6 15 9 12 11 10 C11 14 13 16 15 16 C13 11 14 6 16 3 Z"
              fill={c.campaignFace}
            />
            <Path d="M16 17 C18 20 20 21 20 24 A4 4 0 0 1 12 24 C12 21 14 20 16 17 Z" fill={c.trainGold} strokeWidth={2} />
          </>
        ) : (
          <>
            <Path d="M9 5 H23 V12 C23 17 20 20 16 20 C12 20 9 17 9 12 Z" fill={c.trainGold} />
            <Path d="M9 7 C3 7 4 14 10 15 M23 7 C29 7 28 14 22 15" fill="none" />
            <Rect fill={c.trainGold} height={5} rx={2} width={14} x={9} y={24} />
            <Path d="M16 20 V24" />
          </>
        )}
      </G>
    </Svg>
  );
}

export function DailySummaryScreen({ navigation, route }: Props) {
  const { date, durationMs, puzzleId } = route.params;
  const progress = useProgress();
  const language = progress.progress.settings.language;
  const reduceMotion = useReduceMotion();
  const { height, width } = useWindowDimensions();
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
  const zoneIndex = dailySceneryIndex(date);
  const zone = ZONE_THEMES[zoneIndex]!;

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
    <View style={styles.root}>
      {zoneIndex === NIGHT_ZONE ? <StatusBar style="light" /> : null}
      <GameBackdrop height={height} width={width} zoneIndex={zoneIndex} />
      <SafeAreaView style={styles.safeArea}>
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.topBar}>
            <BackButton
              accessibilityLabel={t(language, 'backToMenu')}
              onPress={() => navigation.navigate('Home')}
            />
            <View style={[styles.titleRibbon, { backgroundColor: zone.banner }]}>
              <Text numberOfLines={1} style={styles.titleText}>
                {t(language, 'dailyPuzzle')}
              </Text>
            </View>
            <View style={styles.topBarSpacer} />
          </View>

          <ChunkyCard>
            <View style={styles.resultHeader}>
              <Medallion color={c.statusDone}>
                <Text style={styles.resultBadgeCheck}>✓</Text>
              </Medallion>
              <View style={[styles.eyebrowRibbon, { backgroundColor: zone.banner }]}>
                <Text style={styles.eyebrow}>{t(language, 'resultEyebrow')}</Text>
              </View>
              <Text style={styles.title}>{t(language, 'resultTitle')}</Text>
              <View style={styles.datePill}>
                <Text style={styles.datePillText}>
                  {date} · {t(language, ZONE_NAME_KEYS[zoneIndex]!)}
                </Text>
              </View>
              <Text style={styles.subtitle}>{t(language, 'dailyResult')}</Text>
            </View>

            <ArrivalScene animated={!reduceMotion} />

            <View style={styles.ticket}>
              <View style={[styles.ticketPunch, styles.ticketPunchLeft]} />
              <View style={[styles.ticketPunch, styles.ticketPunchRight]} />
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
          </ChunkyCard>

          <ChunkyCard>
            <Text style={styles.cardLabel}>{t(language, 'lastSevenDays')}</Text>
            <View style={styles.weekRow}>
              <View pointerEvents="none" style={styles.weekRail} />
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
                    <View
                      style={[
                        styles.dayStation,
                        completed
                          ? styles.dayCompleted
                          : day.isToday
                            ? styles.dayToday
                            : styles.dayMissed,
                        day.isToday ? { borderColor: zone.bannerDark } : undefined,
                      ]}
                    >
                      <Text
                        style={[
                          styles.dayMarker,
                          completed ? styles.dayMarkerCompleted : styles.dayMarkerOther,
                        ]}
                      >
                        {marker}
                      </Text>
                    </View>
                    <Text style={[styles.dateNumber, day.isToday ? styles.dateNumberToday : undefined]}>
                      {day.date.slice(-2)}
                    </Text>
                  </View>
                );
              })}
            </View>

            <View style={styles.metricsRow}>
              <View style={styles.metric}>
                <ChunkyFrame
                  depth={5}
                  edge={c.settingsEdge}
                  face={c.white}
                  pressed={false}
                  radius={16}
                  style={styles.metricFace}
                >
                  <MetricIcon kind="streak" />
                  <View style={styles.metricCopy}>
                    <Text style={styles.metricLabel}>{t(language, 'streak')}</Text>
                    <View style={styles.streakValueRow}>
                      <Text style={styles.metricValue}>{summary.currentStreak}</Text>
                      <Text style={styles.metricUnit}>
                        {t(language, summary.currentStreak === 1 ? 'day' : 'days')}
                      </Text>
                    </View>
                  </View>
                </ChunkyFrame>
              </View>
              <View style={styles.metric}>
                <ChunkyFrame
                  depth={5}
                  edge={c.settingsEdge}
                  face={c.white}
                  pressed={false}
                  radius={16}
                  style={styles.metricFace}
                >
                  <MetricIcon kind="best" />
                  <View style={styles.metricCopy}>
                    <Text style={styles.metricLabel}>{t(language, 'bestTime')}</Text>
                    <Text style={styles.metricValue}>{formatDailyTime(bestTimeMs)}</Text>
                  </View>
                </ChunkyFrame>
              </View>
            </View>
          </ChunkyCard>

          {progress.storageError ? (
            <Text style={styles.storageWarning}>
              {translateStorageError(progress.storageError, language)}
            </Text>
          ) : null}

          <View style={styles.actions}>
            <GameButton label={t(language, 'shareMyTime')} onPress={() => void shareResult()} />
            <GameButton
              label={t(language, 'replay')}
              onPress={() => navigation.replace('Game', { mode: 'daily', puzzleId, date })}
              variant="secondary"
            />
            <GameButton
              label={t(language, 'backToMenu')}
              onPress={() => navigation.navigate('Home')}
              variant="secondary"
            />
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    backgroundColor: c.skyMid,
    flex: 1,
  },
  safeArea: {
    flex: 1,
  },
  content: {
    alignItems: 'center',
    alignSelf: 'center',
    gap: 16,
    maxWidth: 460,
    padding: 16,
    paddingBottom: 32,
    width: '100%',
  },
  topBar: {
    alignItems: 'center',
    alignSelf: 'stretch',
    flexDirection: 'row',
    gap: 10,
    justifyContent: 'space-between',
  },
  topBarSpacer: {
    width: 46,
  },
  titleRibbon: {
    borderColor: c.outline,
    borderRadius: 10,
    borderWidth: 3,
    flexShrink: 1,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  titleText: {
    color: c.white,
    fontSize: 19,
    fontWeight: '900',
    letterSpacing: 0.5,
    textShadowColor: c.outline,
    textShadowOffset: { height: 2, width: 0 },
    textShadowRadius: 0,
    textTransform: 'uppercase',
  },
  resultHeader: {
    alignItems: 'center',
    gap: 6,
  },
  resultBadgeCheck: {
    color: c.white,
    fontSize: 32,
    fontWeight: '900',
    lineHeight: 36,
    textShadowColor: c.outline,
    textShadowOffset: { height: 2, width: 0 },
    textShadowRadius: 0,
  },
  eyebrowRibbon: {
    borderColor: c.outline,
    borderRadius: 8,
    borderWidth: 2.5,
    paddingHorizontal: 12,
    paddingVertical: 3,
  },
  eyebrow: {
    color: c.white,
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 1.2,
    textShadowColor: c.outline,
    textShadowOffset: { height: 1.5, width: 0 },
    textShadowRadius: 0,
  },
  title: {
    color: c.outline,
    fontSize: 26,
    fontWeight: '900',
    textAlign: 'center',
  },
  datePill: {
    backgroundColor: c.white,
    borderColor: c.outline,
    borderRadius: 10,
    borderWidth: 2,
    paddingHorizontal: 10,
    paddingVertical: 2,
  },
  datePillText: {
    color: c.outline,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
    fontWeight: '900',
  },
  subtitle: {
    color: c.outline,
    fontSize: 14,
    lineHeight: 20,
    opacity: 0.8,
    textAlign: 'center',
  },
  arrival: {
    height: ARRIVAL_HEIGHT,
    marginHorizontal: -18,
    overflow: 'hidden',
  },
  arrivalRail: {
    bottom: 0,
    left: 0,
    position: 'absolute',
    right: 0,
  },
  arrivalTrain: {
    left: '50%',
    position: 'absolute',
  },
  ticket: {
    backgroundColor: '#FFF6DE',
    borderColor: c.outline,
    borderRadius: 14,
    borderWidth: 2.5,
    gap: 8,
    padding: 14,
  },
  ticketPunch: {
    backgroundColor: c.settingsFace,
    borderColor: c.outline,
    borderRadius: 9,
    borderWidth: 2.5,
    height: 18,
    marginTop: -9,
    position: 'absolute',
    top: '50%',
    width: 18,
  },
  ticketPunchLeft: {
    left: -10,
  },
  ticketPunchRight: {
    right: -10,
  },
  ticketTopRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  ticketLabel: {
    color: c.dailyEdge,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1,
  },
  ticketDate: {
    color: c.outline,
    fontSize: 11,
    fontVariant: ['tabular-nums'],
    fontWeight: '900',
    opacity: 0.7,
  },
  ticketDivider: {
    borderBottomColor: c.settingsEdge,
    borderBottomWidth: 2,
    borderStyle: 'dashed',
  },
  ticketBody: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  ticketStamp: {
    alignItems: 'center',
    borderColor: c.statusDone,
    borderRadius: 24,
    borderStyle: 'dashed',
    borderWidth: 3,
    height: 48,
    justifyContent: 'center',
    transform: [{ rotate: '-10deg' }],
    width: 48,
  },
  ticketStampText: {
    color: c.statusDone,
    fontSize: 20,
    fontWeight: '900',
  },
  timeValue: {
    color: c.outline,
    fontSize: 34,
    fontVariant: ['tabular-nums'],
    fontWeight: '900',
    lineHeight: 38,
  },
  cardLabel: {
    color: c.outline,
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 1,
    textAlign: 'center',
  },
  weekRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  weekRail: {
    backgroundColor: c.rail,
    borderColor: c.outline,
    borderRadius: 3,
    borderWidth: 2,
    height: 8,
    left: '7%',
    position: 'absolute',
    right: '7%',
    top: 31,
  },
  weekDay: {
    alignItems: 'center',
    flex: 1,
    gap: 4,
  },
  weekdayName: {
    color: c.outline,
    fontSize: 11,
    fontWeight: '900',
    opacity: 0.7,
  },
  dayStation: {
    alignItems: 'center',
    borderColor: c.outline,
    borderRadius: 16,
    borderWidth: 2.5,
    height: 32,
    justifyContent: 'center',
    width: 32,
  },
  dayCompleted: {
    backgroundColor: c.statusDone,
  },
  dayToday: {
    backgroundColor: c.trainGold,
    borderWidth: 3,
  },
  dayMissed: {
    backgroundColor: c.white,
  },
  dayMarker: {
    fontSize: 15,
    fontWeight: '900',
    lineHeight: 19,
  },
  dayMarkerCompleted: {
    color: c.white,
  },
  dayMarkerOther: {
    color: c.outline,
    opacity: 0.6,
  },
  dateNumber: {
    color: c.outline,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
    fontWeight: '800',
  },
  dateNumberToday: {
    fontWeight: '900',
  },
  metricsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  metric: {
    flex: 1,
  },
  metricFace: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    minHeight: 64,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  metricCopy: {
    flex: 1,
    gap: 2,
  },
  metricLabel: {
    color: c.outline,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.6,
    opacity: 0.7,
  },
  streakValueRow: {
    alignItems: 'baseline',
    flexDirection: 'row',
    gap: 4,
  },
  metricValue: {
    color: c.outline,
    fontSize: 22,
    fontVariant: ['tabular-nums'],
    fontWeight: '900',
  },
  metricUnit: {
    color: c.outline,
    fontSize: 13,
    fontWeight: '800',
    opacity: 0.7,
  },
  storageWarning: {
    backgroundColor: c.white,
    borderColor: c.outline,
    borderRadius: 10,
    borderWidth: 2,
    color: c.trainRedDark,
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 17,
    overflow: 'hidden',
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  actions: {
    alignSelf: 'stretch',
    gap: 12,
  },
});
