import { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Rect } from 'react-native-svg';

import { theme } from '../../app/theme';
import { useReduceMotion } from '../../components/menuMotion';
import { RoutePoint, routePoints, traceRoute } from '../trainPath';
import { Grid, PuzzleDefinition } from '../types';

const c = theme.menu;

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

/** Cars are drawn from above, heading east, on a 64×40 canvas. */
function CarSprite({ kind }: { kind: CarKind }) {
  return (
    <Svg height="100%" viewBox="0 0 64 40" width="100%">
      <G stroke={c.outline} strokeLinejoin="round" strokeWidth={3}>
        {kind === 'locomotive' ? (
          <>
            <Rect fill={c.trainIron} height={28} rx={8} width={60} x={2} y={6} />
            <Rect fill={c.trainRed} height={22} rx={10} width={40} x={21} y={9} />
            <Rect fill={c.trainGold} height={22} strokeWidth={2} width={4} x={32} y={9} />
            <Rect fill={c.trainGold} height={22} strokeWidth={2} width={4} x={43} y={9} />
            <Circle cx={53} cy={20} fill={c.trainIron} r={5.5} />
            <Rect fill={c.trainRedDark} height={32} rx={6} width={22} x={3} y={4} />
            <Rect fill={c.trainWindow} height={20} rx={3} strokeWidth={2} width={8} x={14} y={10} />
          </>
        ) : (
          <>
            <Rect fill={c.trainIron} height={8} rx={3} strokeWidth={2} width={10} x={52} y={16} />
            <Rect
              fill={kind === 'tender' ? c.trainBlue : c.trainGold}
              height={30}
              rx={7}
              width={54}
              x={3}
              y={5}
            />
            <Rect
              fill={kind === 'tender' ? c.coal : c.trainRed}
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
}: {
  puzzle: PuzzleDefinition;
  grid: Grid;
  cellSize: number;
  onArrived: () => void;
}) {
  const reduceMotion = useReduceMotion();
  const progress = useRef(new Animated.Value(0)).current;
  const onArrivedRef = useRef(onArrived);
  onArrivedRef.current = onArrived;

  const points = useMemo(() => {
    const route = traceRoute(puzzle, grid);
    return route ? routePoints(puzzle, route, LEAD_CELLS) : null;
  }, [grid, puzzle]);
  const length = points?.[points.length - 1]?.distance ?? 0;
  const travel = length + CAR_GAP * (CARS.length - 1);

  useEffect(() => {
    if (!points || reduceMotion) {
      onArrivedRef.current();
      return undefined;
    }

    progress.setValue(0);
    let pause: ReturnType<typeof setTimeout> | undefined;
    const animation = Animated.timing(progress, {
      duration: Math.min(MAX_DURATION_MS, Math.max(MIN_DURATION_MS, travel * MS_PER_CELL)),
      easing: Easing.inOut(Easing.quad),
      toValue: 1,
      useNativeDriver: true,
    });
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
  }, [points, progress, reduceMotion, travel]);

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
            <CarSprite kind={kind} />
          </Animated.View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    left: 0,
    overflow: 'hidden',
    position: 'absolute',
    top: 0,
  },
  car: {
    position: 'absolute',
  },
});
