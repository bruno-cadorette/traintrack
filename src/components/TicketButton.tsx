import { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { G, Line, Path } from 'react-native-svg';

import { fonts } from '../app/fonts';
import { makeStyles } from '../app/ThemeProvider';
import { TICKET_CREAM, TICKET_EDGE, ticketPath, useWidth } from './TicketArt';

const HEIGHT = 72;
const NOTCH = 6;
const RADIUS = 12;

/**
 * A paper ticket that plays like a menu button; its tear-off stub on the right
 * holds a stamp.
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
  stubWidth = 44,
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
  const styles = useStyles();
  const [width, onLayout] = useWidth();
  const w = width - 1;
  const h = HEIGHT - 1;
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
      style={({ pressed }) => [
        styles.ticket,
        disabled ? styles.disabled : undefined,
        pressed ? styles.pressed : undefined,
      ]}
    >
      {width > 0 ? (
        <Svg height={HEIGHT} style={StyleSheet.absoluteFill} width={width}>
          <G stroke={TICKET_EDGE} strokeWidth={1} transform="translate(0.5 0.5)">
            <Path d={outline} fill={TICKET_CREAM} />
            <Line strokeDasharray="3 3" x1={tear} x2={tear} y1={NOTCH + 4} y2={h - NOTCH - 4} />
          </G>
        </Svg>
      ) : null}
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
          style={[styles.detail, detailColor ? { color: detailColor } : undefined]}
        >
          {detail}
        </Text>
      </View>
      <View style={[styles.stub, { width: stubWidth }]}>{stub}</View>
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  ticket: {
    flex: 1,
    flexDirection: 'row',
    height: HEIGHT,
  },
  disabled: {
    opacity: 0.55,
  },
  pressed: {
    opacity: 0.75,
  },
  main: {
    flex: 1,
    justifyContent: 'center',
    paddingLeft: 12,
    paddingRight: 2,
  },
  eyebrow: {
    color: c.outline,
    fontFamily: fonts.medium,
    fontSize: 12,
    opacity: 0.7,
  },
  title: {
    color: c.outline,
    fontFamily: fonts.semibold,
    fontSize: 16,
  },
  detail: {
    color: c.outline,
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  stub: {
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
