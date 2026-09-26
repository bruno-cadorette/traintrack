import { ReactNode, useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  Platform,
  Pressable,
  PressableProps,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import Svg, {
  Circle,
  Defs,
  G,
  LinearGradient,
  Path,
  Rect,
  Stop,
  Text as SvgText,
} from 'react-native-svg';

import { lightPalette, Palette } from '../app/theme';
import { makeStyles, useColors } from '../app/ThemeProvider';
import { useLoopProgress } from './menuMotion';

const floatEasing = Easing.inOut(Easing.sin);
const LOGO_FONT = Platform.select({
  web: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  default: undefined,
});

function LogoWord({
  fill,
  size,
  text,
  y,
}: {
  fill: string;
  size: number;
  text: string;
  y: number;
}) {
  const c = useColors();
  const shared = {
    fontFamily: LOGO_FONT,
    fontSize: size,
    fontWeight: '900' as const,
    letterSpacing: 2,
    textAnchor: 'middle' as const,
    x: 170,
  };
  return (
    <G>
      <SvgText
        {...shared}
        fill={c.outline}
        stroke={c.outline}
        strokeLinejoin="round"
        strokeWidth={14}
        y={y + 7}
      >
        {text}
      </SvgText>
      <SvgText
        {...shared}
        fill={c.outline}
        stroke={c.outline}
        strokeLinejoin="round"
        strokeWidth={12}
        y={y}
      >
        {text}
      </SvgText>
      <SvgText {...shared} fill={fill} y={y}>
        {text}
      </SvgText>
    </G>
  );
}

/** Chunky outlined title that pops in and floats. */
export function GameLogo({
  animated,
  subtitle,
  width,
}: {
  animated: boolean;
  subtitle: string;
  width: number;
}) {
  const c = useColors();
  const styles = useStyles();
  const entrance = useRef(new Animated.Value(animated ? 0 : 1)).current;
  const float = useLoopProgress(3200, animated, floatEasing);

  useEffect(() => {
    if (!animated) {
      entrance.setValue(1);
      return undefined;
    }
    const animation = Animated.spring(entrance, {
      friction: 5,
      tension: 60,
      toValue: 1,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [animated, entrance]);

  const height = width * (150 / 340);

  return (
    <Animated.View
      accessibilityLabel="Train Track"
      accessibilityRole="header"
      accessible
      style={[
        styles.logo,
        {
          opacity: entrance.interpolate({
            inputRange: [0, 0.4, 1],
            outputRange: [0, 1, 1],
          }),
          transform: [
            {
              translateY: float.interpolate({
                inputRange: [0, 0.5, 1],
                outputRange: [0, -6, 0],
              }),
            },
            {
              scale: entrance.interpolate({
                inputRange: [0, 1],
                outputRange: [0.4, 1],
              }),
            },
            { rotate: '-4deg' },
          ],
        },
      ]}
    >
      <Svg height={height} viewBox="0 0 340 150" width={width}>
        <Defs>
          <LinearGradient id="logoTrain" x1="0" x2="0" y1="0" y2="1">
            <Stop offset="0" stopColor="#FFFFFF" />
            <Stop offset="1" stopColor="#DDF1FF" />
          </LinearGradient>
          <LinearGradient id="logoTrack" x1="0" x2="0" y1="0" y2="1">
            <Stop offset="0" stopColor="#FFE45C" />
            <Stop offset="1" stopColor="#FF9F1C" />
          </LinearGradient>
        </Defs>
        <LogoWord fill="url(#logoTrain)" size={62} text="TRAIN" y={62} />
        <LogoWord fill="url(#logoTrack)" size={70} text="TRACK" y={134} />
      </Svg>
      <View style={styles.ribbon}>
        <Svg height={44} style={StyleSheet.absoluteFill} viewBox="0 0 240 44" width={240}>
          <G stroke={c.outline} strokeLinejoin="round" strokeWidth={3}>
            <Path d="M2 14 L30 14 L30 40 L2 40 L12 27 Z" fill={c.ribbonDark} />
            <Path d="M238 14 L210 14 L210 40 L238 40 L228 27 Z" fill={c.ribbonDark} />
            <Rect fill={c.ribbon} height={30} rx={3} width={196} x={22} y={4} />
          </G>
          <Rect fill={c.white} height={4} opacity={0.3} rx={2} width={180} x={30} y={9} />
        </Svg>
        <Text numberOfLines={1} style={styles.ribbonText}>
          {subtitle}
        </Text>
      </View>
    </Animated.View>
  );
}

export type MenuIconKind = 'campaign' | 'daily' | 'settings' | 'archive' | 'stats' | 'shop';

function gearPath(teeth: number, outer: number, inner: number): string {
  const step = (Math.PI * 2) / teeth;
  const points: string[] = [];
  for (let i = 0; i < teeth; i += 1) {
    const a = i * step;
    const corners = [
      [inner, a - step * 0.32],
      [outer, a - step * 0.18],
      [outer, a + step * 0.18],
      [inner, a + step * 0.32],
    ] as const;
    corners.forEach(([r, angle]) => {
      points.push(`${(16 + Math.cos(angle) * r).toFixed(2)} ${(16 + Math.sin(angle) * r).toFixed(2)}`);
    });
  }
  return `M${points.join(' L')} Z`;
}

const GEAR = gearPath(8, 14, 10.5);

export function MenuIcon({ kind, size = 34 }: { kind: MenuIconKind; size?: number }) {
  const c = useColors();
  return (
    <Svg height={size} viewBox="0 0 32 32" width={size}>
      <G stroke={c.outline} strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5}>
        {kind === 'campaign' ? (
          <>
            <Path d="M8 5 V29" strokeWidth={3.5} />
            <Path d="M9 6 C14 2 18 9 26 5 L26 17 C18 21 14 13 9 17 Z" fill={c.white} />
            <Path d="M14 8.5 L14 14 M19 9.5 L19 15.5" stroke={c.trainRed} strokeWidth={3} />
            <Circle cx={8} cy={4.5} fill={c.trainGold} r={2.8} />
          </>
        ) : null}
        {kind === 'daily' ? (
          <>
            <Rect fill={c.white} height={22} rx={4} width={25} x={3.5} y={6.5} />
            <Path d="M3.5 13 V10.5 A4 4 0 0 1 7.5 6.5 H24.5 A4 4 0 0 1 28.5 10.5 V13 Z" fill={c.trainRed} />
            <Path d="M10 3.5 V9 M22 3.5 V9" strokeWidth={3} />
            <Path
              d="M16 15 L17.7 18.6 L21.6 19 L18.7 21.6 L19.5 25.4 L16 23.4 L12.5 25.4 L13.3 21.6 L10.4 19 L14.3 18.6 Z"
              fill={c.trainGold}
              strokeWidth={2}
            />
          </>
        ) : null}
        {kind === 'archive' ? (
          <>
            <Rect fill={c.cloudShade} height={19} rx={3.5} width={21} x={8.5} y={4.5} />
            <Rect fill={c.white} height={20} rx={4} width={22} x={2.5} y={9} />
            <Path d="M2.5 15 V13 A4 4 0 0 1 6.5 9 H20.5 A4 4 0 0 1 24.5 13 V15 Z" fill={c.dailyFace} />
            <Path d="M9 17.5 A5 5 0 1 1 9.8 23.5" fill="none" strokeWidth={2.2} />
            <Path d="M7 15.8 L9 17.8 L11.2 15.9" fill="none" strokeWidth={2.2} />
            <Path d="M13.5 19.5 V22 L15.5 23" fill="none" strokeWidth={2} />
          </>
        ) : null}
        {kind === 'shop' ? (
          <>
            <Rect fill={c.white} height={15} rx={2} width={22} x={5} y={13} />
            <Rect fill={c.trainBlue} height={9} rx={1.5} strokeWidth={2} width={7} x={12.5} y={19} />
            <Path
              d="M3 12 L6.5 4.5 H25.5 L29 12 Q25.8 15.5 22.5 12 Q19.2 15.5 16 12 Q12.8 15.5 9.5 12 Q6.2 15.5 3 12 Z"
              fill={c.trainRed}
            />
            <Path d="M12 4.5 L10.8 12.5 M20 4.5 L21.2 12.5" stroke={c.white} strokeWidth={2.2} />
          </>
        ) : null}
        {kind === 'stats' ? (
          <>
            <Path d="M3.5 28.5 H28.5" strokeWidth={3} />
            <Rect fill={c.statusDone} height={10} rx={2} width={6} x={5} y={17} />
            <Rect fill={c.trainGold} height={16} rx={2} width={6} x={13} y={11} />
            <Rect fill={c.trainRed} height={22} rx={2} width={6} x={21} y={5} />
          </>
        ) : null}
        {kind === 'settings' ? (
          <>
            <Path d={GEAR} fill={lightPalette.settingsEdge} />
            <Circle cx={16} cy={16} fill={c.white} r={4.5} />
          </>
        ) : null}
      </G>
    </Svg>
  );
}

/** Compact square-ish menu button: an icon over a short label, laid out in rows. */
export function MenuTile({
  accessibilityHint,
  accessibilityLabel,
  edge,
  face,
  icon,
  label,
  onPress,
}: {
  accessibilityHint?: string;
  accessibilityLabel?: string;
  edge: string;
  face: string;
  icon: MenuIconKind;
  label: string;
  onPress: () => void;
}) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityHint={accessibilityHint}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityRole="button"
      onPress={onPress}
      style={styles.tile}
    >
      {({ pressed }) => (
        <ChunkyFrame edge={edge} face={face} pressed={pressed} radius={18} style={styles.tileFace}>
          <View style={[styles.tileMedallion, { backgroundColor: edge }]}>
            <MenuIcon kind={icon} size={24} />
          </View>
          <Text adjustsFontSizeToFit numberOfLines={1} style={styles.tileLabel}>
            {label}
          </Text>
        </ChunkyFrame>
      )}
    </Pressable>
  );
}

/** Raised, outlined 3D slab that sinks when pressed. */
export function ChunkyFrame({
  children,
  depth = 7,
  edge,
  face,
  pressed,
  radius = 22,
  style,
  frameStyle,
}: {
  children: ReactNode;
  depth?: number;
  edge: string;
  face: string;
  pressed: boolean;
  radius?: number;
  style?: StyleProp<ViewStyle>;
  /** Style of the outer edge slab, around the face. */
  frameStyle?: StyleProp<ViewStyle>;
}) {
  const styles = useStyles();
  const sunk = pressed ? depth - 2 : 0;
  return (
    <View
      style={[
        styles.frame,
        {
          backgroundColor: edge,
          borderRadius: radius,
          paddingBottom: depth - sunk,
        },
        frameStyle,
      ]}
    >
      <View
        style={[
          styles.face,
          { backgroundColor: face, borderRadius: radius - 3, marginTop: sunk },
          style,
        ]}
      >
        <View
          pointerEvents="none"
          style={[
            styles.gloss,
            { borderTopLeftRadius: radius - 3, borderTopRightRadius: radius - 3 },
          ]}
        />
        {children}
      </View>
    </View>
  );
}

type MenuButtonProps = Pick<
  PressableProps,
  'accessibilityHint' | 'accessibilityLabel' | 'disabled' | 'onPress'
> & {
  badge?: { color: string; label: string };
  darkText?: boolean;
  edge: string;
  face: string;
  icon: MenuIconKind;
  pulse?: boolean;
  size?: 'large' | 'medium' | 'small';
  subtitle: string;
  title: string;
};

const SIZES = {
  large: { height: 84, icon: 40, medallion: 58, title: 26 },
  medium: { height: 76, icon: 32, medallion: 50, title: 21 },
  small: { height: 62, icon: 28, medallion: 42, title: 18 },
} as const;

export function MenuButton({
  accessibilityHint,
  accessibilityLabel,
  badge,
  darkText = false,
  disabled,
  edge,
  face,
  icon,
  onPress,
  pulse = false,
  size = 'medium',
  subtitle,
  title,
}: MenuButtonProps) {
  const c = useColors();
  const styles = useStyles();
  const dims = SIZES[size];
  const beat = useLoopProgress(1700, pulse && !disabled, floatEasing);
  const textColor = darkText ? c.outline : c.white;

  return (
    <Animated.View
      style={{
        opacity: disabled ? 0.55 : 1,
        transform: [
          {
            scale: beat.interpolate({
              inputRange: [0, 0.5, 1],
              outputRange: [1, 1.03, 1],
            }),
          },
        ],
      }}
    >
      <Pressable
        accessibilityHint={accessibilityHint}
        accessibilityLabel={accessibilityLabel}
        accessibilityRole="button"
        accessibilityState={{ disabled: Boolean(disabled) }}
        disabled={disabled}
        onPress={onPress}
      >
        {({ pressed }) => (
          <ChunkyFrame
            edge={edge}
            face={face}
            pressed={pressed}
            style={[styles.buttonFace, { minHeight: dims.height }]}
          >
            <View
              style={[
                styles.medallion,
                {
                  backgroundColor: edge,
                  borderRadius: dims.medallion / 2,
                  height: dims.medallion,
                  width: dims.medallion,
                },
              ]}
            >
              <MenuIcon kind={icon} size={dims.icon} />
            </View>
            <View style={styles.buttonCopy}>
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                style={[
                  styles.buttonTitle,
                  { color: textColor, fontSize: dims.title },
                  darkText ? undefined : styles.buttonTitleShadow,
                ]}
              >
                {title}
              </Text>
              <Text
                numberOfLines={1}
                style={[styles.buttonSubtitle, { color: textColor }]}
              >
                {subtitle}
              </Text>
            </View>
            <View style={[styles.play, { backgroundColor: darkText ? edge : c.white }]}>
              <Svg height={16} viewBox="0 0 16 16" width={16}>
                <Path d="M5 2.5 L13 8 L5 13.5 Z" fill={darkText ? c.white : face} stroke={c.outline} strokeLinejoin="round" strokeWidth={2} />
              </Svg>
            </View>
          </ChunkyFrame>
        )}
      </Pressable>
      {badge ? (
        <View pointerEvents="none" style={[styles.badge, { backgroundColor: badge.color }]}>
          <Text style={styles.badgeText}>{badge.label}</Text>
        </View>
      ) : null}
    </Animated.View>
  );
}

/** Round white chunky button with a back arrow. */
export function BackButton({
  accessibilityLabel,
  onPress,
  size = 46,
}: {
  accessibilityLabel: string;
  onPress: () => void;
  size?: number;
}) {
  const c = useColors();
  const styles = useStyles();
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      hitSlop={8}
      onPress={onPress}
      style={{ width: size }}
    >
      {({ pressed }) => (
        <ChunkyFrame
          depth={5}
          edge={c.settingsEdge}
          face={c.surface}
          pressed={pressed}
          radius={size / 2}
          style={[styles.backFace, { height: size - 12 }]}
        >
          <Svg height={22} viewBox="0 0 22 22" width={22}>
            <Path
              d="M13.5 4 L6.5 11 L13.5 18"
              fill="none"
              stroke={c.outline}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={4}
            />
          </Svg>
        </ChunkyFrame>
      )}
    </Pressable>
  );
}

/** Round outlined badge, used at the top of cards and dialogs. */
export function Medallion({
  children,
  color,
}: {
  children: ReactNode;
  color?: string;
}) {
  const c = useColors();
  const styles = useStyles();
  return (
    <View style={[styles.roundBadge, { backgroundColor: color ?? c.trainGold }]}>{children}</View>
  );
}

/** Raised, non-interactive card (dialogs, result panels). */
export function ChunkyCard({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useColors();
  const styles = useStyles();
  return (
    <View style={[styles.card, style]}>
      <ChunkyFrame
        depth={8}
        edge={c.settingsEdge}
        face={c.settingsFace}
        frameStyle={styles.cardShrink}
        pressed={false}
        radius={26}
        style={[styles.cardFace, styles.cardShrink]}
      >
        {children}
      </ChunkyFrame>
    </View>
  );
}

type ButtonVariant = 'primary' | 'secondary' | 'danger';

function buttonColors(c: Palette, variant: ButtonVariant) {
  return {
    primary: { edge: c.campaignEdge, face: c.campaignFace, text: c.white },
    secondary: { edge: c.settingsEdge, face: c.surface, text: c.text },
    danger: { edge: c.trainRedDark, face: c.trainRed, text: c.white },
  }[variant];
}

/** Big chunky text button (dialogs, result screens). */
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
  const colors = buttonColors(c, variant);
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      onPress={onPress}
    >
      {({ pressed }) => (
        <ChunkyFrame
          depth={6}
          edge={colors.edge}
          face={colors.face}
          pressed={pressed}
          radius={18}
          style={styles.gameButtonFace}
        >
          <Text
            style={[
              styles.gameButtonText,
              { color: colors.text },
              colors.text === c.white ? styles.gameButtonTextShadow : undefined,
            ]}
          >
            {label}
          </Text>
        </ChunkyFrame>
      )}
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  tile: {
    flex: 1,
  },
  tileFace: {
    alignItems: 'center',
    gap: 4,
    justifyContent: 'center',
    minHeight: 64,
    paddingHorizontal: 4,
    paddingVertical: 6,
  },
  tileMedallion: {
    alignItems: 'center',
    borderColor: c.outline,
    borderRadius: 17,
    borderWidth: 2.5,
    height: 34,
    justifyContent: 'center',
    width: 34,
  },
  tileLabel: {
    color: c.text,
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 0.3,
  },
  backFace: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingRight: 2,
  },
  roundBadge: {
    alignItems: 'center',
    borderColor: c.outline,
    borderRadius: 30,
    borderWidth: 3,
    height: 60,
    justifyContent: 'center',
    width: 60,
  },
  card: {
    maxWidth: 420,
    width: '100%',
  },
  // Lets a card capped with maxHeight squeeze its scrollable content instead of overflowing.
  cardShrink: {
    flexShrink: 1,
    minHeight: 0,
  },
  cardFace: {
    gap: 14,
    padding: 18,
  },
  gameButtonFace: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 12,
  },
  gameButtonText: {
    fontSize: 17,
    fontWeight: '900',
    letterSpacing: 0.5,
    textAlign: 'center',
  },
  gameButtonTextShadow: {
    textShadowColor: c.outline,
    textShadowOffset: { height: 2, width: 0 },
    textShadowRadius: 0,
  },
  logo: {
    alignItems: 'center',
  },
  ribbon: {
    alignItems: 'center',
    height: 44,
    justifyContent: 'center',
    marginTop: -2,
    paddingBottom: 8,
    paddingHorizontal: 38,
    width: 240,
  },
  ribbonText: {
    color: c.white,
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: 0.5,
    textShadowColor: c.ribbonDark,
    textShadowOffset: { height: 2, width: 0 },
    textShadowRadius: 0,
  },
  frame: {
    borderColor: c.outline,
    borderWidth: 3,
  },
  face: {
    overflow: 'hidden',
  },
  gloss: {
    backgroundColor: c.gloss,
    height: '45%',
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
  },
  buttonFace: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  medallion: {
    alignItems: 'center',
    borderColor: c.outline,
    borderWidth: 3,
    justifyContent: 'center',
  },
  buttonCopy: {
    flex: 1,
    gap: 1,
  },
  buttonTitle: {
    fontWeight: '900',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  buttonTitleShadow: {
    textShadowColor: c.outline,
    textShadowOffset: { height: 3, width: 0 },
    textShadowRadius: 0,
  },
  buttonSubtitle: {
    fontSize: 12,
    fontWeight: '800',
    opacity: 0.92,
  },
  play: {
    alignItems: 'center',
    borderColor: c.outline,
    borderRadius: 16,
    borderWidth: 2.5,
    height: 32,
    justifyContent: 'center',
    paddingLeft: 2,
    width: 32,
  },
  badge: {
    borderColor: c.outline,
    borderRadius: 10,
    borderWidth: 2.5,
    paddingHorizontal: 10,
    paddingVertical: 3,
    position: 'absolute',
    right: 16,
    top: -11,
    transform: [{ rotate: '4deg' }],
  },
  badgeText: {
    color: c.white,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
}));
