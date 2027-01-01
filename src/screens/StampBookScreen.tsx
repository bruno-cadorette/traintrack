import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ReactNode, useState } from 'react';
import {
  LayoutChangeEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Line, Path } from 'react-native-svg';

import { fonts } from '../app/fonts';
import { AppLanguage, t } from '../app/locale';
import { RootStackParamList } from '../app/navigation';
import { theme } from '../app/theme';
import { makeStyles, useColors, useIsDark } from '../app/ThemeProvider';
import { ZONE_THEMES } from '../components/CampaignMap';
import { InkStamp } from '../components/InkStamp';
import { ScreenHeader, useScreenStyles } from '../components/Screen';
import { StarIcon } from '../components/Stars';
import { Surface } from '../components/ui';
import { getLocalDateKey } from '../game/daily';
import { getStamps, getStampTilt, Stamp } from '../game/stampBook';
import { useProgress } from '../state/ProgressProvider';

type Props = NativeStackScreenProps<RootStackParamList, 'StampBook'>;

/** Passport cover, the same by day and by night. */
const PASSPORT_COVER = '#27435A';
const COVER_GOLD = '#D9B26A';

/** Paper of the pages, a little dimmed at night so it does not glare. */
const PAPER = {
  day: { paper: '#FBF6EA', edge: '#DDD2BA', line: '#F1E9D6' },
  night: { paper: '#DED5C0', edge: '#8C8370', line: '#D3C9B1' },
};

const GOLD_INK = '#946A12';
const GOLD_TEXT = '#4E380A';
/** Streak stamps get warmer as they get rarer. */
const STREAK_INKS: Record<number, string> = { 7: '#A8591A', 30: '#9A2F35', 100: '#6B3F7C' };
/** Month postmarks cycle through the zone inks, one per calendar month. */
const MONTH_INKS = ['#2F5480', '#1F6663', '#9A2F35', '#6B3F7C', '#A8591A', '#2F6B45'];

const ROUND_SIZE = 108;
const SEAL_SIZE = 116;
const FRAME_WIDTH = 132;
const FRAME_HEIGHT = 90;
const STAMP_BOX = 124;
const PAGE_HEADER = 44;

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
      return ZONE_THEMES[stamp.zoneIndex]!.banner;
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
  width,
}: {
  fill: string;
  label: string;
  stroke: string;
  textColor: string;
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
          strokeWidth={1.2}
        />
      </Svg>
      <Text
        adjustsFontSizeToFit
        numberOfLines={1}
        style={[styles.ribbonText, { color: textColor }]}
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
        <InkStamp color={ink} ringWidth={gold ? 2 : 2.4} shape={gold ? 'seal' : 'round'} width={size}>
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
            width={size + 18}
          />
        </View>
      </View>
    );
  }

  if (stamp.kind === 'streak') {
    return (
      <View style={[styles.inked, { height: ROUND_SIZE, width: ROUND_SIZE }, placed]}>
        <InkStamp color={ink} ringWidth={2.4} width={ROUND_SIZE}>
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
      <InkStamp color={ink} height={FRAME_HEIGHT} radius={14} ringWidth={2.4} shape="frame" width={FRAME_WIDTH}>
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
 * One page of the book: paper with fine guilloché lines under a ruled title.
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
    <View
      onLayout={onLayout}
      style={[styles.page, { backgroundColor: paper.paper, borderColor: paper.edge }]}
    >
      {width > 0 && height > 0 ? (
        <Svg height={height} style={StyleSheet.absoluteFill} width={width}>
          {Array.from({ length: waves }, (_, index) => (
            <Path
              d={wave(PAGE_HEADER + 14 + index * 18, index)}
              fill="none"
              key={index}
              stroke={paper.line}
              strokeWidth={1}
            />
          ))}
          <Line
            stroke={paper.edge}
            strokeWidth={1}
            x1={16}
            x2={width - 16}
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
  );
}

/** Navy cover with gold lettering and the running count stamped in gold. */
function Cover({ count, language, total }: { count: number; language: AppLanguage; total: number }) {
  const styles = useStyles();
  return (
    <Surface fill={PASSPORT_COVER} radius={theme.radius.lg} style={styles.cover}>
      <View
        accessibilityLabel={`${t(language, 'stampBook')}, ${t(language, 'stampBookCount', { count, total })}`}
        accessible
        style={styles.coverInner}
      >
        <InkStamp color={COVER_GOLD} inset={5} style={styles.coverStamp} width={70}>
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
    </Surface>
  );
}

/** Small passport button that opens the book, for other screens' headers. */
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
        <Surface fill={PASSPORT_COVER} pressed={pressed} style={styles.bookButton}>
          <InkStamp color={COVER_GOLD} inset={3.5} ringWidth={1.5} style={styles.bookButtonStamp} width={22} />
          <Text style={styles.bookButtonText}>{t(language, 'stampBookButton')}</Text>
        </Surface>
      )}
    </Pressable>
  );
}

export function StampBookScreen({ navigation }: Props) {
  const screenStyles = useScreenStyles();
  const progress = useProgress();
  const language = progress.progress.settings.language;
  const stamps = getStamps(progress.progress, getLocalDateKey(new Date()));
  const earned = stamps.filter((stamp) => stamp.earned).length;
  const pages = [
    { title: t(language, 'stampPageCampaign'), stamps: stamps.filter(({ kind }) => kind === 'zone' || kind === 'zoneGold') },
    { title: t(language, 'stampPageStreaks'), stamps: stamps.filter(({ kind }) => kind === 'streak') },
    { title: t(language, 'stampPageMonths'), stamps: stamps.filter(({ kind }) => kind === 'month') },
  ];

  return (
    <View style={screenStyles.root}>
      <ScreenHeader
        backLabel={t(language, 'backToMenu')}
        onBack={() => navigation.goBack()}
        title={t(language, 'stampBook')}
      />

      <ScrollView contentContainerStyle={screenStyles.content}>
        <SafeAreaView edges={['bottom']} style={screenStyles.column}>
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

const useStyles = makeStyles((c) => ({
  cover: {
    padding: 8,
  },
  coverInner: {
    alignItems: 'center',
    borderColor: COVER_GOLD,
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  coverStamp: {
    transform: [{ rotate: '-8deg' }],
  },
  coverCount: {
    color: COVER_GOLD,
    fontFamily: fonts.bold,
    fontSize: 24,
    fontVariant: ['tabular-nums'],
    lineHeight: 26,
  },
  coverTotal: {
    color: COVER_GOLD,
    fontFamily: fonts.semibold,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  coverCopy: {
    flex: 1,
    gap: 2,
  },
  coverTitle: {
    color: COVER_GOLD,
    fontFamily: fonts.bold,
    fontSize: 22,
  },
  coverSubtitle: {
    color: COVER_GOLD,
    fontFamily: fonts.medium,
    fontSize: 15,
  },
  bookButton: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 7,
    minHeight: 44,
    paddingHorizontal: 12,
  },
  bookButtonStamp: {
    transform: [{ rotate: '-10deg' }],
  },
  bookButtonText: {
    color: COVER_GOLD,
    fontFamily: fonts.semibold,
    fontSize: 15,
  },
  page: {
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    overflow: 'hidden',
    paddingBottom: 14,
  },
  pageHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    height: PAGE_HEADER,
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  pageTitle: {
    color: c.outline,
    flexShrink: 1,
    fontFamily: fonts.semibold,
    fontSize: 17,
  },
  pageNumber: {
    color: c.outline,
    fontFamily: fonts.medium,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
    opacity: 0.65,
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
    opacity: 0.42,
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
    fontFamily: fonts.bold,
    fontSize: 11,
    maxWidth: '100%',
    paddingHorizontal: 4,
    letterSpacing: 0.5,
    textAlign: 'center',
  },
  stampFooter: {
    fontFamily: fonts.bold,
    fontSize: 11,
    letterSpacing: 0.5,
    textAlign: 'center',
  },
  stampDate: {
    fontFamily: fonts.bold,
    fontSize: 11,
    fontVariant: ['tabular-nums'],
    letterSpacing: 0.3,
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
    fontFamily: fonts.bold,
    fontSize: 13,
    letterSpacing: 0.3,
  },
  streakNumber: {
    fontFamily: fonts.bold,
    fontSize: 32,
    fontVariant: ['tabular-nums'],
    lineHeight: 34,
  },
  monthLine: {
    alignItems: 'baseline',
    flexDirection: 'row',
    gap: 5,
    marginVertical: 1,
  },
  monthName: {
    fontFamily: fonts.bold,
    fontSize: 24,
    letterSpacing: 0.5,
    lineHeight: 27,
  },
  monthYear: {
    fontFamily: fonts.bold,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
    letterSpacing: 0.3,
  },
  outlineText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    letterSpacing: 0.5,
    textAlign: 'center',
  },
  outlineName: {
    fontFamily: fonts.bold,
    fontSize: 12,
    marginTop: 2,
    paddingHorizontal: 12,
  },
  hint: {
    color: c.outline,
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 16,
    opacity: 0.75,
    paddingHorizontal: 6,
    textAlign: 'center',
  },
}));
