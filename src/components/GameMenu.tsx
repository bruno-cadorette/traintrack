import { Pressable, PressableProps, Text, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

import { fonts } from '../app/fonts';
import { theme } from '../app/theme';
import { makeStyles, useColors } from '../app/ThemeProvider';
import { Icon, IconName } from './Icon';
import { ProgressBar, StatusPill, Surface } from './ui';

const LOGO_TIES = 12;

/** The name of the game, set over a length of track. */
export function GameLogo({ subtitle }: { subtitle: string }) {
  const c = useColors();
  const styles = useStyles();
  return (
    <View>
      <View accessibilityLabel="Train Track" accessibilityRole="header" accessible>
        <Text style={styles.logo}>Train Track</Text>
        <Svg height={12} viewBox="0 0 168 12" width={168}>
          {Array.from({ length: LOGO_TIES }, (_, index) => (
            <Rect
              fill={c.trainRed}
              height={12}
              key={index}
              rx={1}
              width={4}
              x={index * (164 / (LOGO_TIES - 1))}
            />
          ))}
          <Path d="M0 3.5 H168 M0 8.5 H168" stroke={c.text} strokeWidth={2} />
        </Svg>
      </View>
      <Text style={styles.logoSubtitle}>{subtitle}</Text>
    </View>
  );
}

/** One entry of the row at the foot of the menu: an icon over a short label. */
export function MenuTile({
  accessibilityHint,
  accessibilityLabel,
  icon,
  label,
  onPress,
}: {
  accessibilityHint?: string;
  accessibilityLabel?: string;
  icon: IconName;
  label: string;
  onPress: () => void;
}) {
  const c = useColors();
  const styles = useStyles();
  return (
    <Pressable
      accessibilityHint={accessibilityHint}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.tile, pressed ? styles.pressed : undefined]}
    >
      <Icon color={c.textMuted} name={icon} size={23} />
      <Text adjustsFontSizeToFit numberOfLines={1} style={styles.tileLabel}>
        {label}
      </Text>
    </Pressable>
  );
}

type MenuButtonProps = Pick<
  PressableProps,
  'accessibilityHint' | 'accessibilityLabel' | 'disabled' | 'onPress'
> & {
  badge?: { color: string; label: string; tint: string };
  icon: IconName;
  /** Share of the way through, drawn as a bar under the subtitle. */
  progress?: number;
  subtitle: string;
  title: string;
  /** The main action of the screen is filled; the others are plain cards. */
  variant?: 'primary' | 'plain';
};

export function MenuButton({
  accessibilityHint,
  accessibilityLabel,
  badge,
  disabled,
  icon,
  onPress,
  progress,
  subtitle,
  title,
  variant = 'plain',
}: MenuButtonProps) {
  const c = useColors();
  const styles = useStyles();
  const primary = variant === 'primary';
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
          border={primary ? c.primary : undefined}
          fill={primary ? c.primary : undefined}
          pressed={pressed}
          radius={theme.radius.lg}
          raised
          style={[styles.button, primary ? styles.buttonPrimary : undefined]}
        >
          <View style={[styles.iconBox, primary ? styles.iconBoxPrimary : undefined]}>
            <Icon color={primary ? c.white : c.accentText} name={icon} size={24} />
          </View>
          <View style={styles.copy}>
            <Text
              adjustsFontSizeToFit
              numberOfLines={1}
              style={[styles.title, primary ? styles.titlePrimary : undefined]}
            >
              {title}
            </Text>
            <Text
              numberOfLines={1}
              style={[styles.subtitle, primary ? styles.subtitlePrimary : undefined]}
            >
              {subtitle}
            </Text>
            {progress === undefined ? null : (
              <View style={styles.progress}>
                <ProgressBar
                  color={primary ? c.white : undefined}
                  height={4}
                  progress={progress}
                  track={primary ? 'rgba(255, 255, 255, 0.25)' : undefined}
                />
              </View>
            )}
          </View>
          {badge ? (
            <StatusPill color={badge.color} label={badge.label} tint={badge.tint} />
          ) : (
            <Icon color={primary ? c.white : c.textMuted} name="forward" size={20} />
          )}
        </Surface>
      )}
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  logo: {
    color: c.text,
    fontFamily: fonts.bold,
    fontSize: 36,
    letterSpacing: -0.5,
    lineHeight: 40,
  },
  logoSubtitle: {
    color: c.text,
    fontFamily: fonts.medium,
    fontSize: 15,
    marginTop: 7,
    opacity: 0.75,
  },
  pressed: {
    opacity: 0.6,
  },
  disabled: {
    opacity: 0.55,
  },
  tile: {
    alignItems: 'center',
    flex: 1,
    gap: 4,
    justifyContent: 'center',
    minHeight: 52,
  },
  tileLabel: {
    color: c.textMuted,
    fontFamily: fonts.semibold,
    fontSize: 13,
  },
  button: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 14,
    minHeight: 68,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  buttonPrimary: {
    minHeight: 84,
  },
  iconBox: {
    alignItems: 'center',
    backgroundColor: c.primarySoft,
    borderRadius: theme.radius.md,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  iconBoxPrimary: {
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
  },
  copy: {
    flex: 1,
    gap: 1,
  },
  title: {
    color: c.text,
    fontFamily: fonts.semibold,
    fontSize: 18,
  },
  titlePrimary: {
    color: c.white,
    fontFamily: fonts.bold,
    fontSize: 21,
  },
  subtitle: {
    color: c.textMuted,
    fontFamily: fonts.medium,
    fontSize: 14,
  },
  subtitlePrimary: {
    color: c.white,
    opacity: 0.88,
  },
  progress: {
    marginTop: 6,
  },
}));
