import { Ref } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, G, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { fonts } from '../app/fonts';
import { t } from '../app/locale';
import { DailyShare } from '../app/shareDaily';
import { theme } from '../app/theme';
import { makeStyles, useColors } from '../app/ThemeProvider';
import { formatDailyTime } from '../game/dailyProgress';
import { ZONE_THEMES } from './CampaignMap';
import { dailySceneryIndex, farLayer, SCENERIES } from './GameBackdrop';
import { Icon } from './Icon';
import {
  DateStamp,
  MONTH_SHORT,
  TICKET_CREAM,
  TICKET_EDGE,
  TICKET_INK,
  TICKET_NOTCH,
  ticketPath,
  WeekTickets,
} from './TicketArt';

/** Size of the picture before it is scaled up for sharing; near square, as chats show best. */
export const SHARE_CARD_WIDTH = 360;
const CARD_HEIGHT = 360;
const CARD_PADDING = 18;
const WEEK_PADDING = 12;

const TICKET_WIDTH = SHARE_CARD_WIDTH - CARD_PADDING * 2;
const TICKET_HEIGHT = 188;
const TICKET_STUB = 104;

/** The conductor's punch, through the stub's top corner. */
const PUNCH_RADIUS = 5.5;
const PUNCH_INSET = 18;

const ROUTE_WIDTH = 58;
const BARCODE_WIDTH = 74;
const BARCODE_HEIGHT = 16;

/**
 * Ticket number printed under the fare: the date, then four digits hashed
 * from it, so a given day always prints the same number.
 */
export function ticketSerial(date: string): string {
  let hash = 0;
  for (const char of date) {
    hash = (hash * 31 + char.charCodeAt(0)) % 9973;
  }
  return `${date.slice(2).replace(/-/g, '')}-${String(hash).padStart(4, '0')}`;
}

/** Bars of the stub's barcode, their widths and gaps read off the serial's digits. */
function barcodeBars(serial: string): { width: number; x: number }[] {
  const digits = serial.replace(/\D/g, '').split('').map(Number);
  const bars: { width: number; x: number }[] = [];
  let x = 0;
  for (let index = 0; ; index += 1) {
    const digit = digits[index % digits.length]!;
    const width = 1 + (digit % 3);
    if (x + width > BARCODE_WIDTH) {
      return bars;
    }
    bars.push({ width, x });
    x += width + 1 + ((digit + index) % 2) * 1.5;
  }
}

/** Closed circle, drawn as a subpath so an even-odd fill cuts it out of the ticket. */
function holePath(cx: number, cy: number, r: number): string {
  return `M${cx - r} ${cy} A${r} ${r} 0 1 0 ${cx + r} ${cy} A${r} ${r} 0 1 0 ${cx - r} ${cy} Z`;
}

/** A few sleepers under two rails, between the departure and the arrival. */
function RouteTrack() {
  const c = useColors();
  return (
    <Svg height={10} width={ROUTE_WIDTH}>
      {Array.from({ length: Math.floor(ROUTE_WIDTH / 7) }, (_, index) => (
        <Rect fill={c.sleeper} height={10} key={index} rx={1} width={3} x={index * 7 + 3} y={0} />
      ))}
      <Line stroke={c.rail} strokeWidth={1.8} x1={0} x2={ROUTE_WIDTH} y1={3} y2={3} />
      <Line stroke={c.rail} strokeWidth={1.8} x1={0} x2={ROUTE_WIDTH} y1={7} y2={7} />
    </Svg>
  );
}

/** The ticket, notched at the tear-off stub and punched through its corner. */
function TicketPaper({ serial }: { serial: string }) {
  const c = useColors();
  const w = TICKET_WIDTH - 1;
  const h = TICKET_HEIGHT - 1;
  const tear = w - TICKET_STUB;
  const outline = `${ticketPath(w, h, [tear])} ${holePath(w - PUNCH_INSET, PUNCH_INSET, PUNCH_RADIUS)}`;
  const barcodeLeft = tear + (TICKET_STUB - BARCODE_WIDTH) / 2;
  const barcodeTop = h - BARCODE_HEIGHT - 16;
  return (
    <Svg height={TICKET_HEIGHT} style={StyleSheet.absoluteFill} width={TICKET_WIDTH}>
      <G transform="translate(0.5 0.5)">
        <Path d={outline} fill={TICKET_CREAM} fillRule="evenodd" stroke={TICKET_EDGE} strokeWidth={1} />
        <Line
          stroke={TICKET_EDGE}
          strokeDasharray="4 4"
          strokeWidth={1.5}
          x1={tear}
          x2={tear}
          y1={TICKET_NOTCH + 5}
          y2={h - TICKET_NOTCH - 5}
        />
        {barcodeBars(serial).map((bar) => (
          <Rect
            fill={c.outline}
            height={BARCODE_HEIGHT}
            key={bar.x}
            width={bar.width}
            x={barcodeLeft + bar.x}
            y={barcodeTop}
          />
        ))}
      </G>
    </Svg>
  );
}

/** The day's sky and skyline behind the ticket, as on the arrival screen. */
function CardBackdrop({ zoneIndex }: { zoneIndex: number }) {
  const scenery = SCENERIES[zoneIndex]!;
  const horizon = CARD_HEIGHT - 90;
  return (
    <Svg height={CARD_HEIGHT} style={StyleSheet.absoluteFill} width={SHARE_CARD_WIDTH}>
      <Defs>
        <LinearGradient id="shareSky" x1="0" x2="0" y1="0" y2="1">
          <Stop offset="0" stopColor={scenery.skyTop} />
          <Stop offset="1" stopColor={scenery.skyBottom} />
        </LinearGradient>
      </Defs>
      <Rect fill="url(#shareSky)" height={CARD_HEIGHT} width={SHARE_CARD_WIDTH} />
      <Path d={farLayer(scenery.farShape, SHARE_CARD_WIDTH, horizon)} fill={scenery.far} />
    </Svg>
  );
}

type ShareTicketProps = DailyShare & {
  /** Size of the day's grid, when the puzzle is known. */
  grid: { columns: number; rows: number } | null;
  /** The picture to capture; the wrapper around it only keeps it off screen. */
  ref?: Ref<View>;
};

/**
 * The daily result as a train ticket, drawn off screen so it can be captured
 * and shared as a picture: fare on the left, the date stamped on the stub,
 * and the week's ticket book below.
 */
export function ShareTicket({ date, days, durationMs, grid, language, ref, streak }: ShareTicketProps) {
  const styles = useStyles();
  const zoneIndex = dailySceneryIndex(date);
  const stampColor = ZONE_THEMES[zoneIndex]!.banner;
  const [, month, day] = date.split('-').map(Number);
  const serial = ticketSerial(date);

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={styles.offscreen}
    >
      <View collapsable={false} ref={ref} style={styles.card} testID="share-ticket">
        <CardBackdrop zoneIndex={zoneIndex} />

        <View style={styles.ticket}>
          <TicketPaper serial={serial} />
          <View style={styles.fare}>
            <View>
              <Text allowFontScaling={false} style={styles.brand}>
                Train <Text style={{ color: stampColor }}>Track</Text>
              </Text>
              <Text allowFontScaling={false} style={styles.fareLabel}>
                {t(language, 'dailyPuzzle')}
              </Text>
            </View>
            <View style={styles.route}>
              <Text allowFontScaling={false} style={styles.caption}>
                {t(language, 'entry')}
              </Text>
              <RouteTrack />
              <Text allowFontScaling={false} style={styles.caption}>
                {t(language, 'exit')}
              </Text>
            </View>
            <View style={styles.fields}>
              <View style={styles.timeField}>
                <Text allowFontScaling={false} style={styles.caption}>
                  {t(language, 'time')}
                </Text>
                <Text adjustsFontSizeToFit allowFontScaling={false} numberOfLines={1} style={styles.timeValue}>
                  {formatDailyTime(durationMs)}
                </Text>
              </View>
              <View style={styles.sideFields}>
                {grid ? (
                  <View>
                    <Text allowFontScaling={false} style={styles.caption}>
                      {t(language, 'shareTicketGrid')}
                    </Text>
                    <Text allowFontScaling={false} style={styles.sideValue}>
                      {`${grid.rows}×${grid.columns}`}
                    </Text>
                  </View>
                ) : null}
                <View>
                  <Text allowFontScaling={false} style={styles.caption}>
                    {t(language, 'shareTicketStreak')}
                  </Text>
                  <View style={styles.streakRow}>
                    <Icon color={TICKET_INK.draft} name="flame" size={16} weight={2.2} />
                    <Text allowFontScaling={false} style={styles.sideValue}>
                      {streak}
                    </Text>
                  </View>
                </View>
              </View>
            </View>
            <Text allowFontScaling={false} style={styles.serial}>
              {t(language, 'shareTicketSerial', { serial })}
            </Text>
          </View>

          <View style={styles.stub}>
            <DateStamp color={stampColor} size="poster" style={styles.stamp}>
              <Text allowFontScaling={false} style={[styles.stampWord, { color: stampColor }]}>
                {t(language, 'shareTicketStamp')}
              </Text>
              <Text allowFontScaling={false} style={[styles.stampDay, { color: stampColor }]}>
                {day}
              </Text>
              <Text allowFontScaling={false} style={[styles.stampMonth, { color: stampColor }]}>
                {MONTH_SHORT[language][month - 1]}
              </Text>
            </DateStamp>
          </View>
        </View>

        <View style={styles.week}>
          <Text allowFontScaling={false} style={styles.weekLabel}>
            {t(language, 'lastSevenDays')}
          </Text>
          <WeekTickets
            days={days}
            language={language}
            testID="share-week-tickets"
            todayStampColor={stampColor}
            width={TICKET_WIDTH - WEEK_PADDING * 2}
          />
        </View>
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  offscreen: {
    left: -(SHARE_CARD_WIDTH + 100),
    position: 'absolute',
    top: 0,
  },
  card: {
    backgroundColor: c.canvas,
    height: CARD_HEIGHT,
    justifyContent: 'space-between',
    overflow: 'hidden',
    padding: CARD_PADDING,
    width: SHARE_CARD_WIDTH,
  },
  ticket: {
    flexDirection: 'row',
    height: TICKET_HEIGHT,
  },
  fare: {
    flex: 1,
    justifyContent: 'space-between',
    paddingBottom: 14,
    paddingLeft: 18,
    paddingRight: 10,
    paddingTop: 14,
  },
  brand: {
    color: c.outline,
    fontFamily: fonts.bold,
    fontSize: 23,
    lineHeight: 26,
  },
  fareLabel: {
    color: c.outline,
    fontFamily: fonts.medium,
    fontSize: 13,
    opacity: 0.75,
  },
  route: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  caption: {
    color: c.outline,
    fontFamily: fonts.medium,
    fontSize: 11,
    lineHeight: 13,
    opacity: 0.65,
  },
  fields: {
    alignItems: 'flex-end',
    flexDirection: 'row',
    gap: 8,
  },
  timeField: {
    flex: 1,
  },
  timeValue: {
    color: c.outline,
    fontFamily: fonts.bold,
    fontSize: 36,
    fontVariant: ['tabular-nums'],
    lineHeight: 40,
  },
  sideFields: {
    gap: 4,
    paddingBottom: 3,
  },
  sideValue: {
    color: c.outline,
    fontFamily: fonts.bold,
    fontSize: 16,
    fontVariant: ['tabular-nums'],
    lineHeight: 19,
  },
  streakRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 3,
  },
  serial: {
    color: c.outline,
    fontFamily: fonts.medium,
    fontSize: 11,
    fontVariant: ['tabular-nums'],
    opacity: 0.65,
  },
  stub: {
    alignItems: 'center',
    paddingTop: 30,
    width: TICKET_STUB,
  },
  stamp: {
    transform: [{ rotate: '-12deg' }],
  },
  stampWord: {
    fontFamily: fonts.bold,
    fontSize: 7,
    letterSpacing: 0.8,
  },
  stampDay: {
    fontFamily: fonts.bold,
    fontSize: 28,
    fontVariant: ['tabular-nums'],
    lineHeight: 30,
  },
  stampMonth: {
    fontFamily: fonts.bold,
    fontSize: 10,
    letterSpacing: 1,
  },
  week: {
    backgroundColor: c.surface,
    borderRadius: theme.radius.md,
    gap: 7,
    paddingBottom: WEEK_PADDING,
    paddingHorizontal: WEEK_PADDING,
    paddingTop: 9,
  },
  weekLabel: {
    color: c.text,
    fontFamily: fonts.semibold,
    fontSize: 14,
  },
}));
