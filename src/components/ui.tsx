import { ReactNode } from 'react';
import { Pressable, StyleProp, Text, View, ViewStyle } from 'react-native';

import { fonts } from '../app/fonts';
import { theme } from '../app/theme';
import { makeStyles, useColors } from '../app/ThemeProvider';
import { Icon, IconName } from './Icon';

/** A flat face with a hairline edge; it dims while pressed. */
export function Surface({
  border,
  children,
  fill,
  pressed = false,
  radius = theme.radius.md,
  raised = false,
  style,
}: {
  border?: string;
  children?: ReactNode;
  fill?: string;
  pressed?: boolean;
  radius?: number;
  /** Casts the soft shadow of a card. */
  raised?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useColors();
  const styles = useStyles();
  return (
    <View
      style={[
        styles.surface,
        raised ? styles.raised : undefined,
        {
          backgroundColor: fill ?? c.surface,
          borderColor: border ?? fill ?? c.border,
          borderRadius: radius,
        },
        style,
        pressed ? styles.pressed : undefined,
      ]}
    >
      {children}
    </View>
  );
}

/** Dialogs and result panels. */
export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const styles = useStyles();
  return (
    <Surface radius={theme.radius.xl} raised style={[styles.card, style]}>
      {children}
    </Surface>
  );
}

type ButtonVariant = 'primary' | 'secondary' | 'danger';

/** Full-width text button. */
export function GameButton({
  accessibilityLabel,
  label,
  onPress,
  variant = 'primary',
}: {
  accessibilityLabel?: string;
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
}) {
  const c = useColors();
  const styles = useStyles();
  const look = {
    primary: { border: c.primary, fill: c.primary, text: c.white },
    secondary: { border: c.borderStrong, fill: c.surface, text: c.text },
    danger: { border: c.danger, fill: c.danger, text: c.white },
  }[variant];
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      onPress={onPress}
    >
      {({ pressed }) => (
        <Surface border={look.border} fill={look.fill} pressed={pressed} style={styles.button}>
          <Text style={[styles.buttonText, { color: look.text }]}>{label}</Text>
        </Surface>
      )}
    </Pressable>
  );
}

/** Square header button holding one icon. */
export function IconButton({
  accessibilityLabel,
  disabled = false,
  icon,
  onPress,
  size = 44,
}: {
  accessibilityLabel: string;
  disabled?: boolean;
  icon: IconName;
  onPress: () => void;
  size?: number;
}) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={6}
      onPress={onPress}
      style={{ width: size }}
    >
      {({ pressed }) => (
        <Surface pressed={pressed} style={[styles.centered, { height: size }]}>
          <Icon name={icon} size={size < 44 ? 20 : 22} />
        </Surface>
      )}
    </Pressable>
  );
}

/** Round tinted badge at the top of dialogs. */
export function Medallion({
  color,
  icon,
  tint,
}: {
  color?: string;
  icon: IconName;
  tint?: string;
}) {
  const c = useColors();
  const styles = useStyles();
  return (
    <View style={[styles.medallion, { backgroundColor: tint ?? c.primarySoft }]}>
      <Icon color={color ?? c.accentText} name={icon} size={28} />
    </View>
  );
}

/** Row of tabs in a sunken track, the chosen one raised. */
export function Tabs<T extends string>({
  onSelect,
  selected,
  tabs,
}: {
  onSelect: (value: T) => void;
  selected: T;
  tabs: readonly { label: string; value: T }[];
}) {
  const styles = useStyles();
  return (
    <View style={styles.tabs}>
      {tabs.map(({ label, value }) => {
        const isSelected = value === selected;
        return (
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: isSelected }}
            key={value}
            onPress={() => onSelect(value)}
            style={[styles.tab, isSelected ? styles.tabSelected : undefined]}
          >
            <Text
              adjustsFontSizeToFit
              numberOfLines={1}
              style={[styles.tabText, isSelected ? styles.tabTextSelected : undefined]}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Slim bar filled to `progress`, from 0 to 1. */
export function ProgressBar({
  color,
  height = 6,
  progress,
  track,
}: {
  color?: string;
  height?: number;
  progress: number;
  track?: string;
}) {
  const c = useColors();
  const styles = useStyles();
  const share = Math.max(0, Math.min(1, progress));
  return (
    <View
      style={[
        styles.bar,
        { backgroundColor: track ?? c.surfaceSunken, borderRadius: height / 2, height },
      ]}
    >
      <View
        style={{
          backgroundColor: color ?? c.primary,
          borderRadius: height / 2,
          height,
          width: `${share * 100}%`,
        }}
      />
    </View>
  );
}

/** Small label saying where something stands, its text and tint in one hue. */
export function StatusPill({ color, label, tint }: { color: string; label: string; tint: string }) {
  const styles = useStyles();
  return (
    <View style={[styles.pill, { backgroundColor: tint }]}>
      <Text numberOfLines={1} style={[styles.pillText, { color }]}>
        {label}
      </Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  surface: {
    borderWidth: 1,
  },
  raised: {
    boxShadow: `0px 1px 2px ${c.shadow}, 0px 6px 18px ${c.shadow}`,
  },
  pressed: {
    opacity: 0.75,
  },
  centered: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    flexShrink: 1,
    gap: 14,
    maxWidth: 420,
    minHeight: 0,
    padding: 20,
    width: '100%',
  },
  button: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 50,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  buttonText: {
    fontFamily: fonts.semibold,
    fontSize: 17,
    textAlign: 'center',
  },
  medallion: {
    alignItems: 'center',
    borderRadius: 28,
    height: 56,
    justifyContent: 'center',
    width: 56,
  },
  tabs: {
    backgroundColor: c.surfaceSunken,
    borderRadius: theme.radius.md,
    flexDirection: 'row',
    padding: 3,
  },
  tab: {
    alignItems: 'center',
    borderRadius: 9,
    flex: 1,
    justifyContent: 'center',
    minHeight: 38,
    paddingHorizontal: 4,
  },
  tabSelected: {
    backgroundColor: c.surface,
    boxShadow: `0px 1px 3px ${c.shadow}`,
  },
  tabText: {
    color: c.textMuted,
    fontFamily: fonts.semibold,
    fontSize: 15,
  },
  tabTextSelected: {
    color: c.text,
  },
  bar: {
    alignSelf: 'stretch',
    overflow: 'hidden',
  },
  pill: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  pillText: {
    fontFamily: fonts.semibold,
    fontSize: 13,
  },
}));
