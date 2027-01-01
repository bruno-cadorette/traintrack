import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { fonts } from '../app/fonts';
import { theme } from '../app/theme';
import { makeStyles, useColors } from '../app/ThemeProvider';
import { farLayer } from './GameBackdrop';
import { Icon } from './Icon';
import { Surface } from './ui';

/** Colour of the Inferno: the lines of its boards. */
export const HELL_ACCENT = '#B5432F';

const COAL = '#2E272B';
const EMBER = '#F0935A';

function HellBackdropArt({ height, width }: { height: number; width: number }) {
  const horizon = Math.round(height * 0.3);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg height={height} width={width}>
        <Defs>
          <LinearGradient id="hellSky" x1="0" x2="0" y1="0" y2="1">
            <Stop offset="0" stopColor="#33262A" />
            <Stop offset="1" stopColor="#8A4636" />
          </LinearGradient>
          <LinearGradient id="hellGround" x1="0" x2="0" y1="0" y2="1">
            <Stop offset="0" stopColor="#3A2B2D" />
            <Stop offset="1" stopColor="#241D20" />
          </LinearGradient>
        </Defs>
        <Rect fill="url(#hellSky)" height={horizon + 10} width={width} />
        <Path d={farLayer('peaks', width, horizon)} fill="#3A2B2D" />
        <Rect fill="url(#hellGround)" height={height - horizon} width={width} y={horizon} />
      </Svg>
    </View>
  );
}

/** Burnt peaks under a red sky, behind the Inferno's boards. */
export const HellBackdrop = memo(HellBackdropArt);

/** The menu's Inferno button: the one dark card of the menu, by day and by night. */
export function HellMenuButton({
  accessibilityHint,
  accessibilityLabel,
  compact = false,
  disabled,
  onPress,
  subtitle,
  title,
}: {
  accessibilityHint?: string;
  accessibilityLabel: string;
  /** Short phones: a slimmer card. */
  compact?: boolean;
  disabled?: boolean;
  onPress: () => void;
  subtitle: string;
  title: string;
}) {
  const c = useColors();
  const styles = useStyles();
  return (
    <Pressable
      accessibilityHint={accessibilityHint}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      style={disabled ? styles.disabled : undefined}
    >
      {({ pressed }) => (
        <Surface
          border={COAL}
          fill={COAL}
          pressed={pressed}
          radius={theme.radius.lg}
          raised
          style={[styles.face, compact ? styles.faceCompact : undefined]}
        >
          <View style={styles.iconBox}>
            <Icon color={EMBER} name="flame" size={24} />
          </View>
          <View style={styles.copy}>
            <Text adjustsFontSizeToFit numberOfLines={1} style={styles.title}>
              {title}
            </Text>
            <Text numberOfLines={1} style={styles.subtitle}>
              {subtitle}
            </Text>
          </View>
          <Icon color={c.white} name="forward" size={20} />
        </Surface>
      )}
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  disabled: {
    opacity: 0.55,
  },
  face: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 14,
    minHeight: 68,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  faceCompact: {
    minHeight: 58,
    paddingVertical: 6,
  },
  iconBox: {
    alignItems: 'center',
    backgroundColor: 'rgba(240, 147, 90, 0.16)',
    borderRadius: theme.radius.md,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  copy: {
    flex: 1,
    gap: 1,
  },
  title: {
    color: c.white,
    fontFamily: fonts.semibold,
    fontSize: 18,
  },
  subtitle: {
    color: c.white,
    fontFamily: fonts.medium,
    fontSize: 14,
    opacity: 0.72,
  },
}));
