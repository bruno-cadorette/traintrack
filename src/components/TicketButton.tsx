import { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { G, Line, Path } from 'react-native-svg';

import { makeStyles, useColors } from '../app/ThemeProvider';
import { TICKET_CREAM, ticketPath, useWidth } from './TicketArt';

const HEIGHT = 66;
const DEPTH = 5;
const NOTCH = 7;
const RADIUS = 12;

/**
 * A cream ticket that plays like a menu button: it sinks when pressed, and its
 * tear-off stub on the right holds a stamp.
 */
export function TicketButton({
  accessibilityHint,
  accessibilityLabel,
  detail,
  detailColor,
  disabled,
  eyebrow,
  onPress,
  stub,
  stubWidth = 34,
  title,
}: {
  accessibilityHint?: string;
  accessibilityLabel: string;
  detail: string;
  detailColor?: string;
  disabled?: boolean;
  eyebrow: string;
  onPress: () => void;
  stub: ReactNode;
  stubWidth?: number;
  title: string;
}) {
  const c = useColors();
  const styles = useStyles();
  const [width, onLayout] = useWidth();
  const w = width - 3;
  const h = HEIGHT - 3;
  const tear = w - stubWidth;
  const outline = width > 0 ? ticketPath(w, h, [tear], RADIUS, NOTCH) : '';

  return (
    <Pressable
      accessibilityHint={accessibilityHint}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      onLayout={onLayout}
      onPress={onPress}
      style={[styles.ticket, disabled ? styles.disabled : undefined]}
    >
      {({ pressed }) => {
        const sunk = pressed ? DEPTH - 2 : 0;
        return (
          <>
            {width > 0 ? (
              <Svg height={HEIGHT + DEPTH} style={StyleSheet.absoluteFill} width={width}>
                <G transform={`translate(1.5 ${DEPTH + 1.5})`}>
                  <Path d={outline} fill={c.settingsEdge} stroke={c.outline} strokeWidth={3} />
                </G>
                <G transform={`translate(1.5 ${1.5 + sunk})`}>
                  <Path d={outline} fill={TICKET_CREAM} stroke={c.outline} strokeWidth={3} />
                  <Line
                    stroke={c.settingsEdge}
                    strokeDasharray="4 4"
                    strokeLinecap="round"
                    strokeWidth={2}
                    x1={tear}
                    x2={tear}
                    y1={NOTCH + 5}
                    y2={h - NOTCH - 5}
                  />
                </G>
              </Svg>
            ) : null}
            <View style={[styles.body, { marginTop: sunk }]}>
              <View style={styles.main}>
                <Text adjustsFontSizeToFit numberOfLines={1} style={styles.eyebrow}>
                  {eyebrow}
                </Text>
                <Text adjustsFontSizeToFit numberOfLines={1} style={styles.title}>
                  {title}
                </Text>
                <Text
                  adjustsFontSizeToFit
                  numberOfLines={1}
                  style={[styles.detail, detailColor ? { color: detailColor, opacity: 1 } : undefined]}
                >
                  {detail}
                </Text>
              </View>
              <View style={[styles.stub, { width: stubWidth }]}>{stub}</View>
            </View>
          </>
        );
      }}
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  ticket: {
    flex: 1,
    height: HEIGHT + DEPTH,
  },
  disabled: {
    opacity: 0.55,
  },
  body: {
    flexDirection: 'row',
    height: HEIGHT,
  },
  main: {
    flex: 1,
    justifyContent: 'center',
    paddingLeft: 10,
    paddingRight: 2,
  },
  eyebrow: {
    color: c.outline,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1,
    opacity: 0.6,
  },
  title: {
    color: c.outline,
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: 0.2,
  },
  detail: {
    color: c.outline,
    fontSize: 11,
    fontWeight: '800',
    opacity: 0.75,
  },
  stub: {
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
