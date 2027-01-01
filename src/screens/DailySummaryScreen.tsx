import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, G, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { fonts } from '../app/fonts';
import { RootStackParamList } from '../app/navigation';
import { AppLanguage, t, translateStorageError } from '../app/locale';
import { DailyShare, shareDailyResult } from '../app/shareDaily';
import { theme } from '../app/theme';
import { makeStyles, useColors } from '../app/ThemeProvider';
import { ZONE_NAME_KEYS, ZONE_THEMES } from '../components/CampaignMap';
import { CartoonTrain, TRAIN_RAIL_Y, TRAIN_VIEW_HEIGHT, TRAIN_VIEW_WIDTH } from '../components/CartoonTrain';
import { dailySceneryIndex, farLayer, SCENERIES } from '../components/GameBackdrop';
import { Icon } from '../components/Icon';
import { useReduceMotion } from '../components/menuMotion';
import { ScreenHeader, useScreenStyles } from '../components/Screen';
import { ShareTicket } from '../components/ShareTicket';
import {
  DateStamp,
  MONTH_SHORT,
  TICKET_CREAM,
  TICKET_EDGE,
  TICKET_INK,
  TICKET_NOTCH,
  ticketPath,
  useWidth,
  WeekTickets,
} from '../components/TicketArt';
import { Card, GameButton } from '../components/ui';
import { EquippedLook, getEquippedLook } from '../content/cosmetics';
import { getPuzzleById } from '../content/puzzles';
import { getLocalDateKey } from '../game/daily';
import { betterTime, formatDailyTime, getDailyProgressSummary } from '../game/dailyProgress';
import { useProgress } from '../state/ProgressProvider';

type Props = NativeStackScreenProps<RootStackParamList, 'DailySummary'>;

const STATION_HEIGHT = 188;
const STATION_RAIL_Y = STATION_HEIGHT - 30;
const STATION_HORIZON = STATION_HEIGHT - 58;
const STATION_TRAIN_MAX = 186;

const TICKET_HEIGHT = 144;
const TICKET_STUB = 100;

/** Whole intro, from the train rolling in to the ticket being stamped. */
const INTRO_MS = 2400;

/** Small illustrated station: the train rolls in and stops by the sign. */
function StationScene({
  intro,
  language,
  look,
  moving,
  zoneIndex,
}: {
  intro: Animated.Value;
  language: AppLanguage;
  look: EquippedLook;
  moving: boolean;
  zoneIndex: number;
}) {
  const c = useColors();
  const styles = useStyles();
  const [width, onLayout] = useWidth();
  const zone = ZONE_THEMES[zoneIndex]!;
  const scenery = SCENERIES[zoneIndex]!;
  const trainWidth = Math.min(STATION_TRAIN_MAX, Math.max(140, width * 0.56));
  const trainScale = trainWidth / TRAIN_VIEW_WIDTH;
  const trainHeight = TRAIN_VIEW_HEIGHT * trainScale;
  const trainX = intro.interpolate({
    easing: Easing.out(Easing.cubic),
    extrapolate: 'clamp',
    inputRange: [0, 0.6],
    outputRange: [-(width + trainWidth), 0],
  });
  const sleepers = Math.ceil(width / 18);

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={onLayout}
      pointerEvents="none"
      style={styles.station}
    >
      {width > 0 ? (
        <>
          <Svg height={STATION_HEIGHT} style={StyleSheet.absoluteFill} width={width}>
            <Defs>
              <LinearGradient id="stationSky" x1="0" x2="0" y1="0" y2="1">
                <Stop offset="0" stopColor={scenery.skyTop} />
                <Stop offset="1" stopColor={scenery.skyBottom} />
              </LinearGradient>
            </Defs>
            <Rect fill="url(#stationSky)" height={STATION_HORIZON + 10} width={width} />
            <Path d={farLayer(scenery.farShape, width, STATION_HORIZON)} fill={scenery.far} />
            <Rect fill={zone.ground} height={STATION_HEIGHT} width={width} y={STATION_HORIZON} />
            <Rect fill={zone.ballast} height={14} width={width} y={STATION_RAIL_Y - 4} />
            {Array.from({ length: sleepers }, (_, index) => (
              <Rect
                fill={c.sleeper}
                height={5}
                key={index}
                rx={1}
                width={10}
                x={index * 18 + 4}
                y={STATION_RAIL_Y}
              />
            ))}
            <Rect fill={c.rail} height={4} width={width} y={STATION_RAIL_Y - 3} />
          </Svg>

          <View style={styles.stationSign}>
            <View style={styles.stationPost} />
            <View style={[styles.stationBoard, { backgroundColor: zone.banner }]}>
              <Text numberOfLines={2} style={styles.stationBoardText}>
                {t(language, ZONE_NAME_KEYS[zoneIndex]!)}
              </Text>
            </View>
          </View>

          <Animated.View
            style={[
              styles.stationTrain,
              {
                top: STATION_RAIL_Y - 3 - TRAIN_RAIL_Y * trainScale,
                transform: [{ translateX: trainX }],
                height: trainHeight,
              },
            ]}
          >
            <CartoonTrain
              animated={moving}
              groundSpeed={60}
              livery={look.train}
              model={look.model}
              smoke={look.smoke}
              width={trainWidth}
            />
          </Animated.View>
        </>
      ) : null}
    </View>
  );
}

/** Arrival ticket with a tear-off stub that gets punched with the date. */
function ArrivalTicket({
  bestTimeMs,
  date,
  durationMs,
  intro,
  isNewRecord,
  language,
  stampColor,
}: {
  bestTimeMs: number | null;
  date: string;
  durationMs: number;
  intro: Animated.Value;
  isNewRecord: boolean;
  language: AppLanguage;
  stampColor: string;
}) {
  const styles = useStyles();
  const [width, onLayout] = useWidth();
  const [, month, day] = date.split('-').map(Number);
  const stampScale = intro.interpolate({
    easing: Easing.out(Easing.back(2.2)),
    extrapolate: 'clamp',
    inputRange: [0.68, 0.84],
    outputRange: [2.4, 1],
  });
  const stampOpacity = intro.interpolate({
    extrapolate: 'clamp',
    inputRange: [0.68, 0.74],
    outputRange: [0, 1],
  });
  const recordScale = intro.interpolate({
    easing: Easing.out(Easing.back(3)),
    extrapolate: 'clamp',
    inputRange: [0.84, 1],
    outputRange: [0, 1],
  });

  return (
    <View onLayout={onLayout} style={styles.ticket}>
      {width > 0 ? (
        <Svg height={TICKET_HEIGHT} style={StyleSheet.absoluteFill} width={width}>
          <G stroke={TICKET_EDGE} strokeWidth={1} transform="translate(0.5 0.5)">
            <Path d={ticketPath(width - 1, TICKET_HEIGHT - 1, [width - TICKET_STUB])} fill={TICKET_CREAM} />
            <Line
              strokeDasharray="4 4"
              strokeWidth={1.5}
              x1={width - TICKET_STUB}
              x2={width - TICKET_STUB}
              y1={TICKET_NOTCH + 5}
              y2={TICKET_HEIGHT - 1 - TICKET_NOTCH - 5}
            />
          </G>
        </Svg>
      ) : null}

      <View style={styles.ticketMain}>
        <Text style={styles.ticketLabel}>{t(language, 'resultTicketLabel')}</Text>
        <Text style={styles.ticketCaption}>{t(language, 'time')}</Text>
        <Text adjustsFontSizeToFit numberOfLines={1} style={styles.timeValue}>
          {formatDailyTime(durationMs)}
        </Text>
        {isNewRecord ? (
          <Animated.View style={[styles.recordBadge, { transform: [{ scale: recordScale }] }]}>
            <Icon color={TICKET_INK.draft} name="trophy" size={16} weight={2.2} />
            <Text style={styles.recordBadgeText}>{t(language, 'resultNewRecord')}</Text>
          </Animated.View>
        ) : bestTimeMs !== null ? (
          <View style={styles.bestLine}>
            <Icon color={TICKET_INK.draft} name="trophy" size={16} weight={2.2} />
            <Text style={styles.bestLineText}>
              {t(language, 'resultBestLine', { duration: formatDailyTime(bestTimeMs) })}
            </Text>
          </View>
        ) : null}
      </View>

      <View style={styles.ticketStub}>
        <DateStamp
          color={stampColor}
          size="large"
          style={{ opacity: stampOpacity, transform: [{ scale: stampScale }, { rotate: '-14deg' }] }}
        >
          <Text style={[styles.stampDay, { color: stampColor }]}>{day}</Text>
          <Text style={[styles.stampMonth, { color: stampColor }]}>{MONTH_SHORT[language][month - 1]}</Text>
        </DateStamp>
      </View>
    </View>
  );
}

export function DailySummaryScreen({ navigation, route }: Props) {
  const c = useColors();
  const styles = useStyles();
  const screenStyles = useScreenStyles();
  const { date, durationMs, puzzleId } = route.params;
  const progress = useProgress();
  const language = progress.progress.settings.language;
  const reduceMotion = useReduceMotion();
  const completedDaily = {
    ...progress.progress.completedDaily,
    [date]: puzzleId,
  };
  const currentDateBest = progress.progress.dailyBestTimes[date];
  const dailyBestTimes = {
    ...progress.progress.dailyBestTimes,
    [date]: betterTime(currentDateBest, durationMs),
  };
  const summary = getDailyProgressSummary(
    completedDaily,
    dailyBestTimes,
    date,
  );
  // Best of every other day: beating it is a new personal record.
  const otherDaysBest = getDailyProgressSummary(
    completedDaily,
    Object.fromEntries(Object.entries(dailyBestTimes).filter(([key]) => key !== date)),
    date,
  ).bestTimeMs;
  const isNewRecord = otherDaysBest !== null && durationMs < otherDaysBest;
  const zoneIndex = dailySceneryIndex(date);
  const zone = ZONE_THEMES[zoneIndex]!;

  const intro = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  const [trainMoving, setTrainMoving] = useState(!reduceMotion);
  useEffect(() => {
    if (reduceMotion) {
      intro.setValue(1);
      setTrainMoving(false);
      return undefined;
    }
    intro.setValue(0);
    setTrainMoving(true);
    const animation = Animated.timing(intro, {
      duration: INTRO_MS,
      easing: Easing.linear,
      toValue: 1,
      useNativeDriver: true,
    });
    animation.start();
    // The wheels and smoke stop once the train has pulled into the station.
    const stop = setTimeout(() => setTrainMoving(false), INTRO_MS * 0.6);
    return () => {
      animation.stop();
      clearTimeout(stop);
    };
  }, [intro, reduceMotion]);

  const puzzle = useMemo(() => getPuzzleById(puzzleId), [puzzleId]);
  const ticketRef = useRef<View>(null);
  const share: DailyShare = {
    date,
    days: summary.days,
    durationMs,
    language,
    streak: summary.currentStreak,
  };

  return (
    <View style={screenStyles.root}>
      <ShareTicket {...share} grid={puzzle ?? null} ref={ticketRef} />
      <ScreenHeader
        backLabel={t(language, 'backToMenu')}
        onBack={() => navigation.popToTop()}
        title={t(language, 'dailyPuzzle')}
      />
      <ScrollView showsVerticalScrollIndicator={false}>
        <SafeAreaView edges={['bottom']} style={screenStyles.content}>
          <View style={screenStyles.column}>
            <Card style={styles.card}>
              <View style={styles.stationFrame}>
                <StationScene
                  intro={intro}
                  language={language}
                  look={getEquippedLook(progress.progress)}
                  moving={trainMoving}
                  zoneIndex={zoneIndex}
                />
              </View>
              <Text style={styles.resultTitle}>{t(language, 'resultTitle')}</Text>
              <ArrivalTicket
                bestTimeMs={otherDaysBest}
                date={date}
                durationMs={durationMs}
                intro={intro}
                isNewRecord={isNewRecord}
                language={language}
                stampColor={zone.banner}
              />
            </Card>

            <Card style={styles.card}>
              <View style={styles.weekHeader}>
                <Text style={styles.cardLabel}>{t(language, 'lastSevenDays')}</Text>
                <View
                  accessible
                  accessibilityLabel={`${t(language, 'streak')} ${summary.currentStreak} ${t(
                    language,
                    summary.currentStreak === 1 ? 'day' : 'days',
                  )}`}
                  style={styles.streakChip}
                >
                  <Icon color={c.statusDraft} name="flame" size={20} />
                  <View>
                    <Text style={styles.streakLabel}>{t(language, 'streak')}</Text>
                    <View style={styles.streakValueRow}>
                      <Text style={styles.streakValue}>{summary.currentStreak}</Text>
                      <Text style={styles.streakUnit}>
                        {t(language, summary.currentStreak === 1 ? 'day' : 'days')}
                      </Text>
                    </View>
                  </View>
                </View>
              </View>
              <WeekTickets
                days={summary.days}
                intro={intro}
                language={language}
                todayStampColor={zone.banner}
              />
            </Card>

            {progress.storageError ? (
              <Text style={screenStyles.warning}>
                {translateStorageError(progress.storageError, language)}
              </Text>
            ) : null}

            <View style={styles.actions}>
              <GameButton label={t(language, 'shareMyTime')} onPress={() => void shareDailyResult(share, ticketRef)} />
              <View style={styles.secondaryActions}>
                <View style={styles.secondaryAction}>
                  <GameButton
                    label={t(language, 'replay')}
                    onPress={() =>
                      // Only today's puzzle is played as the daily one; an earlier day is replayed
                      // from the archive, apart from the game of the day.
                      navigation.replace('Game', {
                        mode: date === getLocalDateKey() ? 'daily' : 'archive',
                        puzzleId,
                        date,
                      })
                    }
                    variant="secondary"
                  />
                </View>
                <View style={styles.secondaryAction}>
                  <GameButton
                    accessibilityLabel={t(language, 'backToMenu')}
                    label={t(language, 'menu')}
                    onPress={() => navigation.popToTop()}
                    variant="secondary"
                  />
                </View>
              </View>
            </View>
          </View>
        </SafeAreaView>
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  card: {
    maxWidth: '100%',
    padding: 16,
  },
  stationFrame: {
    borderRadius: theme.radius.md,
    overflow: 'hidden',
  },
  resultTitle: {
    color: c.text,
    fontFamily: fonts.bold,
    fontSize: 24,
    textAlign: 'center',
  },
  station: {
    height: STATION_HEIGHT,
  },
  stationSign: {
    alignItems: 'center',
    left: 14,
    position: 'absolute',
    top: STATION_HORIZON - 62,
    width: 104,
  },
  stationPost: {
    backgroundColor: c.trainIron,
    height: 84,
    position: 'absolute',
    top: 12,
    width: 4,
  },
  stationBoard: {
    alignItems: 'center',
    borderRadius: 6,
    justifyContent: 'center',
    minHeight: 38,
    paddingHorizontal: 8,
    paddingVertical: 5,
    width: '100%',
  },
  stationBoardText: {
    color: c.white,
    fontFamily: fonts.semibold,
    fontSize: 14,
    lineHeight: 17,
    textAlign: 'center',
  },
  stationTrain: {
    position: 'absolute',
    right: 8,
  },
  ticket: {
    flexDirection: 'row',
    height: TICKET_HEIGHT,
  },
  ticketMain: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  ticketLabel: {
    color: c.outline,
    fontFamily: fonts.semibold,
    fontSize: 15,
  },
  ticketCaption: {
    color: c.outline,
    fontFamily: fonts.medium,
    fontSize: 13,
    marginTop: 6,
    opacity: 0.65,
  },
  timeValue: {
    color: c.outline,
    fontFamily: fonts.bold,
    fontSize: 44,
    fontVariant: ['tabular-nums'],
    lineHeight: 48,
  },
  recordBadge: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: '#F6E3B6',
    borderRadius: theme.radius.sm,
    flexDirection: 'row',
    gap: 5,
    marginTop: 2,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  recordBadgeText: {
    color: c.outline,
    fontFamily: fonts.semibold,
    fontSize: 14,
  },
  bestLine: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 5,
    marginTop: 2,
  },
  bestLineText: {
    color: c.outline,
    fontFamily: fonts.medium,
    fontSize: 14,
    fontVariant: ['tabular-nums'],
  },
  ticketStub: {
    alignItems: 'center',
    justifyContent: 'center',
    width: TICKET_STUB,
  },
  stampDay: {
    fontFamily: fonts.bold,
    fontSize: 25,
    fontVariant: ['tabular-nums'],
    lineHeight: 27,
  },
  stampMonth: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    letterSpacing: 0.8,
  },
  weekHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  cardLabel: {
    color: c.text,
    fontFamily: fonts.semibold,
    fontSize: 17,
  },
  streakChip: {
    alignItems: 'center',
    backgroundColor: c.statusDraftSoft,
    borderRadius: theme.radius.sm,
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  streakLabel: {
    color: c.textMuted,
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 15,
  },
  streakValueRow: {
    alignItems: 'baseline',
    flexDirection: 'row',
    gap: 4,
  },
  streakValue: {
    color: c.text,
    fontFamily: fonts.bold,
    fontSize: 17,
    fontVariant: ['tabular-nums'],
    lineHeight: 20,
  },
  streakUnit: {
    color: c.text,
    fontFamily: fonts.medium,
    fontSize: 14,
  },
  actions: {
    gap: 10,
  },
  secondaryActions: {
    flexDirection: 'row',
    gap: 10,
  },
  secondaryAction: {
    flex: 1,
  },
}));
