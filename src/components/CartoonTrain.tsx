import { ReactNode } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect } from 'react-native-svg';

import { makeStyles, useColors } from '../app/ThemeProvider';
import {
  DEFAULT_TRAIN_LIVERY,
  SmokeStyle,
  TrainLivery,
  TrainModel,
} from '../content/cosmetics';
import { shiftPhase, useLoopProgress } from './menuMotion';
import { SmokeParticle } from './trainArt';

/** Drawing units: the train is authored on a 320×170 canvas, rail top at y = 164. */
export const TRAIN_VIEW_WIDTH = 320;
export const TRAIN_VIEW_HEIGHT = 170;
export const TRAIN_RAIL_Y = 164;

const OUTLINE = 2;
const DRIVE_WHEEL_RADIUS = 24;
const CRANK_RADIUS = 11;
const SMOKE_PUFFS = 4;
/** Where a puff sits along its path at each moment of a still preview. */
const STILL_SMOKE_PHASES = [0.18, 0.42, 0.7];

type WheelSpec = { cx: number; r: number; drive: boolean };

type ModelSpec = {
  Body: (props: { livery: TrainLivery }) => ReactNode;
  wheels: readonly WheelSpec[];
  /** Steam engines couple their driving wheels with a connecting rod. */
  rod: boolean;
  smokeOrigin: { x: number; y: number };
};

function SteamBody({ livery }: { livery: TrainLivery }) {
  const c = useColors();
  return (
    <>
      <G stroke={c.outline} strokeLinejoin="round" strokeWidth={OUTLINE}>
        {/* Tender */}
        <Rect fill={livery.iron} height={12} rx={4} width={92} x={6} y={122} />
        <Rect fill={livery.tender} height={52} rx={8} width={84} x={10} y={74} />
        <Path
          d="M16 76 Q22 58 36 65 Q46 50 58 63 Q70 52 80 65 Q90 60 88 76 Z"
          fill={c.coal}
        />
        <Rect fill={livery.trim} height={7} rx={3} strokeWidth={1.6} width={76} x={14} y={98} />
        <Rect fill={livery.tenderDark} height={14} rx={4} strokeWidth={1.6} width={28} x={38} y={80} />
        <Rect fill={livery.iron} height={8} rx={3} strokeWidth={1.6} width={16} x={94} y={120} />

        {/* Locomotive chassis, cylinder and cowcatcher */}
        <Rect fill={livery.iron} height={16} rx={5} width={196} x={102} y={120} />
        <Rect fill={livery.iron} height={20} rx={6} width={30} x={222} y={118} />
        <Rect fill={livery.trim} height={5} rx={2} strokeWidth={1.4} width={22} x={226} y={125} />
        <Path d="M286 122 L298 122 L318 156 L286 156 Z" fill={livery.trim} />
        <Path d="M294 126 L294 156 M303 138 L303 156" fill="none" strokeWidth={1.6} />

        {/* Boiler */}
        <Rect fill={livery.body} height={58} rx={14} width={120} x={170} y={64} />
        <Rect fill={livery.trim} height={58} strokeWidth={1.6} width={9} x={204} y={64} />
        <Rect fill={livery.trim} height={58} strokeWidth={1.6} width={9} x={246} y={64} />
        <Rect fill={livery.iron} height={52} rx={7} width={16} x={284} y={67} />

        {/* Dome, smokestack, headlight */}
        <Path d="M216 66 Q216 44 230 44 Q244 44 244 66 Z" fill={livery.trim} />
        <Path d="M256 66 L259 36 L250 24 L286 24 L277 36 L280 66 Z" fill={livery.iron} />
        <Rect fill={livery.iron} height={11} rx={4} width={46} x={245} y={14} />
        <Rect fill={livery.iron} height={20} rx={4} width={18} x={283} y={44} />
        <Circle cx={301} cy={54} fill="#FFF6C2" r={8} />

        {/* Cab */}
        <Rect fill={livery.body} height={88} rx={7} width={72} x={106} y={36} />
        <Rect fill={livery.window} height={36} rx={9} strokeWidth={1.8} width={46} x={119} y={50} />
        <Rect fill={livery.trim} height={7} rx={3} strokeWidth={1.6} width={64} x={110} y={100} />
        <Rect fill={livery.bodyDark} height={16} rx={8} width={88} x={98} y={24} />
      </G>

      {/* Soft highlights, no outline. Each stays on one panel: a shine that
          ran across the cab window into the boiler, or over the tender hatch,
          read as a stray bar through the middle of the train. */}
      <G fill={c.white}>
        <Rect height={6} opacity={0.22} rx={3} width={16} x={182} y={72} />
        <Rect height={6} opacity={0.22} rx={3} width={22} x={219} y={72} />
        <Rect height={6} opacity={0.22} rx={3} width={20} x={260} y={72} />
        <Rect height={4} opacity={0.22} rx={2} width={16} x={18} y={82} />
        <Rect height={4} opacity={0.22} rx={2} width={20} x={70} y={82} />
        <Rect height={4} opacity={0.22} rx={2} width={60} x={112} y={42} />
        <Path d="M126 78 L140 56 L148 56 L134 78 Z" opacity={0.5} />
        <Circle cx={298} cy={51} opacity={0.9} r={2.5} />
      </G>
    </>
  );
}

/** Hood unit: cab at the back, long hood with grilles and exhaust stacks. */
function DieselBody({ livery }: { livery: TrainLivery }) {
  const c = useColors();
  return (
    <>
      <G stroke={c.outline} strokeLinejoin="round" strokeWidth={OUTLINE}>
        <Rect fill={livery.iron} height={14} rx={5} width={84} x={40} y={134} />
        <Rect fill={livery.iron} height={14} rx={5} width={84} x={206} y={134} />
        <Rect fill={livery.iron} height={18} rx={5} width={296} x={18} y={120} />
        <Path d="M112 122 V72 Q112 60 124 60 H282 Q296 60 300 74 L306 122 Z" fill={livery.body} />
        {[138, 168, 198].map((x) => (
          <G key={x}>
            <Rect fill={livery.bodyDark} height={30} rx={3} strokeWidth={1.6} width={20} x={x} y={70} />
            <Path d={`M${x + 4} 78 H${x + 16} M${x + 4} 85 H${x + 16} M${x + 4} 92 H${x + 16}`} fill="none" strokeWidth={1.2} />
          </G>
        ))}
        <Rect fill={livery.iron} height={16} rx={3} width={14} x={232} y={46} />
        <Rect fill={livery.iron} height={13} rx={3} width={12} x={256} y={49} />
        <Rect fill={livery.body} height={92} rx={8} width={96} x={22} y={32} />
        <Rect fill={livery.window} height={30} rx={6} strokeWidth={1.8} width={32} x={34} y={46} />
        <Rect fill={livery.window} height={30} rx={6} strokeWidth={1.8} width={32} x={76} y={46} />
        <Rect fill={livery.bodyDark} height={16} rx={8} width={108} x={16} y={22} />
        <Rect fill={livery.trim} height={8} rx={3} strokeWidth={1.6} width={282} x={22} y={104} />
        <Circle cx={298} cy={82} fill="#FFF6C2" r={7} />
        <Path d="M294 126 L310 126 L318 152 L294 152 Z" fill={livery.trim} />
      </G>
      <G fill={c.white}>
        <Rect height={4} opacity={0.22} rx={2} width={140} x={128} y={65} />
        <Rect height={4} opacity={0.22} rx={2} width={80} x={30} y={38} />
        <Path d="M40 70 L50 52 L56 52 L46 70 Z" opacity={0.5} />
        <Path d="M82 70 L92 52 L98 52 L88 70 Z" opacity={0.5} />
      </G>
    </>
  );
}

/** Box cab with a pantograph reaching for the overhead line. */
function ElectricBody({ livery }: { livery: TrainLivery }) {
  const c = useColors();
  return (
    <>
      <G stroke={c.outline} strokeLinejoin="round" strokeWidth={OUTLINE}>
        <Path d="M140 34 L165 12 L190 34" fill="none" strokeWidth={1.6} />
        <Path d="M150 34 L165 20 L180 34" fill="none" strokeWidth={1.6} />
        <Rect fill={livery.trim} height={6} rx={3} strokeWidth={1.4} width={44} x={143} y={6} />
        <Rect fill={livery.iron} height={14} rx={5} width={84} x={38} y={134} />
        <Rect fill={livery.iron} height={14} rx={5} width={84} x={196} y={134} />
        <Rect fill={livery.iron} height={16} rx={5} width={290} x={22} y={120} />
        <Path d="M30 122 V62 Q30 44 50 44 H278 Q298 44 304 62 L312 122 Z" fill={livery.body} />
        <Rect fill={livery.bodyDark} height={12} rx={5} width={236} x={48} y={34} />
        <Rect fill={livery.iron} height={8} rx={2} strokeWidth={1.4} width={10} x={132} y={27} />
        <Rect fill={livery.iron} height={8} rx={2} strokeWidth={1.4} width={10} x={188} y={27} />
        <Rect fill={livery.trim} height={8} rx={3} strokeWidth={1.6} width={278} x={30} y={96} />
        <Path d="M268 54 H292 Q300 58 303 84 H268 Z" fill={livery.window} strokeWidth={1.8} />
        <Rect fill={livery.window} height={28} rx={5} strokeWidth={1.8} width={30} x={40} y={54} />
        {[86, 124, 162].map((x) => (
          <Rect fill={livery.window} height={20} key={x} rx={4} strokeWidth={1.6} width={26} x={x} y={56} />
        ))}
        <Rect fill={livery.bodyDark} height={52} rx={4} strokeWidth={1.6} width={22} x={212} y={54} />
        <Circle cx={302} cy={110} fill="#FFF6C2" r={6} />
      </G>
      <G fill={c.white}>
        <Rect height={4} opacity={0.22} rx={2} width={200} x={60} y={49} />
        <Path d="M274 80 L284 58 L290 58 L280 80 Z" opacity={0.5} />
      </G>
    </>
  );
}

/** Streamlined high-speed train with a long sloping nose. */
function BulletBody({ livery }: { livery: TrainLivery }) {
  const c = useColors();
  return (
    <>
      <G stroke={c.outline} strokeLinejoin="round" strokeWidth={OUTLINE}>
        <Path d="M58 48 L70 36 L82 48" fill="none" strokeWidth={1.6} />
        <Rect fill={livery.trim} height={5} rx={2.5} strokeWidth={1.4} width={28} x={56} y={31} />
        <Rect fill={livery.iron} height={14} rx={6} width={290} x={18} y={120} />
        <Path
          d="M18 124 V66 Q18 48 38 48 H196 Q262 48 298 86 Q316 104 318 124 Z"
          fill={livery.body}
        />
        <Rect fill={livery.bodyDark} height={24} rx={9} strokeWidth={1.6} width={188} x={30} y={60} />
        {[40, 76, 112, 148, 184].map((x) => (
          <Rect fill={livery.window} height={14} key={x} rx={4} strokeWidth={1.4} width={26} x={x} y={65} />
        ))}
        <Path d="M228 58 Q264 62 290 90 L264 90 Q250 72 228 72 Z" fill={livery.window} strokeWidth={1.8} />
        <Path
          d="M18 98 H236 Q282 98 314 112 L316 119 Q280 107 236 107 H18 Z"
          fill={livery.trim}
          strokeWidth={1.6}
        />
        <Circle cx={304} cy={112} fill="#FFF6C2" r={5} strokeWidth={1.6} />
      </G>
      <G fill={c.white}>
        <Rect height={4} opacity={0.22} rx={2} width={150} x={40} y={53} />
        <Path d="M234 64 Q250 66 262 76 L256 78 Q246 70 234 69 Z" opacity={0.5} />
      </G>
    </>
  );
}

const BOGIE_WHEELS = (xs: readonly number[], r: number): WheelSpec[] =>
  xs.map((cx) => ({ cx, r, drive: false }));

const MODELS: Record<TrainModel, ModelSpec> = {
  steam: {
    Body: SteamBody,
    wheels: [
      { cx: 30, r: 15, drive: false },
      { cx: 74, r: 15, drive: false },
      { cx: 138, r: DRIVE_WHEEL_RADIUS, drive: true },
      { cx: 194, r: DRIVE_WHEEL_RADIUS, drive: true },
      { cx: 266, r: 16, drive: false },
    ],
    rod: true,
    smokeOrigin: { x: 268, y: 14 },
  },
  diesel: {
    Body: DieselBody,
    wheels: BOGIE_WHEELS([62, 102, 228, 268], 15),
    rod: false,
    smokeOrigin: { x: 239, y: 44 },
  },
  electric: {
    Body: ElectricBody,
    wheels: BOGIE_WHEELS([60, 100, 218, 258], 15),
    rod: false,
    smokeOrigin: { x: 165, y: 6 },
  },
  bullet: {
    Body: BulletBody,
    wheels: BOGIE_WHEELS([56, 88, 232, 264], 13),
    rod: false,
    smokeOrigin: { x: 70, y: 30 },
  },
};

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
          strokeWidth={radius > 20 ? 3 : 2.4}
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
        strokeWidth={1.4}
      />
      {withCrank ? (
        <Circle
          cx={CRANK_RADIUS}
          fill={livery.trim}
          r={3.5}
          stroke={c.outline}
          strokeWidth={1.2}
        />
      ) : null}
    </Svg>
  );
}

/** Where a puff is at `phase` (0 as it leaves the stack, 1 as it fades), in canvas units. */
function puffPose(phase: number) {
  const rise = phase < 0.3 ? (phase / 0.3) * 38 : 38 + ((phase - 0.3) / 0.7) * 42;
  return { dx: -95 * phase, dy: -rise, scale: 0.35 + 1.25 * phase };
}

function SmokePuff({
  clock,
  index,
  origin,
  scale,
  smoke,
}: {
  clock: Animated.Value;
  index: number;
  origin: { x: number; y: number };
  scale: number;
  smoke: SmokeStyle;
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
          height: size,
          left: origin.x * scale - size / 2,
          top: origin.y * scale - size / 2,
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
    >
      <SmokeParticle index={index} size={size} style={smoke} />
    </Animated.View>
  );
}

/** Puffs frozen along their path, for still previews such as the shop's. */
function StillSmoke({
  origin,
  scale,
  smoke,
}: {
  origin: { x: number; y: number };
  scale: number;
  smoke: SmokeStyle;
}) {
  const styles = useStyles();
  const size = 30 * scale;
  return (
    <>
      {STILL_SMOKE_PHASES.map((phase, index) => {
        const pose = puffPose(phase);
        return (
          <View
            key={phase}
            pointerEvents="none"
            style={[
              styles.puff,
              {
                height: size,
                left: (origin.x + pose.dx) * scale - size / 2,
                top: (origin.y + pose.dy * 0.6) * scale - size / 2,
                transform: [{ scale: pose.scale }],
                width: size,
              },
            ]}
          >
            <SmokeParticle index={index} size={size} style={smoke} />
          </View>
        );
      })}
    </>
  );
}

/**
 * Side view of the train, facing right. `groundSpeed` is how fast the
 * scenery scrolls (px/s) so the wheels spin at a matching pace.
 */
export function CartoonTrain({
  animated,
  groundSpeed,
  livery = DEFAULT_TRAIN_LIVERY,
  model = 'steam',
  smoke = 'classic',
  smokeMode = 'animated',
  width,
}: {
  animated: boolean;
  groundSpeed: number;
  livery?: TrainLivery;
  model?: TrainModel;
  smoke?: SmokeStyle;
  /** Puffs that drift away, a few frozen along their path (still previews), or none. */
  smokeMode?: 'animated' | 'still' | 'none';
  width: number;
}) {
  const styles = useStyles();
  const spec = MODELS[model];
  const { Body } = spec;
  const scale = width / TRAIN_VIEW_WIDTH;
  const height = TRAIN_VIEW_HEIGHT * scale;
  const chug = useLoopProgress(460, animated);
  const smokeClock = useLoopProgress(2400, animated);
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

  const driveWheels = spec.wheels.filter(({ drive }) => drive);
  const rodStart = (driveWheels[0]?.cx ?? 0) - 6;
  const rodEnd = (driveWheels[driveWheels.length - 1]?.cx ?? 0) + 6;

  return (
    <View pointerEvents="none" style={{ height, width }}>
      {smokeMode === 'none' ? null : smokeMode === 'still' ? (
        <StillSmoke origin={spec.smokeOrigin} scale={scale} smoke={smoke} />
      ) : (
        Array.from({ length: SMOKE_PUFFS }, (_, index) => (
          <SmokePuff
            clock={smokeClock}
            index={index}
            key={index}
            origin={spec.smokeOrigin}
            scale={scale}
            smoke={smoke}
          />
        ))
      )}

      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateY: bob }] }]}>
        <Svg height="100%" viewBox={`0 0 ${TRAIN_VIEW_WIDTH} ${TRAIN_VIEW_HEIGHT}`} width="100%">
          <Body livery={livery} />
        </Svg>
      </Animated.View>

      {spec.wheels.map(({ cx, drive, r }) => {
        const pad = OUTLINE / 2 + 1;
        const size = (r + pad) * 2 * scale;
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
                transform: [{ rotate: spin(drive ? driveWheelTurn : smallWheelTurn) }],
              },
            ]}
          >
            <Wheel livery={livery} radius={r} withCrank={drive && spec.rod} />
          </Animated.View>
        );
      })}

      {spec.rod ? (
        <Animated.View
          style={[
            styles.rod,
            {
              borderRadius: 4 * scale,
              borderWidth: 1.4 * scale,
              height: 9 * scale,
              left: rodStart * scale,
              top: (TRAIN_RAIL_Y - DRIVE_WHEEL_RADIUS - 4.5) * scale,
              width: (rodEnd - rodStart) * scale,
              transform: [{ translateX: rodX }, { translateY: rodY }],
            },
          ]}
        />
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  puff: {
    alignItems: 'center',
    justifyContent: 'center',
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
