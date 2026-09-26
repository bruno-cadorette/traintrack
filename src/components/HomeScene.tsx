import { ReactNode } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  LinearGradient,
  Path,
  Rect,
  Stop,
} from 'react-native-svg';

import {
  CartoonTrain,
  TRAIN_RAIL_Y,
  TRAIN_VIEW_HEIGHT,
  TRAIN_VIEW_WIDTH,
} from './CartoonTrain';
import { useColors, useIsDark } from '../app/ThemeProvider';
import { DEFAULT_LOOK, EquippedLook } from '../content/cosmetics';
import { shiftPhase, useLoopProgress } from './menuMotion';

/** Scenery speed in px/s; parallax layers move at a fraction of it. */
const GROUND_SPEED = 110;
export const TRACK_STRIP_HEIGHT = 50;
const RAIL_TOP = 4;
const SLEEPER_GAP = 30;
const TRACK_TILE = SLEEPER_GAP * 10;
const FAR_HILL_TILE = 480;
const NEAR_HILL_TILE = 420;

const CLOUDS = [
  { top: 0.2, width: 130, duration: 46000, offset: 0.1 },
  { top: 0.34, width: 90, duration: 62000, offset: 0.55 },
  { top: 0.47, width: 150, duration: 38000, offset: 0.8 },
] as const;

function Cloud({ width }: { width: number }) {
  const c = useColors();
  return (
    <Svg height={width / 2} viewBox="0 0 120 60" width={width}>
      <G fill={c.cloudShade}>
        <Circle cx={30} cy={40} r={18} />
        <Circle cx={56} cy={30} r={24} />
        <Circle cx={84} cy={36} r={20} />
        <Rect height={22} rx={11} width={96} x={12} y={38} />
      </G>
      <G fill={c.cloud}>
        <Circle cx={30} cy={36} r={18} />
        <Circle cx={56} cy={26} r={24} />
        <Circle cx={84} cy={32} r={20} />
        <Circle cx={100} cy={40} r={12} />
        <Rect height={20} rx={10} width={94} x={12} y={34} />
      </G>
    </Svg>
  );
}

function DriftingCloud({
  animated,
  duration,
  height,
  offset,
  top,
  width,
  sceneWidth,
}: {
  animated: boolean;
  duration: number;
  height: number;
  offset: number;
  top: number;
  width: number;
  sceneWidth: number;
}) {
  const clock = useLoopProgress(duration, animated);
  const phase = shiftPhase(clock, offset);

  return (
    <Animated.View
      style={[
        styles.absolute,
        {
          left: 0,
          top: top * height,
          transform: [
            {
              translateX: phase.interpolate({
                inputRange: [0, 1],
                outputRange: [sceneWidth + 10, -width - 10],
              }),
            },
          ],
        },
      ]}
    >
      <Cloud width={width} />
    </Animated.View>
  );
}

function Sun({ animated }: { animated: boolean }) {
  const c = useColors();
  const night = useIsDark();
  const turn = useLoopProgress(40000, animated && !night);
  const rays = Array.from({ length: 12 }, (_, i) => (i * 360) / 12);

  return (
    <View style={styles.sun}>
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          {
            transform: [
              {
                rotate: turn.interpolate({
                  inputRange: [0, 1],
                  outputRange: ['0deg', '360deg'],
                }),
              },
            ],
          },
        ]}
      >
        {night ? null : (
          <Svg height="100%" viewBox="-80 -80 160 160" width="100%">
            <G fill={c.sunGlow} opacity={0.8}>
              {rays.map((angle) => (
                <Path d="M-9 -44 L0 -78 L9 -44 Z" key={angle} rotation={angle} />
              ))}
            </G>
          </Svg>
        )}
      </Animated.View>
      <Svg height="100%" style={StyleSheet.absoluteFill} viewBox="-80 -80 160 160" width="100%">
        <Circle fill={c.sunGlow} opacity={0.6} r={46} />
        <Circle fill={c.sun} r={36} stroke={night ? '#C9C4A0' : '#F4B400'} strokeWidth={4} />
        {night ? (
          <>
            <Circle cx={10} cy={-8} fill="#D9D4B2" r={7} />
            <Circle cx={-10} cy={12} fill="#D9D4B2" r={5} />
            <Circle cx={14} cy={16} fill="#D9D4B2" r={3.5} />
          </>
        ) : (
          <Circle cx={-12} cy={-12} fill={c.white} opacity={0.5} r={9} />
        )}
      </Svg>
    </View>
  );
}

/** Blue sky, sun and clouds; fills its parent. */
export function SkyBackdrop({
  animated,
  height,
  width,
}: {
  animated: boolean;
  height: number;
  width: number;
}) {
  const c = useColors();
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg height="100%" preserveAspectRatio="none" viewBox="0 0 10 10" width="100%">
        <Defs>
          <LinearGradient id="sky" x1="0" x2="0" y1="0" y2="1">
            <Stop offset="0" stopColor={c.skyTop} />
            <Stop offset="0.55" stopColor={c.skyMid} />
            <Stop offset="1" stopColor={c.skyHorizon} />
          </LinearGradient>
        </Defs>
        <Rect fill="url(#sky)" height={10} width={10} />
      </Svg>
      <Sun animated={animated} />
      {CLOUDS.map((cloud) => (
        <DriftingCloud
          animated={animated}
          duration={cloud.duration}
          height={height}
          key={cloud.top}
          offset={cloud.offset}
          sceneWidth={width}
          top={cloud.top}
          width={cloud.width}
        />
      ))}
    </View>
  );
}

/** Horizontally scrolls `tile`-wide copies of its children to the left, forever. */
function ScrollingLayer({
  animated,
  bottom,
  children,
  height,
  speed,
  tile,
  width,
}: {
  animated: boolean;
  bottom: number;
  children: (x: number) => ReactNode;
  height: number;
  speed: number;
  tile: number;
  width: number;
}) {
  const clock = useLoopProgress(Math.round((tile / speed) * 1000), animated);
  const copies = Math.ceil(width / tile) + 1;

  return (
    <Animated.View
      style={[
        styles.absolute,
        {
          bottom,
          height,
          left: 0,
          width: copies * tile,
          transform: [
            {
              translateX: clock.interpolate({
                inputRange: [0, 1],
                outputRange: [0, -tile],
              }),
            },
          ],
        },
      ]}
    >
      <Svg height={height} width={copies * tile}>
        {Array.from({ length: copies }, (_, i) => (
          <G key={i}>{children(i * tile)}</G>
        ))}
      </Svg>
    </Animated.View>
  );
}

function Tree({ x, y, size }: { x: number; y: number; size: number }) {
  const c = useColors();
  return (
    <G stroke={c.outline} strokeWidth={2.5}>
      <Rect fill={c.treeTrunk} height={size * 0.9} rx={2} width={size * 0.22} x={x - size * 0.11} y={y - size * 0.7} />
      <Circle cx={x} cy={y - size} fill={c.treeLeaf} r={size * 0.5} />
      <Circle cx={x - size * 0.15} cy={y - size * 1.15} fill={c.white} opacity={0.25} r={size * 0.14} stroke="none" />
    </G>
  );
}

function TrackTile({ x }: { x: number }) {
  const c = useColors();
  const stones = [12, 47, 83, 121, 158, 196, 231, 268];
  return (
    <G>
      <Path
        d={`M${x} 14 L${x + TRACK_TILE} 14 L${x + TRACK_TILE} 38 L${x} 38 Z`}
        fill={c.ballast}
      />
      {stones.map((sx, i) => (
        <Ellipse
          cx={x + sx}
          cy={i % 2 === 0 ? 26 : 32}
          fill={c.ballastDark}
          key={sx}
          rx={4}
          ry={2.5}
        />
      ))}
      {Array.from({ length: TRACK_TILE / SLEEPER_GAP }, (_, i) => (
        <Rect
          fill={c.sleeper}
          height={11}
          key={i}
          rx={2}
          stroke={c.outline}
          strokeWidth={2}
          width={18}
          x={x + i * SLEEPER_GAP + 6}
          y={8}
        />
      ))}
      <Rect fill={c.grass} height={TRACK_STRIP_HEIGHT - 36} width={TRACK_TILE} x={x} y={36} />
      <Path
        d={[20, 70, 115, 170, 222, 262]
          .map((tx) => `M${x + tx} 44 l3 -8 l3 8 M${x + tx + 7} 44 l3 -6 l3 6`)
          .join(' ')}
        fill="none"
        stroke={c.grassDark}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
      />
    </G>
  );
}

/**
 * The strip where the train rides: parallax hills, the scrolling railway and
 * the train itself, which stays centred while the world moves under it.
 */
export function RailStage({
  animated,
  height,
  look = DEFAULT_LOOK,
  width,
}: {
  animated: boolean;
  height: number;
  look?: EquippedLook;
  width: number;
}) {
  const c = useColors();
  const availableHeight = Math.max(90, height - TRACK_STRIP_HEIGHT - 12);
  const trainWidth = Math.min(
    width * 0.92,
    420,
    (availableHeight / TRAIN_VIEW_HEIGHT) * TRAIN_VIEW_WIDTH,
  );
  const trainScale = trainWidth / TRAIN_VIEW_WIDTH;
  const trainBottom =
    TRACK_STRIP_HEIGHT - RAIL_TOP - (TRAIN_VIEW_HEIGHT - TRAIN_RAIL_Y) * trainScale;

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <ScrollingLayer
        animated={animated}
        bottom={TRACK_STRIP_HEIGHT - 20}
        height={120}
        speed={GROUND_SPEED * 0.12}
        tile={FAR_HILL_TILE}
        width={width}
      >
        {(x) => (
          <Path
            d={`M${x} 80 C${x + 50} 80 ${x + 70} 22 ${x + 130} 22 C${x + 190} 22 ${x + 200} 64 ${x + 250} 64 C${x + 300} 64 ${x + 320} 36 ${x + 380} 36 C${x + 430} 36 ${x + 440} 80 ${x + 480} 80 L${x + 480} 120 L${x} 120 Z`}
            fill={c.hillFar}
          />
        )}
      </ScrollingLayer>

      <ScrollingLayer
        animated={animated}
        bottom={TRACK_STRIP_HEIGHT - 16}
        height={100}
        speed={GROUND_SPEED * 0.35}
        tile={NEAR_HILL_TILE}
        width={width}
      >
        {(x) => (
          <G>
            <Tree size={30} x={x + 128} y={50} />
            <Tree size={38} x={x + 160} y={46} />
            <Tree size={26} x={x + 330} y={74} />
            <Path
              d={`M${x} 80 C${x + 60} 80 ${x + 80} 40 ${x + 150} 40 C${x + 220} 40 ${x + 240} 72 ${x + 300} 72 C${x + 350} 72 ${x + 370} 80 ${x + 420} 80 L${x + 420} 100 L${x} 100 Z`}
              fill={c.hillNear}
              stroke={c.grassDark}
              strokeWidth={2}
            />
          </G>
        )}
      </ScrollingLayer>

      <ScrollingLayer
        animated={animated}
        bottom={0}
        height={TRACK_STRIP_HEIGHT}
        speed={GROUND_SPEED}
        tile={TRACK_TILE}
        width={width}
      >
        {(x) => <TrackTile x={x} />}
      </ScrollingLayer>

      <View style={[styles.train, { bottom: trainBottom, left: (width - trainWidth) / 2 }]}>
        <CartoonTrain
          animated={animated}
          groundSpeed={GROUND_SPEED}
          livery={look.train}
          model={look.model}
          smoke={look.smoke}
          width={trainWidth}
        />
      </View>

      <Svg
        height={10}
        style={[styles.absolute, { bottom: TRACK_STRIP_HEIGHT - RAIL_TOP - 8, left: 0 }]}
        width={width}
      >
        <Rect fill={c.rail} height={7} rx={2} stroke={c.outline} strokeWidth={2} width={width + 8} x={-4} y={1} />
        <Rect fill={c.railShine} height={2} width={width} x={0} y={2.5} />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  absolute: {
    position: 'absolute',
  },
  sun: {
    height: 170,
    position: 'absolute',
    right: -50,
    top: -30,
    width: 170,
  },
  train: {
    position: 'absolute',
  },
});
