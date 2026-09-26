import { Animated, StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect } from 'react-native-svg';

import { makeStyles, useColors } from '../app/ThemeProvider';
import { DEFAULT_TRAIN_LIVERY, TrainLivery } from '../content/cosmetics';
import { shiftPhase, useLoopProgress } from './menuMotion';

/** Drawing units: the train is authored on a 320×170 canvas, rail top at y = 164. */
export const TRAIN_VIEW_WIDTH = 320;
export const TRAIN_VIEW_HEIGHT = 170;
export const TRAIN_RAIL_Y = 164;

const OUTLINE = 4;
const DRIVE_WHEEL_RADIUS = 24;
const CRANK_RADIUS = 11;
const WHEELS = [
  { cx: 30, r: 15 },
  { cx: 74, r: 15 },
  { cx: 138, r: DRIVE_WHEEL_RADIUS },
  { cx: 194, r: DRIVE_WHEEL_RADIUS },
  { cx: 266, r: 16 },
] as const;
const SMOKE_ORIGIN = { x: 268, y: 14 };
const SMOKE_PUFFS = 4;

function TrainBody({ livery }: { livery: TrainLivery }) {
  const c = useColors();
  return (
    <Svg
      height="100%"
      viewBox={`0 0 ${TRAIN_VIEW_WIDTH} ${TRAIN_VIEW_HEIGHT}`}
      width="100%"
    >
      <G stroke={c.outline} strokeLinejoin="round" strokeWidth={OUTLINE}>
        {/* Tender */}
        <Rect fill={livery.iron} height={12} rx={4} width={92} x={6} y={122} />
        <Rect fill={livery.tender} height={52} rx={8} width={84} x={10} y={74} />
        <Path
          d="M16 76 Q22 58 36 65 Q46 50 58 63 Q70 52 80 65 Q90 60 88 76 Z"
          fill={c.coal}
        />
        <Rect fill={livery.trim} height={7} rx={3} strokeWidth={3} width={76} x={14} y={98} />
        <Rect fill={livery.tenderDark} height={14} rx={4} strokeWidth={3} width={28} x={38} y={80} />
        <Rect fill={livery.iron} height={8} rx={3} strokeWidth={3} width={16} x={94} y={120} />

        {/* Locomotive chassis, cylinder and cowcatcher */}
        <Rect fill={livery.iron} height={16} rx={5} width={196} x={102} y={120} />
        <Rect fill={livery.iron} height={20} rx={6} width={30} x={222} y={118} />
        <Rect fill={livery.trim} height={5} rx={2} strokeWidth={2.5} width={22} x={226} y={125} />
        <Path d="M286 122 L298 122 L318 156 L286 156 Z" fill={livery.trim} />
        <Path d="M294 126 L294 156 M303 138 L303 156" fill="none" strokeWidth={3} />

        {/* Boiler */}
        <Rect fill={livery.body} height={58} rx={14} width={120} x={170} y={64} />
        <Rect fill={livery.trim} height={58} strokeWidth={3} width={9} x={204} y={64} />
        <Rect fill={livery.trim} height={58} strokeWidth={3} width={9} x={246} y={64} />
        <Rect fill={livery.iron} height={52} rx={7} width={16} x={284} y={67} />

        {/* Dome, smokestack, headlight */}
        <Path d="M216 66 Q216 44 230 44 Q244 44 244 66 Z" fill={livery.trim} />
        <Path d="M256 66 L259 36 L250 24 L286 24 L277 36 L280 66 Z" fill={livery.iron} />
        <Rect fill={livery.iron} height={11} rx={4} width={46} x={245} y={14} />
        <Rect fill={livery.iron} height={20} rx={4} width={18} x={283} y={44} />
        <Circle cx={301} cy={54} fill="#FFF6C2" r={8} />

        {/* Cab */}
        <Rect fill={livery.body} height={88} rx={7} width={72} x={106} y={36} />
        <Rect fill={livery.window} height={36} rx={9} strokeWidth={3.5} width={46} x={119} y={50} />
        <Rect fill={livery.trim} height={7} rx={3} strokeWidth={3} width={64} x={110} y={100} />
        <Rect fill={livery.bodyDark} height={16} rx={8} width={88} x={98} y={24} />
      </G>

      {/* Glossy highlights, no outline. Each stays on one panel: a shine that
          ran across the cab window into the boiler, or over the tender hatch,
          read as a stray bar through the middle of the train. */}
      <G fill={c.white}>
        <Rect height={6} opacity={0.4} rx={3} width={16} x={182} y={72} />
        <Rect height={6} opacity={0.4} rx={3} width={22} x={219} y={72} />
        <Rect height={6} opacity={0.4} rx={3} width={20} x={260} y={72} />
        <Rect height={4} opacity={0.45} rx={2} width={16} x={18} y={82} />
        <Rect height={4} opacity={0.45} rx={2} width={20} x={70} y={82} />
        <Rect height={4} opacity={0.35} rx={2} width={60} x={112} y={42} />
        <Path d="M126 78 L140 56 L148 56 L134 78 Z" opacity={0.75} />
        <Circle cx={298} cy={51} opacity={0.9} r={2.5} />
      </G>
    </Svg>
  );
}

function Wheel({
  livery,
  radius,
  withCrank,
}: {
  livery: TrainLivery;
  radius: number;
  withCrank: boolean;
}) {
  const c = useColors();
  const pad = OUTLINE / 2 + 1;
  const inner = radius - 6;
  const spokes = [0, 60, 120].map((angle) => {
    const rad = (angle * Math.PI) / 180;
    return {
      x: Math.cos(rad) * inner,
      y: Math.sin(rad) * inner,
    };
  });

  return (
    <Svg
      height="100%"
      viewBox={`${-radius - pad} ${-radius - pad} ${(radius + pad) * 2} ${(radius + pad) * 2}`}
      width="100%"
    >
      <Circle
        fill={livery.iron}
        r={radius}
        stroke={c.outline}
        strokeWidth={OUTLINE}
      />
      <Circle fill={livery.body} r={inner} />
      {spokes.map(({ x, y }, index) => (
        <Line
          key={index}
          stroke={livery.iron}
          strokeLinecap="round"
          strokeWidth={radius > 20 ? 4 : 3}
          x1={-x}
          x2={x}
          y1={-y}
          y2={y}
        />
      ))}
      <Circle
        fill={livery.trim}
        r={radius * 0.3}
        stroke={c.outline}
        strokeWidth={2.5}
      />
      {withCrank ? (
        <Circle
          cx={CRANK_RADIUS}
          fill={livery.trim}
          r={3.5}
          stroke={c.outline}
          strokeWidth={2}
        />
      ) : null}
    </Svg>
  );
}

function SmokePuff({
  clock,
  index,
  scale,
}: {
  clock: Animated.Value;
  index: number;
  scale: number;
}) {
  const styles = useStyles();
  const phase = shiftPhase(clock, index / SMOKE_PUFFS);
  const size = 30 * scale;

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.puff,
        {
          borderRadius: size / 2,
          borderWidth: Math.max(1.5, 2.5 * scale),
          height: size,
          left: SMOKE_ORIGIN.x * scale - size / 2,
          top: SMOKE_ORIGIN.y * scale - size / 2,
          width: size,
          opacity: phase.interpolate({
            inputRange: [0, 0.08, 0.6, 1],
            outputRange: [0, 0.95, 0.75, 0],
          }),
          transform: [
            {
              translateX: phase.interpolate({
                inputRange: [0, 1],
                outputRange: [0, -95 * scale],
              }),
            },
            {
              translateY: phase.interpolate({
                inputRange: [0, 0.3, 1],
                outputRange: [0, -38 * scale, -80 * scale],
              }),
            },
            {
              scale: phase.interpolate({
                inputRange: [0, 1],
                outputRange: [0.35, 1.6],
              }),
            },
          ],
        },
      ]}
    />
  );
}

/**
 * Big cartoon steam train, drawn facing right. `groundSpeed` is how fast the
 * scenery scrolls (px/s) so the wheels spin at a matching pace.
 */
export function CartoonTrain({
  animated,
  groundSpeed,
  livery = DEFAULT_TRAIN_LIVERY,
  width,
}: {
  animated: boolean;
  groundSpeed: number;
  livery?: TrainLivery;
  width: number;
}) {
  const styles = useStyles();
  const scale = width / TRAIN_VIEW_WIDTH;
  const height = TRAIN_VIEW_HEIGHT * scale;
  const chug = useLoopProgress(460, animated);
  const smoke = useLoopProgress(2400, animated);
  const smallWheelTurn = useLoopProgress(
    Math.round(((2 * Math.PI * 15 * scale) / groundSpeed) * 1000),
    animated,
  );
  const driveWheelTurn = useLoopProgress(
    Math.round(((2 * Math.PI * DRIVE_WHEEL_RADIUS * scale) / groundSpeed) * 1000),
    animated,
  );

  const bob = chug.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [0, -2.2 * scale, 0],
  });
  const crankSamples = Array.from({ length: 13 }, (_, i) => i / 12);
  const rodX = driveWheelTurn.interpolate({
    inputRange: crankSamples,
    outputRange: crankSamples.map((t) => Math.cos(t * 2 * Math.PI) * CRANK_RADIUS * scale),
  });
  const rodY = driveWheelTurn.interpolate({
    inputRange: crankSamples,
    outputRange: crankSamples.map((t) => Math.sin(t * 2 * Math.PI) * CRANK_RADIUS * scale),
  });
  const spin = (turn: Animated.Value) =>
    turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });

  const rodStart = WHEELS[2].cx - 6;
  const rodEnd = WHEELS[3].cx + 6;

  return (
    <View pointerEvents="none" style={{ height, width }}>
      {Array.from({ length: SMOKE_PUFFS }, (_, index) => (
        <SmokePuff clock={smoke} index={index} key={index} scale={scale} />
      ))}

      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateY: bob }] }]}>
        <TrainBody livery={livery} />
      </Animated.View>

      {WHEELS.map(({ cx, r }) => {
        const pad = OUTLINE / 2 + 1;
        const size = (r + pad) * 2 * scale;
        const isDrive = r === DRIVE_WHEEL_RADIUS;
        return (
          <Animated.View
            key={cx}
            style={[
              styles.wheel,
              {
                height: size,
                left: (cx - r - pad) * scale,
                top: (TRAIN_RAIL_Y - r - r - pad) * scale,
                width: size,
                transform: [{ rotate: spin(isDrive ? driveWheelTurn : smallWheelTurn) }],
              },
            ]}
          >
            <Wheel livery={livery} radius={r} withCrank={isDrive} />
          </Animated.View>
        );
      })}

      <Animated.View
        style={[
          styles.rod,
          {
            borderRadius: 4 * scale,
            borderWidth: 2.5 * scale,
            height: 9 * scale,
            left: rodStart * scale,
            top: (TRAIN_RAIL_Y - DRIVE_WHEEL_RADIUS - 4.5) * scale,
            width: (rodEnd - rodStart) * scale,
            transform: [{ translateX: rodX }, { translateY: rodY }],
          },
        ]}
      />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  puff: {
    backgroundColor: c.smoke,
    borderColor: c.cloudShade,
    position: 'absolute',
  },
  wheel: {
    position: 'absolute',
  },
  rod: {
    backgroundColor: '#C9D2DC',
    borderColor: c.outline,
    position: 'absolute',
  },
}));
