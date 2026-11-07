import { useMemo, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Svg, { Circle, G, Rect } from 'react-native-svg';

import { AppLanguage, DEFAULT_LANGUAGE, t } from '../../app/locale';
import { Palette } from '../../app/theme';
import { makeStyles, useColors } from '../../app/ThemeProvider';
import { theme } from '../../app/theme';
import { DEBUG_DRAG } from '../debug';
import { playLightHaptic } from '../haptics';
import { playSound } from '../sounds';
import {
  GridAnalysis,
  cellKey,
  getTerrain,
  isFixedCell,
  isRailPlacementInvalid,
  positionForIndex,
  sameCell,
} from '../rules';
import { drawPathGrid } from '../reducer';
import {
  CellState,
  GameTool,
  Grid,
  Position,
  PuzzleDefinition,
} from '../types';
import { CartoonTrain } from '../../components/CartoonTrain';
import { DEFAULT_LOOK, EquippedLook } from '../../content/cosmetics';
import { TrackCell } from './TrackCell';
import { TrainRun } from './TrainRun';

type PuzzleBoardProps = {
  puzzle: PuzzleDefinition;
  grid: Grid;
  analysis: GridAnalysis;
  selectedTool: GameTool;
  onCellPress: (index: number) => void;
  onFixedRailPress: () => void;
  onDragPath: (indices: number[]) => void;
  /** A met clue was tapped: its line's untouched cells can be marked empty. */
  onCluePress?: (axis: 'row' | 'column', index: number) => void;
  language?: AppLanguage;
  vibrationEnabled?: boolean;
  soundEnabled?: boolean;
  /** Setting: a stroke that retraces laid track takes it up. */
  reverseDragErases?: boolean;
  /** Colours of the chunky frame around the board (defaults to the meadow red). */
  frame?: { face: string; edge: string };
  /** Runs the train along the finished track, then calls `onTrainArrived`. */
  trainRunning?: boolean;
  onTrainArrived?: () => void;
  /** The player's equipped rails, paint, locomotive and smoke; the defaults otherwise. */
  look?: EquippedLook;
  /** Height of extra content the screen shows around the board, beyond the usual game HUD. */
  reservedHeight?: number;
};

/** Frame padding plus its border, on each side of the board. */
const FRAME_THICKNESS = 10;
const FRAME_DEPTH = 6;
/**
 * Shortest gap between two placement clicks while dragging. A fast swipe lays
 * a rail every few milliseconds, and a native sound plus haptic for each one
 * backs up the JS thread; at this rate it still reads as one click per rail.
 */
const PLACE_FEEDBACK_INTERVAL_MS = 45;

/** Board, clue strip and cell sizes for a puzzle on a screen of the given size. */
export function getBoardMetrics(
  screenWidth: number,
  screenHeight: number,
  rows: number,
  columns: number,
  reservedHeight = 0,
) {
  const boardSize = Math.max(
    220,
    Math.min(430, screenWidth - 32 - FRAME_THICKNESS * 2, screenHeight - 290 - reservedHeight),
  );
  const clueSize = Math.min(48, Math.max(38, Math.round(boardSize * 0.112)));
  const boardInset = 2;
  const gridAreaSize = boardSize - boardInset * 2 - clueSize;
  const cellSize = Math.floor(Math.min(gridAreaSize / columns, gridAreaSize / rows));
  return { boardInset, boardSize, cellSize, clueSize };
}

function endpointForPosition(
  position: Position,
  puzzle: PuzzleDefinition,
): 'entry' | 'exit' | undefined {
  if (cellKey(position) === cellKey(puzzle.entry.position)) {
    return 'entry';
  }
  if (cellKey(position) === cellKey(puzzle.exit.position)) {
    return 'exit';
  }
  return undefined;
}

function countColor(c: Palette, status: 'under' | 'match' | 'over') {
  if (status === 'match') {
    return c.statusDone;
  }
  if (status === 'over') {
    return c.trainRed;
  }
  return c.text;
}

function safeCell(cell: CellState | undefined): CellState {
  return cell ?? { kind: 'unknown' };
}

/** Whether three cells in a row form a straight line (both steps on one axis). */
function sameAxis(columns: number, first: number, middle: number, last: number): boolean {
  const rowStep = (from: number, to: number) => Math.abs(to - from) === columns;
  return rowStep(first, middle) === rowStep(middle, last);
}

/**
 * Coming back onto a bridge across its first pass crosses it rather than
 * rewinding the stroke, so a route can loop over itself in one gesture.
 */
function crossesBridge(
  puzzle: PuzzleDefinition,
  path: readonly number[],
  index: number,
  earlierPosition: number,
): boolean {
  const before = path[earlierPosition - 1];
  const after = path[earlierPosition + 1];
  const last = path[path.length - 1];
  if (
    getTerrain(puzzle, index) !== 'bridge' ||
    before === undefined ||
    after === undefined ||
    last === undefined ||
    path.indexOf(index) !== earlierPosition
  ) {
    return false;
  }
  const firstPassVertical = Math.abs(after - before) === puzzle.columns * 2;
  const approachVertical = Math.abs(index - last) === puzzle.columns;
  return firstPassVertical !== approachVertical && sameAxis(puzzle.columns, before, index, after);
}

export function PuzzleBoard({
  puzzle,
  grid,
  analysis,
  selectedTool,
  onCellPress,
  onFixedRailPress,
  onDragPath,
  onCluePress,
  language = DEFAULT_LANGUAGE,
  vibrationEnabled = true,
  soundEnabled = true,
  reverseDragErases = false,
  frame,
  trainRunning = false,
  onTrainArrived = () => undefined,
  look = DEFAULT_LOOK,
  reservedHeight = 0,
}: PuzzleBoardProps) {
  const c = useColors();
  const styles = useStyles();
  const { height, width } = useWindowDimensions();
  const { boardInset, cellSize, clueSize } = getBoardMetrics(
    width,
    height,
    puzzle.rows,
    puzzle.columns,
    reservedHeight,
  );
  const train = look.train;
  const clueFontSize = Math.min(32, Math.max(18, Math.round(cellSize * 0.5)));
  const trainSize = Math.min(32, Math.round(clueSize * 0.72));
  const boardWidth = cellSize * puzzle.columns;
  const boardHeight = cellSize * puzzle.rows;
  const boardRef = useRef<View>(null);
  const originRef = useRef({ x: 0, y: 0 });
  const activeDragRef = useRef(false);
  const originReadyRef = useRef(false);
  const originMeasuringRef = useRef(false);
  const gestureVersionRef = useRef(0);
  const pendingPointRef = useRef<{ x: number; y: number } | null>(null);
  const dragStartPointRef = useRef<{ x: number; y: number } | null>(null);
  const dragStartIndexRef = useRef<number | null>(null);
  const draggingRef = useRef(false);
  const lastTouchPointRef = useRef<{ x: number; y: number } | null>(null);
  const lastIndexRef = useRef<number | null>(null);
  const dragToolRef = useRef<GameTool>('rail');
  const dragPathRef = useRef<number[] | null>(null);
  const ignoreNextPressRef = useRef(false);
  const lastPlaceFeedbackAtRef = useRef(Number.NEGATIVE_INFINITY);
  const [dragPath, setDragPath] = useState<number[] | null>(null);
  const interactionRef = useRef({
    puzzle,
    grid,
    vibrationEnabled,
    soundEnabled,
    cellSize,
    clueSize,
    onCellPress,
    onFixedRailPress,
    onDragPath,
    selectedTool,
    reverseDragErases,
  });
  interactionRef.current = {
    puzzle,
    grid,
    vibrationEnabled,
    soundEnabled,
    cellSize,
    clueSize,
    onCellPress,
    onFixedRailPress,
    onDragPath,
    selectedTool,
    reverseDragErases,
  };

  const updateDragPath = (nextPath: number[]) => {
    dragPathRef.current = nextPath;
    setDragPath(nextPath);
  };

  const playPlaceFeedback = () => {
    const now = Date.now();
    if (now - lastPlaceFeedbackAtRef.current < PLACE_FEEDBACK_INTERVAL_MS) {
      return;
    }
    lastPlaceFeedbackAtRef.current = now;
    const { vibrationEnabled: shouldVibrate, soundEnabled: shouldPlaySound } =
      interactionRef.current;
    playLightHaptic(shouldVibrate);
    playSound('place', shouldPlaySound);
  };

  const appendPathIndex = (index: number) => {
    const path = dragPathRef.current;
    if (!path) {
      return;
    }

    const lastPosition = path.lastIndexOf(index);
    const crossing =
      lastPosition >= 0 &&
      lastPosition !== path.length - 1 &&
      crossesBridge(interactionRef.current.puzzle, path, index, lastPosition);
    const existingPosition = crossing ? -1 : lastPosition;
    const nextPath =
      existingPosition === path.length - 1
        ? path
        : existingPosition >= 0
          ? path.slice(0, existingPosition + 1)
          : [...path, index];
    if (nextPath !== path) {
      if (existingPosition < 0) {
        const { grid: currentGrid, puzzle: currentPuzzle } =
          interactionRef.current;
        const previewGrid = drawPathGrid(
          currentPuzzle,
          currentGrid,
          nextPath,
          interactionRef.current.reverseDragErases,
        );
        const newlyPlacedIndices = path.length === 1 ? [path[0], index] : [index];
        const placedRail = newlyPlacedIndices.some(
          (placedIndex) =>
            placedIndex !== undefined &&
            !isFixedCell(currentPuzzle, placedIndex) &&
            !sameCell(currentGrid[placedIndex], previewGrid[placedIndex]),
        );

        if (
          placedRail ||
          (isFixedCell(currentPuzzle, index) && previewGrid !== currentGrid)
        ) {
          playPlaceFeedback();
        }
      }
      updateDragPath(nextPath);
    }
  };

  const extendPathToIndex = (index: number, horizontalFirst: boolean) => {
    const path = dragPathRef.current;
    const lastPathIndex = path?.[path.length - 1];
    if (lastPathIndex === undefined) {
      return;
    }

    const currentPosition = positionForIndex(
      interactionRef.current.puzzle,
      lastPathIndex,
    );
    const targetPosition = positionForIndex(
      interactionRef.current.puzzle,
      index,
    );
    let row = currentPosition.row;
    let column = currentPosition.column;
    while (row !== targetPosition.row || column !== targetPosition.column) {
      if (
        column !== targetPosition.column &&
        (horizontalFirst || row === targetPosition.row)
      ) {
        column += Math.sign(targetPosition.column - column);
      } else {
        row += Math.sign(targetPosition.row - row);
      }
      appendPathIndex(
        row * interactionRef.current.puzzle.columns + column,
      );
    }
  };

  const paintAtPoint = (pageX: number, pageY: number) => {
    const {
      puzzle: currentPuzzle,
      cellSize: currentCellSize,
    } = interactionRef.current;
    const column = Math.floor(
      (pageX - originRef.current.x) / currentCellSize,
    );
    const row = Math.floor((pageY - originRef.current.y) / currentCellSize);
    if (
      row < 0 ||
      row >= currentPuzzle.rows ||
      column < 0 ||
      column >= currentPuzzle.columns
    ) {
      return;
    }

    const index = row * currentPuzzle.columns + column;
    if (lastIndexRef.current === index) {
      return;
    }
    const previousIndex = lastIndexRef.current;
    lastIndexRef.current = index;
    if (DEBUG_DRAG) {
      console.log(
        `[${new Date().toISOString()}] [TrainTrack drag] cellule atteinte`,
        {
          from: previousIndex,
          to: index,
          row,
          column,
          tool: dragToolRef.current,
        },
      );
    }
    if (dragToolRef.current === 'rail') {
      const previousPoint = lastTouchPointRef.current;
      const horizontalFirst =
        !previousPoint ||
        Math.abs(pageX - previousPoint.x) >= Math.abs(pageY - previousPoint.y);
      if (previousIndex !== null) {
        extendPathToIndex(index, horizontalFirst);
      }
      if (DEBUG_DRAG) {
        console.log(
          `[${new Date().toISOString()}] [TrainTrack drag] chemin courant`,
          dragPathRef.current,
        );
      }
    } else {
      interactionRef.current.onCellPress(index);
    }
  };

  const paintBetweenPoints = (pageX: number, pageY: number) => {
    const previousPoint = lastTouchPointRef.current;
    if (!previousPoint) {
      paintAtPoint(pageX, pageY);
      lastTouchPointRef.current = { x: pageX, y: pageY };
      return;
    }

    const distance = Math.max(
      Math.abs(pageX - previousPoint.x),
      Math.abs(pageY - previousPoint.y),
    );
    const steps = Math.max(1, Math.ceil(distance / interactionRef.current.cellSize));
    for (let step = 1; step <= steps; step += 1) {
      const progress = step / steps;
      paintAtPoint(
        previousPoint.x + (pageX - previousPoint.x) * progress,
        previousPoint.y + (pageY - previousPoint.y) * progress,
      );
    }
    lastTouchPointRef.current = { x: pageX, y: pageY };
  };

  const resetGesture = () => {
    gestureVersionRef.current += 1;
    activeDragRef.current = false;
    originReadyRef.current = false;
    originMeasuringRef.current = false;
    pendingPointRef.current = null;
    dragStartPointRef.current = null;
    dragStartIndexRef.current = null;
    draggingRef.current = false;
    lastTouchPointRef.current = null;
    lastIndexRef.current = null;
    dragPathRef.current = null;
    setDragPath(null);
  };

  const activateDrag = (pageX: number, pageY: number) => {
    const startPoint = dragStartPointRef.current;
    const startIndex = dragStartIndexRef.current;
    if (!startPoint || startIndex === null || draggingRef.current) {
      return;
    }

    draggingRef.current = true;
    ignoreNextPressRef.current = true;
    if (DEBUG_DRAG) {
      console.log(
        `[${new Date().toISOString()}] [TrainTrack drag] activé`,
        {
          startIndex,
          target: { x: pageX, y: pageY },
          origin: originRef.current,
          tool: dragToolRef.current,
        },
      );
    }
    lastTouchPointRef.current = startPoint;
    lastIndexRef.current = startIndex;
    if (dragToolRef.current === 'rail') {
      updateDragPath([startIndex]);
    } else {
      interactionRef.current.onCellPress(startIndex);
    }
    paintBetweenPoints(pageX, pageY);
  };

  const measureBoardOrigin = () => {
    const board = boardRef.current;
    if (!board || originMeasuringRef.current || originReadyRef.current) {
      return;
    }

    const gestureVersion = gestureVersionRef.current;
    originMeasuringRef.current = true;
    if (DEBUG_DRAG) {
      console.log(
        `[${new Date().toISOString()}] [TrainTrack drag] mesure de repli demandée`,
      );
    }
    board.measureInWindow((x, y) => {
      if (gestureVersion !== gestureVersionRef.current) {
        return;
      }
      originMeasuringRef.current = false;
      if (!activeDragRef.current) {
        return;
      }

      originRef.current = {
        x: x + interactionRef.current.clueSize,
        y,
      };
      originReadyRef.current = true;
      if (DEBUG_DRAG) {
        console.log(
          `[${new Date().toISOString()}] [TrainTrack drag] origine mesurée`,
          originRef.current,
        );
      }
      const pendingPoint = pendingPointRef.current;
      const startPoint = dragStartPointRef.current;
      if (pendingPoint && startPoint) {
        const distance = Math.max(
          Math.abs(pendingPoint.x - startPoint.x),
          Math.abs(pendingPoint.y - startPoint.y),
        );
        if (distance >= 12) {
          activateDrag(pendingPoint.x, pendingPoint.y);
        }
      }
    });
  };

  const handleDragStart = (
    index: number,
    pageX: number,
    pageY: number,
    locationX: number,
    locationY: number,
  ) => {
    resetGesture();
    ignoreNextPressRef.current = false;
    dragToolRef.current = interactionRef.current.selectedTool;
    activeDragRef.current = true;
    dragStartIndexRef.current = index;
    dragStartPointRef.current = { x: pageX, y: pageY };
    pendingPointRef.current = { x: pageX, y: pageY };

    if (Number.isFinite(locationX) && Number.isFinite(locationY)) {
      const position = positionForIndex(interactionRef.current.puzzle, index);
      originRef.current = {
        x:
          pageX -
          locationX -
          position.column * interactionRef.current.cellSize,
        y: pageY - locationY - position.row * interactionRef.current.cellSize,
      };
      originReadyRef.current = true;
    }

    if (DEBUG_DRAG) {
      console.log(
        `[${new Date().toISOString()}] [TrainTrack drag] départ`,
        {
          index,
          position: positionForIndex(interactionRef.current.puzzle, index),
          fixed: isFixedCell(interactionRef.current.puzzle, index),
          tool: dragToolRef.current,
          page: { x: pageX, y: pageY },
          local: { x: locationX, y: locationY },
          origin: originRef.current,
          originReady: originReadyRef.current,
        },
      );
    }
  };

  const handleDragEnd = (cancelled: boolean) => {
    const path = dragPathRef.current;
    if (DEBUG_DRAG) {
      console.log(
        `[${new Date().toISOString()}] [TrainTrack drag] fin`,
        {
          cancelled,
          dragging: draggingRef.current,
          tool: dragToolRef.current,
          path,
        },
      );
    }
    if (
      draggingRef.current &&
      dragToolRef.current === 'rail' &&
      path &&
      path.length > 1
    ) {
      interactionRef.current.onDragPath(path);
    }
    resetGesture();
  };

  const handleCellPress = (index: number) => {
    if (ignoreNextPressRef.current) {
      ignoreNextPressRef.current = false;
      return;
    }
    if (isFixedCell(interactionRef.current.puzzle, index)) {
      interactionRef.current.onFixedRailPress();
      return;
    }
    interactionRef.current.onCellPress(index);
  };

  const handleDragMove = (pageX: number, pageY: number) => {
    if (!activeDragRef.current) {
      return;
    }
    pendingPointRef.current = { x: pageX, y: pageY };
    const startPoint = dragStartPointRef.current;
    if (!startPoint) {
      return;
    }

    const distance = Math.max(
      Math.abs(pageX - startPoint.x),
      Math.abs(pageY - startPoint.y),
    );
    if (distance < 12) {
      return;
    }
    if (!originReadyRef.current) {
      measureBoardOrigin();
      return;
    }
    if (!draggingRef.current) {
      activateDrag(pageX, pageY);
      return;
    }
    paintBetweenPoints(pageX, pageY);
  };

  // The handlers above only read refs, but a memoized cell must receive the
  // same function on every render or it would redraw anyway.
  const latestHandlersRef = useRef({
    handleCellPress,
    handleDragEnd,
    handleDragMove,
    handleDragStart,
  });
  latestHandlersRef.current = {
    handleCellPress,
    handleDragEnd,
    handleDragMove,
    handleDragStart,
  };
  const [cellHandlers] = useState(() => ({
    onPress: (index: number) => latestHandlersRef.current.handleCellPress(index),
    onDragEnd: (cancelled: boolean) =>
      latestHandlersRef.current.handleDragEnd(cancelled),
    onDragMove: (pageX: number, pageY: number) =>
      latestHandlersRef.current.handleDragMove(pageX, pageY),
    onDragStart: (
      index: number,
      pageX: number,
      pageY: number,
      locationX: number,
      locationY: number,
    ) =>
      latestHandlersRef.current.handleDragStart(
        index,
        pageX,
        pageY,
        locationX,
        locationY,
      ),
  }));

  const cellLayout = useMemo(
    () =>
      Array.from({ length: puzzle.rows * puzzle.columns }, (_, index) => {
        const position = positionForIndex(puzzle, index);
        return {
          position,
          endpoint: endpointForPosition(position, puzzle),
          fixed: isFixedCell(puzzle, index),
          terrain: getTerrain(puzzle, index),
        };
      }),
    [puzzle],
  );
  const displayGrid = useMemo(
    () =>
      dragPath && dragToolRef.current === 'rail'
        ? drawPathGrid(puzzle, grid, dragPath, reverseDragErases)
        : grid,
    [dragPath, grid, puzzle, reverseDragErases],
  );
  const invalidCells = useMemo(
    () =>
      cellLayout.map(
        ({ fixed }, index) =>
          !fixed && isRailPlacementInvalid(puzzle, displayGrid, index),
      ),
    [cellLayout, displayGrid, puzzle],
  );

  return (
    <View style={styles.boardContainer}>
      <View style={[styles.frame, { backgroundColor: frame?.edge ?? c.ribbonDark }]}>
        <View style={[styles.frameFace, { backgroundColor: frame?.face ?? c.ribbon }]}>
          <View pointerEvents="none" style={styles.frameGloss} />
          <View
            style={[
              styles.boardShell,
              {
                height: clueSize + boardHeight + boardInset * 2,
                width: clueSize + boardWidth + boardInset * 2,
              },
            ]}
          >
            <View
              style={[
                styles.columnCluesRow,
                {
                  height: clueSize,
                  left: boardInset,
                  top: boardInset,
                  width: clueSize + boardWidth,
                },
              ]}
            >
              <View
                accessibilityLabel={t(language, 'train')}
                style={[styles.trainCorner, { height: clueSize, width: clueSize }]}
              >
                {look.model !== 'steam' ? (
                  <CartoonTrain
                    animated={false}
                    groundSpeed={1}
                    livery={train}
                    model={look.model}
                    smokeMode="none"
                    width={trainSize * 1.3}
                  />
                ) : (
                  <Svg height={trainSize} viewBox="0 0 64 64" width={trainSize}>
                    <G stroke={c.outline} strokeLinejoin="round" strokeWidth={3.5}>
                      <Rect fill={train.iron} height={8} rx={3} width={52} x={6} y={42} />
                      <Rect fill={train.body} height={26} rx={6} width={34} x={24} y={20} />
                      <Rect fill={train.body} height={38} rx={4} width={20} x={6} y={8} />
                      <Rect fill={train.window} height={12} rx={3} strokeWidth={2.5} width={11} x={10.5} y={14} />
                      <Rect fill={train.iron} height={16} rx={2} width={9} x={43} y={6} />
                      <Rect fill={train.trim} height={26} strokeWidth={2.5} width={5} x={34} y={20} />
                      <Circle cx={17} cy={52} fill={train.body} r={7} />
                      <Circle cx={45} cy={52} fill={train.body} r={7} />
                    </G>
                    <Circle cx={17} cy={52} fill={train.trim} r={2.4} />
                    <Circle cx={45} cy={52} fill={train.trim} r={2.4} />
                  </Svg>
                )}
              </View>
              <View style={[styles.columnClues, { width: boardWidth }]}>
                {puzzle.columnClues.map((clue, index) => (
                  <Pressable
                    key={`column-clue-${index}`}
                    accessibilityHint={
                      analysis.columnCounts[index]?.status === 'match'
                        ? t(language, 'clueFillHint')
                        : undefined
                    }
                    disabled={
                      trainRunning ||
                      !onCluePress ||
                      analysis.columnCounts[index]?.status !== 'match'
                    }
                    onPress={() => onCluePress?.('column', index)}
                    style={[styles.columnClueCell, { height: clueSize, width: cellSize }]}
                    testID={`column-clue-${index}`}
                  >
                    <Text
                      accessibilityLabel={t(language, 'columnClueAccessibility', {
                        column: index + 1,
                        clue,
                      })}
                      style={[
                        styles.clue,
                        {
                          color: countColor(c, analysis.columnCounts[index]?.status ?? 'under'),
                          fontSize: clueFontSize,
                        },
                      ]}
                    >
                      {clue}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
            <View
              ref={boardRef}
              style={[
                styles.rowsTouchArea,
                {
                  height: boardHeight,
                  left: boardInset,
                  top: clueSize + boardInset,
                  width: clueSize + boardWidth,
                },
              ]}
            >
              {puzzle.rowClues.map((clue, row) => (
                <View key={`row-${row}`} style={styles.boardRow}>
                  <Pressable
                    accessibilityHint={
                      analysis.rowCounts[row]?.status === 'match'
                        ? t(language, 'clueFillHint')
                        : undefined
                    }
                    disabled={
                      trainRunning ||
                      !onCluePress ||
                      analysis.rowCounts[row]?.status !== 'match'
                    }
                    onPress={() => onCluePress?.('row', row)}
                    style={[styles.rowClueCell, { height: cellSize, width: clueSize }]}
                    testID={`row-clue-${row}`}
                  >
                    <Text
                      accessibilityLabel={t(language, 'rowClueAccessibility', {
                        row: row + 1,
                        clue,
                      })}
                      style={[
                        styles.clue,
                        {
                          color: countColor(c, analysis.rowCounts[row]?.status ?? 'under'),
                          fontSize: clueFontSize,
                        },
                      ]}
                    >
                      {clue}
                    </Text>
                  </Pressable>
                  <View style={styles.cellsRow}>
                    {Array.from({ length: puzzle.columns }, (_, column) => {
                      const index = row * puzzle.columns + column;
                      const { endpoint, fixed, position, terrain } = cellLayout[index]!;
                      return (
                        <TrackCell
                          key={`${row}-${column}`}
                          cell={safeCell(displayGrid[index])}
                          endpoint={endpoint}
                          fixed={fixed}
                          index={index}
                          invalid={invalidCells[index]}
                          language={language}
                          cancelable={selectedTool !== 'rail'}
                          onDragEnd={cellHandlers.onDragEnd}
                          onDragMove={cellHandlers.onDragMove}
                          onDragStart={cellHandlers.onDragStart}
                          onPress={cellHandlers.onPress}
                          position={position}
                          railLivery={look.rail}
                          size={cellSize}
                          terrain={terrain}
                        />
                      );
                    })}
                  </View>
                </View>
              ))}
            </View>
            {trainRunning ? (
              <View
                style={[
                  styles.trainLayer,
                  { left: clueSize + boardInset, top: clueSize + boardInset },
                ]}
              >
                <TrainRun
                  cellSize={cellSize}
                  grid={grid}
                  onArrived={onTrainArrived}
                  livery={look.train}
                  model={look.model}
                  smoke={look.smoke}
                  puzzle={puzzle}
                  soundEnabled={soundEnabled}
                />
              </View>
            ) : null}
          </View>
        </View>
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  boardContainer: {
    alignItems: 'center',
  },
  frame: {
    borderColor: c.outline,
    borderRadius: 18,
    borderWidth: 3,
    paddingBottom: FRAME_DEPTH,
  },
  frameFace: {
    borderRadius: 15,
    overflow: 'hidden',
    padding: FRAME_THICKNESS - 3,
  },
  frameGloss: {
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    height: FRAME_THICKNESS - 4,
    left: 8,
    position: 'absolute',
    right: 8,
    top: 2,
    borderRadius: 3,
  },
  boardShell: {
    alignSelf: 'center',
    backgroundColor: c.boardCell,
    borderColor: c.outline,
    borderRadius: 6,
    borderWidth: 2.5,
    overflow: 'visible',
    position: 'relative',
  },
  columnCluesRow: {
    flexDirection: 'row',
    position: 'absolute',
  },
  columnClues: {
    flexDirection: 'row',
  },
  columnClueCell: {
    alignItems: 'center',
    backgroundColor: c.boardClue,
    borderBottomColor: c.outline,
    borderBottomWidth: 2.5,
    borderColor: c.boardClueLine,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
  },
  trainCorner: {
    alignItems: 'center',
    backgroundColor: c.boardCorner,
    borderBottomColor: c.outline,
    borderBottomWidth: 2.5,
    borderRightColor: c.outline,
    borderRightWidth: 2.5,
    justifyContent: 'center',
  },
  boardRow: {
    flexDirection: 'row',
  },
  rowsTouchArea: {
    position: 'absolute',
  },
  trainLayer: {
    position: 'absolute',
  },
  cellsRow: {
    flexDirection: 'row',
  },
  rowClueCell: {
    alignItems: 'center',
    backgroundColor: c.boardClue,
    borderRightColor: c.outline,
    borderRightWidth: 2.5,
    borderColor: c.boardClueLine,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
  },
  clue: {
    color: c.text,
    fontSize: theme.text.clue,
    fontVariant: ['tabular-nums'],
    fontWeight: '900',
    textAlign: 'center',
  },
}));
