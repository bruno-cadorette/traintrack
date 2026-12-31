import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, G, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { RootStackParamList } from '../app/navigation';
import { AppLanguage, t, translateStorageError } from '../app/locale';
import { DailyShare, shareDailyResult } from '../app/shareDaily';
import { Palette } from '../app/theme';
import { makeStyles, useColors } from '../app/ThemeProvider';
import { ZONE_NAME_KEYS, ZONE_THEMES } from '../components/CampaignMap';
import { CartoonTrain, TRAIN_RAIL_Y, TRAIN_VIEW_HEIGHT, TRAIN_VIEW_WIDTH } from '../components/CartoonTrain';
import { dailySceneryIndex, farLayer, GameBackdrop, SCENERIES } from '../components/GameBackdrop';
import { BackButton, ChunkyCard, GameButton } from '../components/GameMenu';
import { shiftPhase, useLoopProgress, useReduceMotion } from '../components/menuMotion';
import { ShareTicket } from '../components/ShareTicket';
import {
  DateStamp,
  FlameIcon,
  MONTH_SHORT,
  TICKET_CREAM,
  TICKET_NOTCH,
  ticketPath,
  useWidth,
  WeekTickets,
} from '../components/TicketArt';
import { EquippedLook, getEquippedLook } from '../content/cosmetics';
import { getPuzzleById } from '../content/puzzles';
import { getLocalDateKey } from '../game/daily';
import { betterTime, formatDailyTime, getDailyProgressSummary } from '../game/dailyProgress';
import { useProgress } from '../state/ProgressProvider';

type Props = NativeStackScreenProps<RootStackParamList, 'DailySummary'>;

const NIGHT_ZONE = 4;

const STATION_HEIGHT = 188;
const STATION_RAIL_Y = STATION_HEIGHT - 30;
const STATION_HORIZON = STATION_HEIGHT - 58;
const STATION_TRAIN_MAX = 186;

const TICKET_HEIGHT = 144;
const TICKET_STUB = 100;
const TICKET_DEPTH = 5;

/** Whole intro, from the train rolling in to the ticket being stamped. */
const INTRO_MS = 2400;

/** Four-point sparkle that twinkles around the title banner. */
function Sparkle({
  clock,
  offset,
  size,
  style,
}: {
  clock: Animated.Value;
  offset: number;
  size: number;
  style: object;
}) {
  const c = useColors();
  const styles = useStyles();
  const phase = shiftPhase(clock, offset);
  return (
    <Animated.View
      style={[
        styles.sparkle,
        style,
        {
          opacity: phase.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.35, 1, 0.35] }),
          transform: [
            { scale: phase.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.6, 1.1, 0.6] }) },
            { rotate: phase.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '90deg'] }) },
          ],
        },
      ]}
    >
      <Svg height={size} viewBox="0 0 20 20" width={size}>
        <Path
          d="M10 1 L12.4 7.6 L19 10 L12.4 12.4 L10 19 L7.6 12.4 L1 10 L7.6 7.6 Z"
          fill={c.sun}
          stroke={c.outline}
          strokeLinejoin="round"
          strokeWidth={1.8}
        />
      </Svg>
    </Animated.View>
  );
}

/** Folded ribbon banner, same family as the logo ribbon on the home screen. */
function TitleBanner({
  animated,
  color,
  colorDark,
  label,
}: {
  animated: boolean;
  color: string;
  colorDark: string;
  label: string;
}) {
  const c = useColors();
  const styles = useStyles();
  const twinkle = useLoopProgress(1800, animated);
  return (
    <View style={styles.banner}>
      <Svg height={58} style={StyleSheet.absoluteFill} viewBox="0 0 300 58" width={300}>
        <G stroke={c.outline} strokeLinejoin="round" strokeWidth={3}>
          <Path d="M2 18 L40 18 L40 54 L2 54 L14 36 Z" fill={colorDark} />
          <Path d="M298 18 L260 18 L260 54 L298 54 L286 36 Z" fill={colorDark} />
          <Path d="M28 46 L40 54 L40 46 Z M272 46 L260 54 L260 46 Z" fill={c.outline} />
          <Rect fill={color} height={42} rx={4} width={244} x={28} y={4} />
        </G>
        <Rect fill={c.white} height={5} opacity={0.3} rx={2.5} width={224} x={38} y={10} />
      </Svg>
      <Text adjustsFontSizeToFit numberOfLines={1} style={styles.bannerText}>
        {label}
      </Text>
      <Sparkle clock={twinkle} offset={0} size={22} style={{ left: -6, top: -14 }} />
      <Sparkle clock={twinkle} offset={0.35} size={14} style={{ left: 22, top: -20 }} />
      <Sparkle clock={twinkle} offset={0.6} size={20} style={{ right: -4, top: -12 }} />
      <Sparkle clock={twinkle} offset={0.15} size={12} style={{ right: 28, top: -18 }} />
    </View>
  );
}

function Bunting({ colors, width }: { colors: readonly string[]; width: number }) {
  const c = useColors();
  const flags = Math.max(6, Math.round(width / 30));
  const step = width / flags;
  const sag = 16;
  const ropeY = (x: number) => 6 + sag * 4 * (x / width) * (1 - x / width);
  return (
    <G>
      <Path
        d={`M0 6 Q${width / 2} ${6 + sag * 2} ${width} 6`}
        fill="none"
        stroke={c.outline}
        strokeWidth={2}
      />
      {Array.from({ length: flags }, (_, index) => {
        const x0 = index * step + 3;
        const x1 = x0 + step - 6;
        const mid = (x0 + x1) / 2;
        return (
          <Path
            d={`M${x0} ${ropeY(x0)} L${x1} ${ropeY(x1)} L${mid} ${ropeY(mid) + 17} Z`}
            fill={colors[index % colors.length]}
            key={index}
            stroke={c.outline}
            strokeLinejoin="round"
            strokeWidth={2}
          />
        );
      })}
    </G>
  );
}

/** Small illustrated station: the train rolls in under the bunting and stops by the sign. */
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
            <Path d={farLayer(scenery.farShape, width, STATION_HORIZON)} fill={scenery.far} opacity={0.9} />
            <Rect fill={zone.ground} height={STATION_HEIGHT} width={width} y={STATION_HORIZON + 4} />
            <Path d={`M0 ${STATION_HORIZON + 4} H${width}`} stroke={zone.groundEdge} strokeWidth={4} />
            <Rect fill={zone.ballast} height={16} width={width} y={STATION_RAIL_Y - 6} />
            {Array.from({ length: sleepers }, (_, index) => (
              <Rect
                fill={c.sleeper}
                height={9}
                key={index}
                rx={2}
                stroke={c.outline}
                strokeWidth={1.5}
                width={11}
                x={index * 18 + 3}
                y={STATION_RAIL_Y - 1}
              />
            ))}
            <Rect fill={c.rail} height={6} rx={2} stroke={c.outline} strokeWidth={2} width={width + 4} x={-2} y={STATION_RAIL_Y - 4} />
            <Bunting colors={[zone.banner, c.trainGold, c.white, c.trainBlue]} width={width} />
          </Svg>

          <View style={styles.stationSign}>
            <View style={styles.stationPost} />
            <View style={[styles.stationBoard, { backgroundColor: zone.banner }]}>
              <View style={[styles.stationBoardInner, { borderColor: c.white }]}>
                <Text numberOfLines={2} style={styles.stationBoardText}>
                  {t(language, ZONE_NAME_KEYS[zoneIndex]!)}
                </Text>
              </View>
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

function TrophyIcon({ size = 16 }: { size?: number }) {
  const c = useColors();
  return (
    <Svg height={size} viewBox="0 0 32 32" width={size}>
      <G stroke={c.outline} strokeLinejoin="round" strokeWidth={2.8}>
        <Path d="M9 5 H23 V12 C23 17 20 20 16 20 C12 20 9 17 9 12 Z" fill={c.trainGold} />
        <Path d="M9 7 C3 7 4 14 10 15 M23 7 C29 7 28 14 22 15" fill="none" />
        <Rect fill={c.trainGold} height={5} rx={2} width={14} x={9} y={24} />
        <Path d="M16 20 V24" />
      </G>
    </Svg>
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
  const c = useColors();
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
        <Svg height={TICKET_HEIGHT + TICKET_DEPTH} style={StyleSheet.absoluteFill} width={width}>
          <G transform={`translate(1.5 ${TICKET_DEPTH + 1.5})`}>
            <Path d={ticketPath(width - 3, TICKET_HEIGHT - 3, [width - 3 - TICKET_STUB])} fill={c.settingsEdge} stroke={c.outline} strokeWidth={3} />
          </G>
          <G transform="translate(1.5 1.5)">
            <Path d={ticketPath(width - 3, TICKET_HEIGHT - 3, [width - 3 - TICKET_STUB])} fill={TICKET_CREAM} stroke={c.outline} strokeWidth={3} />
            <Line
              stroke={c.settingsEdge}
              strokeDasharray="5 5"
              strokeLinecap="round"
              strokeWidth={2.5}
              x1={width - 3 - TICKET_STUB}
              x2={width - 3 - TICKET_STUB}
              y1={TICKET_NOTCH + 6}
              y2={TICKET_HEIGHT - 3 - TICKET_NOTCH - 6}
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
          <Animated.View style={[styles.recordBadge, { transform: [{ scale: recordScale }, { rotate: '-3deg' }] }]}>
            <TrophyIcon size={14} />
            <Text style={styles.recordBadgeText}>{t(language, 'resultNewRecord')}</Text>
          </Animated.View>
        ) : bestTimeMs !== null ? (
          <View style={styles.bestLine}>
            <TrophyIcon size={14} />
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
  const styles = useStyles();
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
    <View style={styles.root}>
      {zoneIndex === NIGHT_ZONE ? <StatusBar style="light" /> : null}
      <GameBackdrop height={height} width={width} zoneIndex={zoneIndex} />
      <ShareTicket {...share} grid={puzzle ?? null} ref={ticketRef} />
      <SafeAreaView style={styles.safeArea}>
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.topBar}>
            <BackButton
              accessibilityLabel={t(language, 'backToMenu')}
              onPress={() => navigation.popToTop()}
            />
            <View style={[styles.titleRibbon, { backgroundColor: zone.bannerDark }]}>
              <Text numberOfLines={1} style={styles.titleText}>
                {t(language, 'dailyPuzzle')}
              </Text>
            </View>
            <View style={styles.topBarSpacer} />
          </View>

          <View style={styles.hero}>
            <View style={styles.bannerSlot}>
              <TitleBanner
                animated={!reduceMotion}
                color={zone.banner}
                colorDark={zone.bannerDark}
                label={t(language, 'resultTitle')}
              />
            </View>
            <ChunkyCard>
              <View style={styles.stationFrame}>
                <StationScene
                  intro={intro}
                  language={language}
                  look={getEquippedLook(progress.progress)}
                  moving={trainMoving}
                  zoneIndex={zoneIndex}
                />
              </View>
              <ArrivalTicket
                bestTimeMs={otherDaysBest}
                date={date}
                durationMs={durationMs}
                intro={intro}
                isNewRecord={isNewRecord}
                language={language}
                stampColor={zone.bannerDark}
              />
            </ChunkyCard>
          </View>

          <ChunkyCard>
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
                <FlameIcon size={20} />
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
              todayStampColor={zone.bannerDark}
            />
          </ChunkyCard>

          {progress.storageError ? (
            <Text style={styles.storageWarning}>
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
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

function outlinedText(c: Palette) {
  return {
    textShadowColor: c.outline,
    textShadowOffset: { height: 2, width: 0 },
    textShadowRadius: 0,
  } as const;
}

const useStyles = makeStyles((c) => ({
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
    ...outlinedText(c),
    color: c.white,
    fontSize: 17,
    fontWeight: '900',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  hero: {
    alignItems: 'center',
    alignSelf: 'stretch',
    marginTop: 14,
  },
  bannerSlot: {
    marginBottom: -26,
    zIndex: 2,
  },
  banner: {
    alignItems: 'center',
    height: 58,
    justifyContent: 'flex-start',
    paddingHorizontal: 40,
    paddingTop: 8,
    width: 300,
  },
  bannerText: {
    color: c.white,
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: 0.8,
    textShadowColor: c.outline,
    textShadowOffset: { height: 2.5, width: 0 },
    textShadowRadius: 0,
    textTransform: 'uppercase',
  },
  sparkle: {
    position: 'absolute',
  },
  stationFrame: {
    borderColor: c.outline,
    borderRadius: 16,
    borderWidth: 3,
    marginTop: 18,
    overflow: 'hidden',
  },
  station: {
    height: STATION_HEIGHT,
  },
  stationSign: {
    alignItems: 'center',
    left: 12,
    position: 'absolute',
    top: STATION_HORIZON - 72,
    width: 104,
  },
  stationPost: {
    backgroundColor: c.trainIron,
    borderColor: c.outline,
    borderRadius: 3,
    borderWidth: 2,
    height: 96,
    position: 'absolute',
    top: 20,
    width: 8,
  },
  stationBoard: {
    borderColor: c.outline,
    borderRadius: 9,
    borderWidth: 3,
    padding: 3,
    width: '100%',
  },
  stationBoardInner: {
    alignItems: 'center',
    borderRadius: 5,
    borderWidth: 1.5,
    justifyContent: 'center',
    minHeight: 36,
    paddingHorizontal: 4,
    paddingVertical: 3,
  },
  stationBoardText: {
    ...outlinedText(c),
    color: c.white,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.4,
    lineHeight: 15,
    textAlign: 'center',
    textShadowOffset: { height: 1.5, width: 0 },
    textTransform: 'uppercase',
  },
  stationTrain: {
    position: 'absolute',
    right: 6,
  },
  ticket: {
    flexDirection: 'row',
    height: TICKET_HEIGHT + TICKET_DEPTH,
  },
  ticketMain: {
    flex: 1,
    justifyContent: 'center',
    paddingBottom: TICKET_DEPTH + 6,
    paddingLeft: 20,
    paddingRight: 12,
    paddingTop: 6,
  },
  ticketLabel: {
    color: c.outline,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1.2,
    opacity: 0.75,
  },
  ticketCaption: {
    color: c.outline,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.8,
    marginTop: 6,
    opacity: 0.55,
  },
  timeValue: {
    color: c.outline,
    fontSize: 44,
    fontVariant: ['tabular-nums'],
    fontWeight: '900',
    letterSpacing: -0.5,
    lineHeight: 48,
  },
  recordBadge: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: c.trainGold,
    borderColor: c.outline,
    borderRadius: 8,
    borderWidth: 2.5,
    flexDirection: 'row',
    gap: 4,
    marginTop: 2,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  recordBadgeText: {
    color: c.outline,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  bestLine: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 5,
    marginTop: 2,
  },
  bestLineText: {
    color: c.outline,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
    fontWeight: '800',
    opacity: 0.75,
  },
  ticketStub: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: TICKET_DEPTH,
    width: TICKET_STUB,
  },
  stampDay: {
    fontSize: 24,
    fontVariant: ['tabular-nums'],
    fontWeight: '900',
    lineHeight: 26,
  },
  stampMonth: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1,
  },
  weekHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  cardLabel: {
    color: c.text,
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 1,
  },
  streakChip: {
    alignItems: 'center',
    backgroundColor: c.surface,
    borderColor: c.outline,
    borderRadius: 12,
    borderWidth: 2.5,
    flexDirection: 'row',
    gap: 6,
    paddingLeft: 6,
    paddingRight: 10,
    paddingVertical: 3,
  },
  streakLabel: {
    color: c.text,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.6,
    opacity: 0.6,
  },
  streakValueRow: {
    alignItems: 'baseline',
    flexDirection: 'row',
    gap: 3,
  },
  streakValue: {
    color: c.text,
    fontSize: 18,
    fontVariant: ['tabular-nums'],
    fontWeight: '900',
    lineHeight: 20,
  },
  streakUnit: {
    color: c.text,
    fontSize: 12,
    fontWeight: '800',
    opacity: 0.7,
  },
  storageWarning: {
    backgroundColor: c.surface,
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
  secondaryActions: {
    flexDirection: 'row',
    gap: 12,
  },
  secondaryAction: {
    flex: 1,
  },
}));
