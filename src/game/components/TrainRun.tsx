import { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Rect } from 'react-native-svg';

import { makeStyles, useColors } from '../../app/ThemeProvider';
import { DEFAULT_TRAIN_LIVERY, TrainLivery } from '../../content/cosmetics';
import { useReduceMotion } from '../../components/menuMotion';
import { playSound } from '../sounds';
import { pointAtDistance, RoutePoint, routePoints, traceRoute } from '../trainPath';
import { Grid, PuzzleDefinition } from '../types';

/** Car sizes and spacing, in cells. */
const CAR_LENGTH = 0.62;
const CAR_WIDTH = 0.4;
const CAR_GAP = 0.7;
/** How far outside the grid the train starts and ends, hidden behind its edge. */
const LEAD_CELLS = CAR_LENGTH / 2 + 0.1;
const CARS = ['locomotive', 'tender', 'wagon'] as const;
type CarKind = (typeof CARS)[number];

const MS_PER_CELL = 240;
const MIN_DURATION_MS = 1800;
const MAX_DURATION_MS = 6000;
/** Pause once the last wagon has left, before the level is declared finished. */
const ARRIVAL_PAUSE_MS = 250;

/** The smokestack sits this far ahead of the locomotive's middle, in cells. */
const CHIMNEY_OFFSET = (53 / 64 - 0.5) * CAR_LENGTH;
/** One puff every this many cells travelled, and never more than MAX_PUFFS. */
const SMOKE_SPACING = 0.42;
const MAX_PUFFS = 40;
const SMOKE_LIFE_MS = 900;
const PUFF_SIZE = 0.3;
/** Every puff drifts the same way, as if blown by a light breeze, in cells. */
const WIND = { x: 0.12, y: -0.32 };

type Puff = {
  x: number;
  y: number;
  /** Progress at which the puff leaves the smokestack, and at which it has faded. */
  born: number;
  gone: number;
  drift: { x: number; y: number };
};

/** Smoke left behind by the locomotive while it is on the grid. */
function smokePuffs(
  points: readonly RoutePoint[],
  travel: number,
  durationMs: number,
): Puff[] {
  const length = points[points.length - 1]!.distance;
  const first = LEAD_CELLS;
  const last = length - LEAD_CELLS;
  const count = Math.min(MAX_PUFFS, Math.max(1, Math.floor((last - first) / SMOKE_SPACING)));
  const life = Math.min(0.4, SMOKE_LIFE_MS / durationMs);

  return Array.from({ length: count }, (_, index) => {
    const distance = first + ((last - first) * (index + 0.5)) / count;
    const chimney = pointAtDistance(points, distance + CHIMNEY_OFFSET);
    const born = distance / travel;
    const jitter = (((index * 37) % 7) - 3) * 0.04;
    return {
      x: chimney.x,
      y: chimney.y,
      born,
      gone: Math.min(1, born + life),
      drift: { x: WIND.x + jitter, y: WIND.y - Math.abs(jitter) },
    };
  });
}

function SmokePuff({
  puff,
  progress,
  cellSize,
}: {
  puff: Puff;
  progress: Animated.Value;
  cellSize: number;
}) {
  const styles = useStyles();
  const size = PUFF_SIZE * cellSize;
  const inputRange = [puff.born, puff.born + (puff.gone - puff.born) * 0.15, puff.gone];
  const along = (values: number[]) =>
    progress.interpolate({ extrapolate: 'clamp', inputRange, outputRange: values });

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.puff,
        {
          borderRadius: size / 2,
          borderWidth: Math.max(1, cellSize * 0.025),
          height: size,
          left: puff.x * cellSize - size / 2,
          top: puff.y * cellSize - size / 2,
          width: size,
          opacity: along([0, 0.95, 0]),
          transform: [
            { translateX: along([0, puff.drift.x * 0.2, puff.drift.x].map((v) => v * cellSize)) },
            { translateY: along([0, puff.drift.y * 0.2, puff.drift.y].map((v) => v * cellSize)) },
            { scale: along([0.4, 0.9, 1.9]) },
          ],
        },
      ]}
    />
  );
}

/** Cars are drawn from above, heading east, on a 64×40 canvas. */
function CarSprite({ kind, livery }: { kind: CarKind; livery: TrainLivery }) {
  const c = useColors();
  return (
    <Svg height="100%" viewBox="0 0 64 40" width="100%">
      <G stroke={c.outline} strokeLinejoin="round" strokeWidth={3}>
        {kind === 'locomotive' ? (
          <>
            <Rect fill={livery.iron} height={28} rx={8} width={60} x={2} y={6} />
            <Rect fill={livery.body} height={22} rx={10} width={40} x={21} y={9} />
            <Rect fill={livery.trim} height={22} strokeWidth={2} width={4} x={32} y={9} />
            <Rect fill={livery.trim} height={22} strokeWidth={2} width={4} x={43} y={9} />
            <Circle cx={53} cy={20} fill={livery.iron} r={5.5} />
            <Rect fill={livery.bodyDark} height={32} rx={6} width={22} x={3} y={4} />
            <Rect fill={livery.window} height={20} rx={3} strokeWidth={2} width={8} x={14} y={10} />
          </>
        ) : (
          <>
            <Rect fill={livery.iron} height={8} rx={3} strokeWidth={2} width={10} x={52} y={16} />
            <Rect
              fill={kind === 'tender' ? livery.tender : livery.trim}
              height={30}
              rx={7}
              width={54}
              x={3}
              y={5}
            />
            <Rect
              fill={kind === 'tender' ? c.coal : livery.body}
              height={18}
              rx={4}
              strokeWidth={2}
              width={40}
              x={10}
              y={11}
            />
          </>
        )}
      </G>
      {kind === 'locomotive' ? (
        <>
          <Circle cx={60} cy={20} fill="#FFF6C2" r={3} stroke={c.outline} strokeWidth={1.5} />
          <Rect fill={c.white} height={3} opacity={0.4} rx={1.5} width={22} x={24} y={12} />
        </>
      ) : (
        <Rect fill={c.white} height={3} opacity={0.4} rx={1.5} width={34} x={8} y={8} />
      )}
    </Svg>
  );
}

/** Where one car stands as the shared 0→1 progress runs, given its place in the train. */
function carTrack(points: readonly RoutePoint[], offset: number, travel: number) {
  const inputRange: number[] = [];
  const track: RoutePoint[] = [];
  const first = points[0]!;
  const last = points[points.length - 1]!;

  if (offset > 0) {
    inputRange.push(0);
    track.push(first);
  }
  points.forEach((point) => {
    inputRange.push((point.distance + offset) / travel);
    track.push(point);
  });
  if (inputRange[inputRange.length - 1]! < 1 - 1e-9) {
    inputRange.push(1);
    track.push(last);
  }

  return { inputRange, track };
}

/**
 * Drives a little train along the finished track, from the entry to the exit,
 * over a grid of `columns × rows` cells of `cellSize` pixels. Calls
 * `onArrived` once the whole train has left the grid.
 */
export function TrainRun({
  puzzle,
  grid,
  cellSize,
  onArrived,
  soundEnabled = true,
  livery = DEFAULT_TRAIN_LIVERY,
}: {
  puzzle: PuzzleDefinition;
  grid: Grid;
  cellSize: number;
  onArrived: () => void;
  soundEnabled?: boolean;
  livery?: TrainLivery;
}) {
  const styles = useStyles();
  const reduceMotion = useReduceMotion();
  const progress = useRef(new Animated.Value(0)).current;
  const onArrivedRef = useRef(onArrived);
  onArrivedRef.current = onArrived;
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  const points = useMemo(() => {
    const route = traceRoute(puzzle, grid);
    return route ? routePoints(puzzle, route, LEAD_CELLS) : null;
  }, [grid, puzzle]);
  const length = points?.[points.length - 1]?.distance ?? 0;
  const travel = length + CAR_GAP * (CARS.length - 1);
  const durationMs = Math.min(MAX_DURATION_MS, Math.max(MIN_DURATION_MS, travel * MS_PER_CELL));
  const puffs = useMemo(
    () => (points ? smokePuffs(points, travel, durationMs) : []),
    [durationMs, points, travel],
  );

  useEffect(() => {
    if (!points || reduceMotion) {
      onArrivedRef.current();
      return undefined;
    }

    progress.setValue(0);
    let pause: ReturnType<typeof setTimeout> | undefined;
    const animation = Animated.timing(progress, {
      duration: durationMs,
      easing: Easing.inOut(Easing.quad),
      toValue: 1,
      useNativeDriver: true,
    });
    playSound('choo', soundEnabledRef.current);
    animation.start(({ finished }) => {
      if (finished) {
        pause = setTimeout(() => onArrivedRef.current(), ARRIVAL_PAUSE_MS);
      }
    });
    return () => {
      animation.stop();
      if (pause) {
        clearTimeout(pause);
      }
    };
  }, [durationMs, points, progress, reduceMotion]);

  if (!points || reduceMotion) {
    return null;
  }

  const carLength = CAR_LENGTH * cellSize;
  const carWidth = CAR_WIDTH * cellSize;

  return (
    // Swallows touches so the finished grid cannot be edited under the train,
    // and clips the cars so they roll in and out from behind the grid's edge.
    <View
      onStartShouldSetResponder={() => true}
      style={[
        styles.overlay,
        { height: puzzle.rows * cellSize, width: puzzle.columns * cellSize },
      ]}
      testID="train-run"
    >
      {CARS.map((kind, carIndex) => {
        const { inputRange, track } = carTrack(points, carIndex * CAR_GAP, travel);
        return (
          <Animated.View
            key={kind}
            pointerEvents="none"
            style={[
              styles.car,
              {
                height: carWidth,
                left: -carLength / 2,
                top: -carWidth / 2,
                width: carLength,
                transform: [
                  {
                    translateX: progress.interpolate({
                      inputRange,
                      outputRange: track.map((point) => point.x * cellSize),
                    }),
                  },
                  {
                    translateY: progress.interpolate({
                      inputRange,
                      outputRange: track.map((point) => point.y * cellSize),
                    }),
                  },
                  {
                    rotate: progress.interpolate({
                      inputRange,
                      outputRange: track.map((point) => `${point.angle}deg`),
                    }),
                  },
                ],
              },
            ]}
          >
            <CarSprite kind={kind} livery={livery} />
          </Animated.View>
        );
      })}
      {puffs.map((puff, index) => (
        <SmokePuff cellSize={cellSize} key={`puff-${index}`} progress={progress} puff={puff} />
      ))}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  overlay: {
    left: 0,
    overflow: 'hidden',
    position: 'absolute',
    top: 0,
  },
  car: {
    position: 'absolute',
  },
  puff: {
    backgroundColor: c.smoke,
    borderColor: c.cloudShade,
    position: 'absolute',
  },
}));
