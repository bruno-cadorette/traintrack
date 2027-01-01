import { ReactNode } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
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
import { useColors } from '../app/ThemeProvider';
import { DEFAULT_LOOK, EquippedLook } from '../content/cosmetics';
import { shiftPhase, useLoopProgress } from './menuMotion';

/** Scenery speed in px/s; parallax layers move at a fraction of it. */
const GROUND_SPEED = 110;
const TRACK_STRIP_HEIGHT = 62;
/** How far the menu sheet slides over the bottom of the scene. */
export const SHEET_OVERLAP = 22;
const RAIL_TOP = 4;
const SLEEPER_GAP = 20;
const TRACK_TILE = SLEEPER_GAP * 15;
const FAR_HILL_TILE = 480;
const NEAR_HILL_TILE = 420;

const CLOUDS = [
  { top: 0.17, width: 96, duration: 74000, offset: 0.2 },
  { top: 0.27, width: 66, duration: 96000, offset: 0.65 },
] as const;

function Cloud({ width }: { width: number }) {
  const c = useColors();
  return (
    <Svg height={width / 3} opacity={0.6} viewBox="0 0 120 40" width={width}>
      <G fill={c.cloud}>
        <Circle cx={44} cy={22} r={16} />
        <Circle cx={70} cy={25} r={12} />
        <Rect height={14} rx={7} width={104} x={8} y={25} />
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

/** Pale sky with a low sun (the moon at night) and a few clouds; fills its parent. */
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
            <Stop offset="0.5" stopColor={c.skyHorizon} />
          </LinearGradient>
        </Defs>
        <Rect fill="url(#sky)" height={10} width={10} />
      </Svg>
      <Svg height={56} style={[styles.absolute, { left: width * 0.7, top: height * 0.2 }]} width={56}>
        <Circle cx={28} cy={28} fill={c.sun} r={26} />
      </Svg>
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
    <G>
      <Rect fill={c.treeTrunk} height={size * 0.8} width={size * 0.12} x={x - size * 0.06} y={y - size * 0.6} />
      <Circle cx={x} cy={y - size} fill={c.treeLeaf} r={size * 0.46} />
      <Circle cx={x - size * 0.12} cy={y - size * 1.14} fill={c.treeLeafLight} r={size * 0.2} />
    </G>
  );
}

function TrackTile({ x }: { x: number }) {
  const c = useColors();
  return (
    <G>
      <Rect fill={c.ballast} height={18} width={TRACK_TILE} x={x} y={12} />
      <Rect fill={c.ballastDark} height={3} width={TRACK_TILE} x={x} y={27} />
      {Array.from({ length: TRACK_TILE / SLEEPER_GAP }, (_, i) => (
        <Rect
          fill={c.sleeper}
          height={6}
          key={i}
          rx={1}
          width={12}
          x={x + i * SLEEPER_GAP + 4}
          y={9}
        />
      ))}
      <Rect fill={c.hillNear} height={TRACK_STRIP_HEIGHT - 30} width={TRACK_TILE} x={x} y={30} />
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
  const availableHeight = Math.max(80, height - TRACK_STRIP_HEIGHT - 16);
  const trainWidth = Math.min(
    width * 0.74,
    330,
    (availableHeight / TRAIN_VIEW_HEIGHT) * TRAIN_VIEW_WIDTH,
  );
  const trainScale = trainWidth / TRAIN_VIEW_WIDTH;
  const trainBottom =
    TRACK_STRIP_HEIGHT - RAIL_TOP - (TRAIN_VIEW_HEIGHT - TRAIN_RAIL_Y) * trainScale;

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <ScrollingLayer
        animated={animated}
        bottom={TRACK_STRIP_HEIGHT - 24}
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
        bottom={TRACK_STRIP_HEIGHT - 22}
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
        height={6}
        style={[styles.absolute, { bottom: TRACK_STRIP_HEIGHT - RAIL_TOP - 5, left: 0 }]}
        width={width}
      >
        <Rect fill={c.rail} height={5} width={width} y={0} />
        <Rect fill={c.railShine} height={1.5} width={width} y={0} />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  absolute: {
    position: 'absolute',
  },
  train: {
    position: 'absolute',
  },
});
