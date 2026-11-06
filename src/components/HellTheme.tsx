import { memo } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { makeStyles, useColors } from '../app/ThemeProvider';
import { farLayer } from './GameBackdrop';
import { ChunkyFrame } from './GameMenu';
import { useLoopProgress } from './menuMotion';

/** Frame colours of the Inferno: the board, banners and the menu button. */
export const HELL_ACCENT = { face: '#D62828', edge: '#6A040F' } as const;

const FLAME_OUTER = '#FF4D00';
const FLAME_MID = '#FF9F1C';
const FLAME_CORE = '#FFE066';
const OUTLINE = '#2B0A0A';

/** A cartoon flame drawn in a 40×56 box, its base at the bottom middle. */
function FlamePaths({ outline = true }: { outline?: boolean }) {
  return (
    <G>
      <Path
        d="M20 2 C26 14 36 20 36 34 C36 46 29 54 20 54 C11 54 4 46 4 34 C4 26 10 22 12 14 C15 20 16 24 20 26 C19 18 18 10 20 2 Z"
        fill={FLAME_OUTER}
        stroke={outline ? OUTLINE : undefined}
        strokeLinejoin="round"
        strokeWidth={outline ? 3 : 0}
      />
      <Path
        d="M20 20 C24 28 30 32 30 40 C30 48 25 52 20 52 C15 52 10 48 10 40 C10 35 14 32 15 27 C17 32 18 34 20 35 C20 30 19 25 20 20 Z"
        fill={FLAME_MID}
      />
      <Path
        d="M20 34 C23 38 25 41 25 45 C25 49 23 51 20 51 C17 51 15 49 15 45 C15 42 18 40 20 34 Z"
        fill={FLAME_CORE}
      />
    </G>
  );
}

/** A flame inside an SVG, standing on (x, y) and `height` tall. */
function SvgFlame({ height, x, y }: { height: number; x: number; y: number }) {
  const scale = height / 56;
  return (
    <G transform={`translate(${x - 20 * scale} ${y - height}) scale(${scale})`}>
      <FlamePaths />
    </G>
  );
}

/** A flame icon on its own, for medallions and labels. */
export function FlameIcon({ size }: { size: number }) {
  return (
    <Svg height={size} viewBox="0 0 40 56" width={(size * 40) / 56}>
      <FlamePaths />
    </Svg>
  );
}

function HellBackdropArt({ height, width }: { height: number; width: number }) {
  const horizon = Math.round(height * 0.42);
  // Flames burn along a few rows of ground; the board and toolbox cover the middle.
  const flames: { x: number; y: number; size: number }[] = [];
  [horizon + 30, horizon + 120, height * 0.72, height * 0.9].forEach((y, row) => {
    for (let i = 0; i < 5; i += 1) {
      flames.push({
        x: ((i + (row % 2) * 0.5 + 0.25) / 5) * width,
        y,
        size: 26 + ((i * 7 + row * 3) % 5) * 6,
      });
    }
  });
  const embers = Array.from({ length: 18 }, (_, i) => ({
    x: ((i * 53) % 100) / 100 * width,
    y: 30 + ((i * 37) % 100) / 100 * (horizon - 40),
    r: 1.2 + (i % 3) * 0.7,
  }));
  const lava = `M0 ${horizon + 70} C${width * 0.3} ${horizon + 40} ${width * 0.55} ${horizon + 110} ${width} ${horizon + 80} V${horizon + 104} C${width * 0.6} ${horizon + 134} ${width * 0.3} ${horizon + 66} 0 ${horizon + 96} Z`;

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg height={height} width={width}>
        <Defs>
          <LinearGradient id="hellSky" x1="0" x2="0" y1="0" y2="1">
            <Stop offset="0" stopColor="#14030A" />
            <Stop offset="0.6" stopColor="#5C0A0A" />
            <Stop offset="1" stopColor="#C2410C" />
          </LinearGradient>
          <LinearGradient id="hellGround" x1="0" x2="0" y1="0" y2="1">
            <Stop offset="0" stopColor="#3B0D0C" />
            <Stop offset="1" stopColor="#1A0606" />
          </LinearGradient>
        </Defs>
        <Rect fill="url(#hellSky)" height={horizon + 10} width={width} />
        {embers.map((ember, index) => (
          <Circle cx={ember.x} cy={ember.y} fill="#FFB347" key={index} opacity={0.75} r={ember.r} />
        ))}
        <Path d={farLayer('peaks', width, horizon)} fill="#2B0A0A" />
        <Path d={farLayer('dunes', width, horizon + 14)} fill="#4A0F0B" />
        <Rect fill="url(#hellGround)" height={height - horizon} width={width} y={horizon + 8} />
        <Path d={`M0 ${horizon + 8} H${width}`} stroke="#FF4D00" strokeWidth={3} opacity={0.8} />
        <Path d={lava} fill="#FF6B00" stroke="#FFB347" strokeWidth={2} />
        {flames.map((flame, index) => (
          <SvgFlame height={flame.size} key={index} x={flame.x} y={flame.y} />
        ))}
        <Rect fill="#000000" height={height} opacity={0.18} width={width} />
      </Svg>
    </View>
  );
}

/** Fire and lava behind the Inferno's boards. */
export const HellBackdrop = memo(HellBackdropArt);

const flicker = Easing.inOut(Easing.sin);
/** Where the flames stand along the top of the menu button, as a share of its width. */
const BUTTON_FLAMES = [
  { at: 0.06, size: 30, delay: 0 },
  { at: 0.2, size: 22, delay: 0.4 },
  { at: 0.35, size: 34, delay: 0.15 },
  { at: 0.52, size: 24, delay: 0.6 },
  { at: 0.66, size: 32, delay: 0.3 },
  { at: 0.8, size: 22, delay: 0.75 },
  { at: 0.93, size: 28, delay: 0.5 },
] as const;

function FlickeringFlame({
  animated,
  delay,
  size,
}: {
  animated: boolean;
  delay: number;
  size: number;
}) {
  const beat = useLoopProgress(900 + delay * 500, animated, flicker);
  return (
    <Animated.View
      style={{
        transform: [
          { translateY: size / 2 },
          {
            scaleY: beat.interpolate({
              inputRange: [0, 0.5, 1],
              outputRange: [1, 1.18, 1],
            }),
          },
          {
            scaleX: beat.interpolate({
              inputRange: [0, 0.5, 1],
              outputRange: [1, 0.9, 1],
            }),
          },
          { translateY: -size / 2 },
        ],
      }}
    >
      <FlameIcon size={size} />
    </Animated.View>
  );
}

/** The menu's Inferno button: a red-hot slab with flames dancing on its top edge. */
export function HellMenuButton({
  accessibilityHint,
  accessibilityLabel,
  animated,
  compact = false,
  disabled,
  onPress,
  subtitle,
  title,
}: {
  accessibilityHint?: string;
  accessibilityLabel: string;
  animated: boolean;
  /** Short phones: a slimmer slab with smaller flames. */
  compact?: boolean;
  disabled?: boolean;
  onPress: () => void;
  subtitle: string;
  title: string;
}) {
  const c = useColors();
  const styles = useStyles();
  return (
    <View
      style={[
        styles.wrap,
        compact ? styles.wrapCompact : undefined,
        disabled ? styles.disabled : undefined,
      ]}
    >
      <View
        pointerEvents="none"
        style={[styles.flames, compact ? styles.flamesCompact : undefined]}
      >
        {BUTTON_FLAMES.map((flame) => {
          const size = compact ? Math.round(flame.size * 0.75) : flame.size;
          return (
            <View
              key={flame.at}
              style={[styles.flame, { left: `${flame.at * 100}%`, marginLeft: -(size * 20) / 56 }]}
            >
              <FlickeringFlame animated={animated} delay={flame.delay} size={size} />
            </View>
          );
        })}
      </View>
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
            edge={HELL_ACCENT.edge}
            face={HELL_ACCENT.face}
            pressed={pressed}
            style={[styles.face, compact ? styles.faceCompact : undefined]}
          >
            <View style={styles.medallion}>
              <FlameIcon size={30} />
            </View>
            <View style={styles.copy}>
              <Text adjustsFontSizeToFit numberOfLines={1} style={styles.title}>
                {title}
              </Text>
              <Text numberOfLines={1} style={styles.subtitle}>
                {subtitle}
              </Text>
            </View>
            <View style={[styles.play, { borderColor: c.outline }]}>
              <Svg height={16} viewBox="0 0 16 16" width={16}>
                <Path
                  d="M5 2.5 L13 8 L5 13.5 Z"
                  fill={HELL_ACCENT.face}
                  stroke={c.outline}
                  strokeLinejoin="round"
                  strokeWidth={2}
                />
              </Svg>
            </View>
          </ChunkyFrame>
        )}
      </Pressable>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: {
    paddingTop: 18,
  },
  wrapCompact: {
    paddingTop: 12,
  },
  disabled: {
    opacity: 0.55,
  },
  // The flames' feet sit just inside the slab's top edge, clear of the title.
  flames: {
    height: 26,
    left: 10,
    position: 'absolute',
    right: 10,
    top: 0,
    zIndex: 1,
  },
  flamesCompact: {
    height: 18,
  },
  flame: {
    bottom: 0,
    position: 'absolute',
  },
  face: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    minHeight: 64,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  faceCompact: {
    minHeight: 54,
    paddingVertical: 4,
  },
  medallion: {
    alignItems: 'center',
    backgroundColor: '#2B0A0A',
    borderColor: c.outline,
    borderRadius: 23,
    borderWidth: 3,
    height: 46,
    justifyContent: 'center',
    width: 46,
  },
  copy: {
    flex: 1,
    gap: 1,
  },
  title: {
    color: FLAME_CORE,
    fontSize: 21,
    fontWeight: '900',
    letterSpacing: 1.5,
    textShadowColor: c.outline,
    textShadowOffset: { height: 3, width: 0 },
    textShadowRadius: 0,
    textTransform: 'uppercase',
  },
  subtitle: {
    color: c.white,
    fontSize: 12,
    fontWeight: '800',
    opacity: 0.92,
  },
  play: {
    alignItems: 'center',
    backgroundColor: FLAME_CORE,
    borderRadius: 16,
    borderWidth: 2.5,
    height: 32,
    justifyContent: 'center',
    paddingLeft: 2,
    width: 32,
  },
}));
