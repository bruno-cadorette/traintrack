import { ComponentProps, PropsWithChildren, useRef, useState } from 'react';
import { Animated, Easing, LayoutChangeEvent, StyleSheet, Text, View } from 'react-native';
import Svg, { G, Line, Path } from 'react-native-svg';

import { AppLanguage, t } from '../app/locale';
import { makeStyles, useColors } from '../app/ThemeProvider';
import { DailyProgressDay } from '../game/dailyProgress';

/** Paper of every ticket, the same by day and by night. */
export const TICKET_CREAM = '#FFF6DE';
export const TICKET_NOTCH = 11;
export const TICKET_RADIUS = 16;

const STUB_HEIGHT = 70;
const STUB_DEPTH = 4;
const STUB_GAP = 6;
const STUB_RADIUS = 8;
const STUB_NOTCH = 5;
const STUB_STAMP_ANGLES = [-12, 7, -5, 10, -8, 4, -10];

/** Outer ring, dashed inner ring and their strokes, per stamp size. */
const STAMP_SIZES = {
  small: { inner: 26, innerRing: 1, ring: 2.5, size: 34 },
  large: { inner: 58, innerRing: 1.5, ring: 3, size: 72 },
  poster: { inner: 72, innerRing: 1.5, ring: 3.5, size: 88 },
} as const;

export const WEEKDAY_LABELS: Record<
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

export const MONTH_SHORT: Record<AppLanguage, readonly string[]> = {
  fr: ['JANV', 'FÉVR', 'MARS', 'AVR', 'MAI', 'JUIN', 'JUIL', 'AOÛT', 'SEPT', 'OCT', 'NOV', 'DÉC'],
  en: ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'],
};

export function useWidth(): [number, (event: LayoutChangeEvent) => void] {
  const [width, setWidth] = useState(0);
  return [width, (event) => setWidth(Math.round(event.nativeEvent.layout.width))];
}

/**
 * Outline of a ticket strip: a rounded rectangle notched top and bottom at
 * every perforation, so a strip of several tickets reads as not yet torn apart.
 */
export function ticketPath(
  width: number,
  height: number,
  perforations: readonly number[],
  radius = TICKET_RADIUS,
  notch = TICKET_NOTCH,
): string {
  const r = radius;
  const n = notch;
  return [
    `M${r} 0`,
    ...perforations.map((x) => `H${x - n} A${n} ${n} 0 0 0 ${x + n} 0`),
    `H${width - r}`,
    `Q${width} 0 ${width} ${r}`,
    `V${height - r}`,
    `Q${width} ${height} ${width - r} ${height}`,
    ...[...perforations].reverse().map((x) => `H${x + n} A${n} ${n} 0 0 0 ${x - n} ${height}`),
    `H${r}`,
    `Q0 ${height} 0 ${height - r}`,
    `V${r}`,
    `Q0 0 ${r} 0`,
    'Z',
  ].join(' ');
}

export function FlameIcon({ size = 22 }: { size?: number }) {
  const c = useColors();
  return (
    <Svg height={size} viewBox="0 0 32 32" width={size}>
      <G stroke={c.outline} strokeLinejoin="round" strokeWidth={2.5}>
        <Path
          d="M16 3 C19 9 26 12 26 20 A10 10 0 0 1 6 20 C6 15 9 12 11 10 C11 14 13 16 15 16 C13 11 14 6 16 3 Z"
          fill={c.campaignFace}
        />
        <Path d="M16 17 C18 20 20 21 20 24 A4 4 0 0 1 12 24 C12 21 14 20 16 17 Z" fill={c.trainGold} strokeWidth={2} />
      </G>
    </Svg>
  );
}

/** Rubber date stamp: a solid ring around a dashed one, inked in a single colour. */
export function DateStamp({
  children,
  color,
  size,
  style,
}: PropsWithChildren<{
  color: string;
  size: keyof typeof STAMP_SIZES;
  style?: ComponentProps<typeof Animated.View>['style'];
}>) {
  const styles = useStyles();
  const stamp = STAMP_SIZES[size];
  return (
    <Animated.View
      style={[
        styles.stamp,
        {
          borderColor: color,
          borderRadius: stamp.size / 2,
          borderWidth: stamp.ring,
          height: stamp.size,
          width: stamp.size,
        },
        style,
      ]}
    >
      <View
        style={[
          styles.stampInner,
          {
            borderColor: color,
            borderRadius: stamp.inner / 2,
            borderWidth: stamp.innerRing,
            height: stamp.inner,
            width: stamp.inner,
          },
        ]}
      >
        {children}
      </View>
    </Animated.View>
  );
}

/** Consecutive solved days stay attached as one strip; each missed day is a loose blank ticket. */
function groupTicketStrips(days: readonly DailyProgressDay[]): DailyProgressDay[][] {
  const strips: DailyProgressDay[][] = [];
  days.forEach((day, index) => {
    const previous = days[index - 1];
    if (previous?.status === 'completed' && day.status === 'completed') {
      strips[strips.length - 1]!.push(day);
    } else {
      strips.push([day]);
    }
  });
  return strips;
}

/**
 * The last seven days as a book of little tickets, stamped with the date when
 * the puzzle was solved. The current streak is the strip still in one piece.
 * Without `intro`, today's stamp is already inked; with a fixed `width`, the
 * book draws at once instead of waiting for its layout.
 */
export function WeekTickets({
  days,
  intro,
  language,
  testID = 'week-tickets',
  todayStampColor,
  width: fixedWidth,
}: {
  days: readonly DailyProgressDay[];
  intro?: Animated.Value;
  language: AppLanguage;
  testID?: string;
  todayStampColor: string;
  width?: number;
}) {
  const c = useColors();
  const styles = useStyles();
  const [measuredWidth, onLayout] = useWidth();
  const settled = useRef(new Animated.Value(1)).current;
  const clock = intro ?? settled;
  const width = fixedWidth ?? measuredWidth;
  const strips = groupTicketStrips(days);
  const stubWidth = (width - STUB_GAP * (strips.length - 1)) / days.length;
  const todayScale = clock.interpolate({
    easing: Easing.out(Easing.back(2.2)),
    extrapolate: 'clamp',
    inputRange: [0.86, 1],
    outputRange: [2.2, 1],
  });
  const todayOpacity = clock.interpolate({
    extrapolate: 'clamp',
    inputRange: [0.86, 0.9],
    outputRange: [0, 1],
  });

  let x = 0;
  const placed = strips.map((strip) => {
    const left = x;
    x += strip.length * stubWidth + STUB_GAP;
    return { left, strip, width: strip.length * stubWidth };
  });

  return (
    <View
      onLayout={fixedWidth === undefined ? onLayout : undefined}
      style={[styles.weekTickets, fixedWidth === undefined ? undefined : { width: fixedWidth }]}
      testID={testID}
    >
      {width > 0 ? (
        <>
          <Svg height={STUB_HEIGHT + STUB_DEPTH} style={StyleSheet.absoluteFill} width={width}>
            {placed.map(({ left, strip, width: stripWidth }) => {
              const solved = strip[0]!.status === 'completed';
              const w = stripWidth - 3;
              const h = STUB_HEIGHT - 3;
              const perforations = strip.slice(1).map((_, index) => (index + 1) * stubWidth);
              const outline = ticketPath(w, h, perforations, STUB_RADIUS, STUB_NOTCH);
              return (
                <G key={strip[0]!.date} opacity={solved ? 1 : 0.55}>
                  <G transform={`translate(${left + 1.5} ${STUB_DEPTH + 1.5})`}>
                    <Path d={outline} fill={c.settingsEdge} stroke={c.outline} strokeWidth={2.5} />
                  </G>
                  <G transform={`translate(${left + 1.5} 1.5)`}>
                    <Path
                      d={outline}
                      fill={solved ? TICKET_CREAM : c.white}
                      stroke={c.outline}
                      strokeDasharray={solved ? undefined : '5 4'}
                      strokeWidth={2.5}
                    />
                    {perforations.map((px) => (
                      <Line
                        key={px}
                        stroke={c.settingsEdge}
                        strokeDasharray="3 4"
                        strokeLinecap="round"
                        strokeWidth={2}
                        x1={px}
                        x2={px}
                        y1={STUB_NOTCH + 5}
                        y2={h - STUB_NOTCH - 5}
                      />
                    ))}
                  </G>
                </G>
              );
            })}
          </Svg>

          {placed.flatMap(({ left, strip }) =>
            strip.map((day, offset) => {
              const index = days.indexOf(day);
              const completed = day.status === 'completed';
              const statusLabel = completed
                ? t(language, 'completed')
                : day.status === 'missed'
                  ? t(language, 'dailyMissed')
                  : t(language, 'toPlay');
              const stampColor = day.isToday ? todayStampColor : c.statusDone;
              return (
                <View
                  accessible
                  accessibilityLabel={t(language, 'dailyDayAccessibility', {
                    weekday: WEEKDAY_LABELS[language].long[day.weekdayIndex],
                    date: day.date,
                    status: statusLabel,
                  })}
                  key={day.date}
                  style={[styles.stub, { left: left + offset * stubWidth, width: stubWidth }]}
                >
                  <Text
                    style={[
                      styles.stubWeekday,
                      completed ? undefined : styles.stubMuted,
                      day.isToday ? { color: todayStampColor, opacity: 1 } : undefined,
                    ]}
                  >
                    {WEEKDAY_LABELS[language].short[day.weekdayIndex]!.toUpperCase()}
                  </Text>
                  {completed ? (
                    <DateStamp
                      color={stampColor}
                      size="small"
                      style={{
                        opacity: day.isToday ? todayOpacity : 1,
                        transform: [
                          ...(day.isToday ? [{ scale: todayScale }] : []),
                          { rotate: `${STUB_STAMP_ANGLES[index % STUB_STAMP_ANGLES.length]}deg` },
                        ],
                      }}
                    >
                      <Text style={[styles.stubStampText, { color: stampColor }]}>
                        {day.date.slice(-2)}
                      </Text>
                    </DateStamp>
                  ) : (
                    <Text style={[styles.stubBlankDate, styles.stubMuted]}>{day.date.slice(-2)}</Text>
                  )}
                </View>
              );
            }),
          )}
        </>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  stamp: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  stampInner: {
    alignItems: 'center',
    borderStyle: 'dashed',
    justifyContent: 'center',
  },
  weekTickets: {
    height: STUB_HEIGHT + STUB_DEPTH,
  },
  stub: {
    alignItems: 'center',
    bottom: STUB_DEPTH,
    gap: 3,
    paddingTop: 8,
    position: 'absolute',
    top: 0,
  },
  stubWeekday: {
    color: c.outline,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.6,
    opacity: 0.7,
  },
  stubMuted: {
    opacity: 0.45,
  },
  stubStampText: {
    fontSize: 13,
    fontVariant: ['tabular-nums'],
    fontWeight: '900',
  },
  stubBlankDate: {
    color: c.outline,
    fontSize: 15,
    fontVariant: ['tabular-nums'],
    fontWeight: '900',
    marginTop: 8,
  },
}));
