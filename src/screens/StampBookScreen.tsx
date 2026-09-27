import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ReactNode, useState } from 'react';
import {
  LayoutChangeEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { AppLanguage, t } from '../app/locale';
import { RootStackParamList } from '../app/navigation';
import { makeStyles, useColors, useIsDark } from '../app/ThemeProvider';
import { ZONE_THEMES } from '../components/CampaignMap';
import { BackButton, ChunkyFrame } from '../components/GameMenu';
import { InkStamp } from '../components/InkStamp';
import { StarIcon } from '../components/Stars';
import { getLocalDateKey } from '../game/daily';
import { getStamps, getStampTilt, Stamp } from '../game/stampBook';
import { useProgress } from '../state/ProgressProvider';

type Props = NativeStackScreenProps<RootStackParamList, 'StampBook'>;

/** Passport cover, the same by day and by night. */
const PASSPORT_COVER = '#8E2440';
const PASSPORT_COVER_EDGE = '#5E1429';
const COVER_GOLD = '#FFC23C';

/** Cream paper of the pages, a little dimmed at night so it does not glare. */
const PAPER = {
  day: { paper: '#FFF6DE', edge: '#E3CFA2', line: '#F2E4BF', gutter: '#D9C08A' },
  night: { paper: '#E4D6B2', edge: '#8C7A54', line: '#D8C79C', gutter: '#A8915E' },
};

const GOLD_INK = '#B07A00';
const GOLD_TEXT = '#6B4A00';
/** Streak stamps get warmer as they get rarer. */
const STREAK_INKS: Record<number, string> = { 7: '#C8620A', 30: '#A61E2A', 100: '#852E99' };
/** Month postmarks cycle through the zone inks, one per calendar month. */
const MONTH_INKS = ['#1E4FB0', '#0B706E', '#A61E2A', '#852E99', '#C8620A', '#1E7A37'];

const ROUND_SIZE = 108;
const SEAL_SIZE = 116;
const FRAME_WIDTH = 132;
const FRAME_HEIGHT = 90;
const STAMP_BOX = 124;
const PAGE_DEPTH = 7;
const PAGE_HEADER = 36;

const MONTH_NAMES: Record<AppLanguage, { short: readonly string[]; long: readonly string[] }> = {
  fr: {
    short: ['JANV', 'FÉVR', 'MARS', 'AVR', 'MAI', 'JUIN', 'JUIL', 'AOÛT', 'SEPT', 'OCT', 'NOV', 'DÉC'],
    long: [
      'janvier',
      'février',
      'mars',
      'avril',
      'mai',
      'juin',
      'juillet',
      'août',
      'septembre',
      'octobre',
      'novembre',
      'décembre',
    ],
  },
  en: {
    short: ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'],
    long: [
      'January',
      'February',
      'March',
      'April',
      'May',
      'June',
      'July',
      'August',
      'September',
      'October',
      'November',
      'December',
    ],
  },
};

function usePaper() {
  return useIsDark() ? PAPER.night : PAPER.day;
}

function inkFor(stamp: Stamp): string {
  switch (stamp.kind) {
    case 'zone':
      return ZONE_THEMES[stamp.zoneIndex]!.bannerDark;
    case 'zoneGold':
      return GOLD_INK;
    case 'streak':
      return STREAK_INKS[stamp.days] ?? STREAK_INKS[7]!;
    case 'month':
      return MONTH_INKS[(Number(stamp.month.slice(5, 7)) - 1) % MONTH_INKS.length]!;
  }
}

function monthParts(month: string, language: AppLanguage) {
  const index = Number(month.slice(5, 7)) - 1;
  return {
    short: MONTH_NAMES[language].short[index]!,
    long: MONTH_NAMES[language].long[index]!,
    year: month.slice(0, 4),
  };
}

/** Postmark date, such as 14.09.26. */
function shortDate(date: string): string {
  const [year, month, day] = date.split('-');
  return `${day}.${month}.${year!.slice(2)}`;
}

/** What the stamp is, for screen readers and the locked hint. */
function stampTitle(stamp: Stamp, language: AppLanguage): string {
  switch (stamp.kind) {
    case 'zone':
      return `${t(language, stamp.labelKey)}, ${t(language, 'stampZoneDone').toLowerCase()}`;
    case 'zoneGold':
      return `${t(language, stamp.labelKey)}, ${t(language, 'stampGoldDone')}`;
    case 'streak':
      return t(language, stamp.labelKey, stamp.labelValues);
    case 'month': {
      const { long, year } = monthParts(stamp.month, language);
      return `${t(language, 'stampMonthCaption')} : ${long} ${year}`;
    }
  }
}

/** Forked ribbon laid across a stamp, carrying the zone name. */
function StampRibbon({
  fill,
  label,
  stroke,
  textColor,
  textShadow,
  width,
}: {
  fill: string;
  label: string;
  stroke: string;
  textColor: string;
  textShadow?: string;
  width: number;
}) {
  const styles = useStyles();
  const height = 24;
  const fork = 7;
  return (
    <View style={[styles.ribbon, { height, width }]}>
      <Svg height={height} style={StyleSheet.absoluteFill} width={width}>
        <Path
          d={`M1 1 H${width - 1} L${width - 1 - fork} ${height / 2} L${width - 1} ${height - 1} H1 L${1 + fork} ${height / 2} Z`}
          fill={fill}
          stroke={stroke}
          strokeLinejoin="round"
          strokeWidth={2}
        />
      </Svg>
      <Text
        adjustsFontSizeToFit
        numberOfLines={1}
        style={[
          styles.ribbonText,
          { color: textColor },
          textShadow ? { textShadowColor: textShadow, textShadowOffset: { height: 1.5, width: 0 }, textShadowRadius: 0 } : undefined,
        ]}
      >
        {label.toUpperCase()}
      </Text>
    </View>
  );
}

/** An earned stamp, inked slightly askew on the page. */
function InkedStamp({ language, stamp }: { language: AppLanguage; stamp: Stamp }) {
  const styles = useStyles();
  const ink = inkFor(stamp);
  const tilt = getStampTilt(stamp.id);
  const caption = t(language, stamp.captionKey, stamp.labelValues);
  const inkText = { color: ink };
  const placed = {
    transform: [{ translateX: tilt.dx }, { translateY: tilt.dy }, { rotate: `${tilt.angle}deg` }],
  };

  if (stamp.kind === 'zone' || stamp.kind === 'zoneGold') {
    const zone = ZONE_THEMES[stamp.zoneIndex]!;
    const gold = stamp.kind === 'zoneGold';
    const size = gold ? SEAL_SIZE : ROUND_SIZE;
    return (
      <View style={[styles.inked, { height: size, width: size }, placed]}>
        <InkStamp color={ink} ringWidth={gold ? 3 : 3.5} shape={gold ? 'seal' : 'round'} width={size}>
          <View style={[styles.stampColumn, gold ? styles.stampColumnSeal : undefined]}>
            <Text adjustsFontSizeToFit numberOfLines={1} style={[styles.stampCaption, inkText]}>
              {caption}
            </Text>
            {gold ? (
              <View style={styles.starLine}>
                <StarIcon filled size={14} />
                <StarIcon filled size={17} />
                <StarIcon filled size={14} />
              </View>
            ) : (
              <Text style={[styles.stampFooter, inkText]}>{t(language, 'stampZoneDone')}</Text>
            )}
          </View>
        </InkStamp>
        <View pointerEvents="none" style={styles.ribbonSlot}>
          <StampRibbon
            fill={gold ? COVER_GOLD : zone.banner}
            label={t(language, stamp.labelKey)}
            stroke={ink}
            textColor={gold ? GOLD_TEXT : '#FFFFFF'}
            textShadow={gold ? undefined : zone.bannerDark}
            width={size + 18}
          />
        </View>
      </View>
    );
  }

  if (stamp.kind === 'streak') {
    return (
      <View style={[styles.inked, { height: ROUND_SIZE, width: ROUND_SIZE }, placed]}>
        <InkStamp color={ink} ringWidth={3.5} width={ROUND_SIZE}>
          <Text style={[styles.stampCaption, inkText]}>{caption}</Text>
          <Text style={[styles.streakNumber, inkText]}>{stamp.days}</Text>
          <Text style={[styles.stampFooter, inkText]}>{t(language, 'stampStreakUnit')}</Text>
          {stamp.date ? (
            <Text style={[styles.stampDate, inkText]}>{shortDate(stamp.date)}</Text>
          ) : null}
        </InkStamp>
      </View>
    );
  }

  const month = monthParts(stamp.month, language);
  return (
    <View style={[styles.inked, { height: FRAME_HEIGHT, width: FRAME_WIDTH }, placed]}>
      <InkStamp color={ink} height={FRAME_HEIGHT} radius={14} ringWidth={3.5} shape="frame" width={FRAME_WIDTH}>
        <Text adjustsFontSizeToFit numberOfLines={1} style={[styles.stampCaption, inkText]}>
          {caption}
        </Text>
        <View style={styles.monthLine}>
          <Text style={[styles.monthName, inkText]}>{month.short}</Text>
          <Text style={[styles.monthYear, inkText]}>{month.year}</Text>
        </View>
        <Text style={[styles.stampFooter, inkText]}>
          {t(language, stamp.labelKey, stamp.labelValues)}
        </Text>
      </InkStamp>
    </View>
  );
}

/** Empty dashed outline where a stamp will go, printed straight on the page. */
function StampOutline({ language, stamp }: { language: AppLanguage; stamp: Stamp }) {
  const c = useColors();
  const styles = useStyles();
  const faintText = [styles.outlineText, { color: c.outline }];

  if (stamp.kind === 'zone' || stamp.kind === 'zoneGold') {
    const gold = stamp.kind === 'zoneGold';
    return (
      <InkStamp
        color={c.outline}
        faint
        shape={gold ? 'seal' : 'round'}
        style={styles.outline}
        width={gold ? SEAL_SIZE : ROUND_SIZE}
      >
        <Text style={faintText}>{t(language, 'stampZoneCaption', stamp.labelValues)}</Text>
        <Text numberOfLines={2} style={[faintText, styles.outlineName]}>
          {t(language, stamp.labelKey).toUpperCase()}
        </Text>
        {gold ? (
          <View style={styles.starLine}>
            <StarIcon filled={false} size={12} />
            <StarIcon filled={false} size={12} />
            <StarIcon filled={false} size={12} />
          </View>
        ) : null}
      </InkStamp>
    );
  }

  if (stamp.kind === 'streak') {
    return (
      <InkStamp color={c.outline} faint style={styles.outline} width={ROUND_SIZE}>
        <Text style={faintText}>{t(language, stamp.captionKey)}</Text>
        <Text style={[styles.streakNumber, { color: c.outline }]}>{stamp.days}</Text>
        <Text style={faintText}>{t(language, 'stampStreakUnit')}</Text>
      </InkStamp>
    );
  }

  const month = monthParts(stamp.month, language);
  return (
    <InkStamp
      color={c.outline}
      faint
      height={FRAME_HEIGHT}
      radius={14}
      shape="frame"
      style={styles.outline}
      width={FRAME_WIDTH}
    >
      <View style={styles.monthLine}>
        <Text style={[styles.monthName, { color: c.outline }]}>{month.short}</Text>
        <Text style={[styles.monthYear, { color: c.outline }]}>{month.year}</Text>
      </View>
    </InkStamp>
  );
}

function StampCell({ language, stamp }: { language: AppLanguage; stamp: Stamp }) {
  const styles = useStyles();
  const title = stampTitle(stamp, language);
  const hint = t(language, stamp.hintKey, stamp.hintValues);
  const label = stamp.earned
    ? stamp.date
      ? t(language, 'stampEarnedOnA11y', { title, date: stamp.date })
      : t(language, 'stampEarnedA11y', { title })
    : t(language, 'stampLockedA11y', { title, hint });

  return (
    <View accessibilityLabel={label} accessible style={styles.cell} testID={`stamp-${stamp.id}`}>
      <View style={styles.stampBox}>
        {stamp.earned ? (
          <InkedStamp language={language} stamp={stamp} />
        ) : (
          <StampOutline language={language} stamp={stamp} />
        )}
      </View>
      {stamp.earned ? null : (
        <Text numberOfLines={2} style={styles.hint}>
          {hint}
        </Text>
      )}
    </View>
  );
}

/**
 * One page of the book: cream paper with fine guilloché lines, the binding
 * shadow down the left and the edges of the pages below peeking out.
 */
function PassportPage({
  children,
  language,
  number,
  title,
}: {
  children: ReactNode;
  language: AppLanguage;
  number: number;
  title: string;
}) {
  const c = useColors();
  const styles = useStyles();
  const paper = usePaper();
  const [width, setWidth] = useState(0);
  const [height, setHeight] = useState(0);
  const onLayout = (event: LayoutChangeEvent) => {
    setWidth(Math.round(event.nativeEvent.layout.width));
    setHeight(Math.round(event.nativeEvent.layout.height));
  };
  const waves = Math.ceil(height / 18);
  const wave = (y: number, phase: number) => {
    const steps = Math.ceil(width / 22);
    return `M0 ${y} ${Array.from({ length: steps }, (_, index) => {
      const x = (index + 1) * 22;
      const bend = (index + phase) % 2 === 0 ? -4 : 4;
      return `Q${x - 11} ${y + bend} ${x} ${y}`;
    }).join(' ')}`;
  };

  return (
    <View style={[styles.page, { backgroundColor: paper.edge }]}>
      <View style={[styles.pageEdgeLine, { backgroundColor: c.outline }]} />
      <View onLayout={onLayout} style={[styles.pageFace, { backgroundColor: paper.paper }]}>
        {width > 0 && height > 0 ? (
          <Svg height={height} style={StyleSheet.absoluteFill} width={width}>
            <Defs>
              <LinearGradient id="pageGutter" x1="0" x2="1" y1="0" y2="0">
                <Stop offset="0" stopColor={paper.gutter} stopOpacity={0.7} />
                <Stop offset="1" stopColor={paper.gutter} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            {Array.from({ length: waves }, (_, index) => (
              <Path
                d={wave(PAGE_HEADER + 14 + index * 18, index)}
                fill="none"
                key={index}
                stroke={paper.line}
                strokeWidth={1.2}
              />
            ))}
            <Rect fill="url(#pageGutter)" height={height} width={16} />
            <Line
              stroke={paper.edge}
              strokeDasharray="5 5"
              strokeLinecap="round"
              strokeWidth={2}
              x1={18}
              x2={width - 14}
              y1={PAGE_HEADER}
              y2={PAGE_HEADER}
            />
          </Svg>
        ) : null}
        <View style={styles.pageHeader}>
          <Text accessibilityRole="header" numberOfLines={1} style={styles.pageTitle}>
            {title}
          </Text>
          <Text style={styles.pageNumber}>{t(language, 'stampPageNumber', { page: number })}</Text>
        </View>
        <View style={styles.grid}>{children}</View>
      </View>
    </View>
  );
}

/** Burgundy cover with gold lettering and the running count stamped in gold. */
function Cover({ count, language, total }: { count: number; language: AppLanguage; total: number }) {
  const styles = useStyles();
  return (
    <ChunkyFrame
      depth={7}
      edge={PASSPORT_COVER_EDGE}
      face={PASSPORT_COVER}
      pressed={false}
      radius={22}
      style={styles.cover}
    >
      <View
        accessibilityLabel={`${t(language, 'stampBook')}, ${t(language, 'stampBookCount', { count, total })}`}
        accessible
        style={styles.coverInner}
      >
        <InkStamp color={COVER_GOLD} inset={5} ringWidth={3} style={styles.coverStamp} width={70}>
          <Text style={styles.coverCount}>{count}</Text>
          <Text style={styles.coverTotal}>{`/ ${total}`}</Text>
        </InkStamp>
        <View style={styles.coverCopy}>
          <Text adjustsFontSizeToFit numberOfLines={1} style={styles.coverTitle}>
            {t(language, 'stampBook')}
          </Text>
          <Text style={styles.coverSubtitle}>{t(language, 'stampBookCoverSubtitle')}</Text>
        </View>
      </View>
    </ChunkyFrame>
  );
}

/** Small burgundy passport button that opens the book, for other screens' headers. */
export function StampBookButton({ language, onPress }: { language: AppLanguage; onPress: () => void }) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityLabel={t(language, 'stampBookOpen')}
      accessibilityRole="button"
      hitSlop={6}
      onPress={onPress}
    >
      {({ pressed }) => (
        <ChunkyFrame
          depth={5}
          edge={PASSPORT_COVER_EDGE}
          face={PASSPORT_COVER}
          pressed={pressed}
          radius={14}
          style={styles.bookButton}
        >
          <InkStamp color={COVER_GOLD} innerWidth={1} inset={3.5} ringWidth={2} style={styles.bookButtonStamp} width={22} />
          <Text style={styles.bookButtonText}>{t(language, 'stampBookButton')}</Text>
        </ChunkyFrame>
      )}
    </Pressable>
  );
}

export function StampBookScreen({ navigation }: Props) {
  const styles = useStyles();
  const progress = useProgress();
  const language = progress.progress.settings.language;
  const { width } = useWindowDimensions();
  const stamps = getStamps(progress.progress, getLocalDateKey(new Date()));
  const earned = stamps.filter((stamp) => stamp.earned).length;
  const pages = [
    { title: t(language, 'stampPageCampaign'), stamps: stamps.filter(({ kind }) => kind === 'zone' || kind === 'zoneGold') },
    { title: t(language, 'stampPageStreaks'), stamps: stamps.filter(({ kind }) => kind === 'streak') },
    { title: t(language, 'stampPageMonths'), stamps: stamps.filter(({ kind }) => kind === 'month') },
  ];

  return (
    <View style={styles.root}>
      <SafeAreaView edges={['top']} style={styles.hud}>
        <View style={styles.hudRow}>
          <BackButton
            accessibilityLabel={t(language, 'backToMenu')}
            onPress={() => navigation.goBack()}
          />
          <Text accessibilityRole="header" adjustsFontSizeToFit numberOfLines={1} style={styles.hudTitle}>
            {t(language, 'stampBook')}
          </Text>
        </View>
      </SafeAreaView>

      <ScrollView contentContainerStyle={styles.content}>
        <SafeAreaView edges={['bottom']} style={[styles.column, { width: Math.min(430, width - 32) }]}>
          <Cover count={earned} language={language} total={stamps.length} />
          {pages.map((page, index) => (
            <PassportPage key={page.title} language={language} number={index + 1} title={page.title}>
              {page.stamps.map((stamp) => (
                <StampCell key={stamp.id} language={language} stamp={stamp} />
              ))}
            </PassportPage>
          ))}
        </SafeAreaView>
      </ScrollView>
    </View>
  );
}

function outlinedText(color: string) {
  return {
    textShadowColor: color,
    textShadowOffset: { height: 2, width: 0 },
    textShadowRadius: 0,
  } as const;
}

const useStyles = makeStyles((c) => ({
  root: {
    backgroundColor: c.skyMid,
    flex: 1,
  },
  hud: {
    backgroundColor: PASSPORT_COVER,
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
    fontSize: 24,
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
    gap: 16,
  },
  cover: {
    padding: 10,
  },
  coverInner: {
    alignItems: 'center',
    borderColor: COVER_GOLD,
    borderRadius: 14,
    borderWidth: 2,
    flexDirection: 'row',
    gap: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  coverStamp: {
    transform: [{ rotate: '-8deg' }],
  },
  coverCount: {
    ...outlinedText(PASSPORT_COVER_EDGE),
    color: COVER_GOLD,
    fontSize: 22,
    fontVariant: ['tabular-nums'],
    fontWeight: '900',
    lineHeight: 24,
  },
  coverTotal: {
    color: COVER_GOLD,
    fontSize: 10,
    fontVariant: ['tabular-nums'],
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  coverCopy: {
    flex: 1,
    gap: 2,
  },
  coverTitle: {
    ...outlinedText(PASSPORT_COVER_EDGE),
    color: COVER_GOLD,
    fontSize: 21,
    fontWeight: '900',
    letterSpacing: 1.5,
  },
  coverSubtitle: {
    color: COVER_GOLD,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.4,
    opacity: 0.9,
  },
  bookButton: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  bookButtonStamp: {
    transform: [{ rotate: '-10deg' }],
  },
  bookButtonText: {
    ...outlinedText(PASSPORT_COVER_EDGE),
    color: COVER_GOLD,
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  page: {
    borderColor: c.outline,
    borderRadius: 18,
    borderWidth: 3,
    paddingBottom: PAGE_DEPTH,
  },
  // Thin line in the depth edge, so it reads as a stack of pages.
  pageEdgeLine: {
    bottom: 3,
    height: 1.5,
    left: 10,
    opacity: 0.25,
    position: 'absolute',
    right: 10,
  },
  pageFace: {
    borderRadius: 15,
    overflow: 'hidden',
    paddingBottom: 14,
  },
  pageHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    height: PAGE_HEADER,
    justifyContent: 'space-between',
    paddingLeft: 20,
    paddingRight: 14,
  },
  pageTitle: {
    color: c.outline,
    flexShrink: 1,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 1.4,
    opacity: 0.8,
  },
  pageNumber: {
    color: c.outline,
    fontSize: 10,
    fontVariant: ['tabular-nums'],
    fontWeight: '900',
    letterSpacing: 1,
    opacity: 0.5,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingTop: 10,
    rowGap: 10,
  },
  cell: {
    alignItems: 'center',
    width: '50%',
    gap: 4,
  },
  stampBox: {
    alignItems: 'center',
    height: STAMP_BOX,
    justifyContent: 'center',
    width: STAMP_BOX + 12,
  },
  inked: {
    alignItems: 'center',
    justifyContent: 'center',
    opacity: 0.93,
  },
  outline: {
    opacity: 0.35,
  },
  stampColumn: {
    alignItems: 'center',
    alignSelf: 'stretch',
    flex: 1,
    justifyContent: 'space-between',
    paddingBottom: 12,
    paddingTop: 13,
  },
  stampColumnSeal: {
    paddingBottom: 6,
    paddingTop: 9,
  },
  stampCaption: {
    fontSize: 9,
    maxWidth: '100%',
    paddingHorizontal: 4,
    fontWeight: '900',
    letterSpacing: 1.2,
    textAlign: 'center',
  },
  stampFooter: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1,
    textAlign: 'center',
  },
  stampDate: {
    fontSize: 8.5,
    fontVariant: ['tabular-nums'],
    fontWeight: '900',
    letterSpacing: 0.6,
    marginTop: 1,
    opacity: 0.85,
  },
  starLine: {
    alignItems: 'flex-end',
    flexDirection: 'row',
    gap: 1,
  },
  ribbonSlot: {
    alignItems: 'center',
    bottom: 0,
    justifyContent: 'center',
    left: -40,
    position: 'absolute',
    right: -40,
    top: 0,
  },
  ribbon: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 13,
  },
  ribbonText: {
    fontSize: 11.5,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  streakNumber: {
    fontSize: 32,
    fontVariant: ['tabular-nums'],
    fontWeight: '900',
    lineHeight: 34,
  },
  monthLine: {
    alignItems: 'baseline',
    flexDirection: 'row',
    gap: 5,
    marginVertical: 1,
  },
  monthName: {
    fontSize: 24,
    fontWeight: '900',
    letterSpacing: 0.5,
    lineHeight: 27,
  },
  monthYear: {
    fontSize: 13,
    fontVariant: ['tabular-nums'],
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  outlineText: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1,
    textAlign: 'center',
  },
  outlineName: {
    fontSize: 10,
    marginTop: 2,
    paddingHorizontal: 12,
  },
  hint: {
    color: c.outline,
    fontSize: 11,
    fontWeight: '800',
    lineHeight: 14,
    opacity: 0.7,
    paddingHorizontal: 6,
    textAlign: 'center',
  },
}));
