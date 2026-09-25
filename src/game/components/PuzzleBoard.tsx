import React, { useRef, useState } from 'react';
import {
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { AppLanguage, DEFAULT_LANGUAGE, t } from '../../app/locale';
import { theme } from '../../app/theme';
import { playLightHaptic } from '../haptics';
import {
  GridAnalysis,
  cellKey,
  isFixedCell,
  isRailPlacementInvalid,
  positionForIndex,
} from '../rules';
import { drawPathGrid } from '../reducer';
import {
  CellState,
  GameTool,
  Grid,
  Position,
  PuzzleDefinition,
} from '../types';
import { TrackCell } from './TrackCell';

type PuzzleBoardProps = {
  puzzle: PuzzleDefinition;
  grid: Grid;
  analysis: GridAnalysis;
  selectedTool: GameTool;
  onCellPress: (index: number) => void;
  onFixedRailPress: () => void;
  onDragPath: (indices: number[]) => void;
  language?: AppLanguage;
  vibrationEnabled?: boolean;
};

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

function countColor(status: 'under' | 'match' | 'over') {
  if (status === 'match') {
    return theme.gameHud.green;
  }
  if (status === 'over') {
    return theme.gameHud.signalRed;
  }
  return theme.gameHud.muted;
}

function safeCell(cell: CellState | undefined): CellState {
  return cell ?? { kind: 'unknown' };
}

function cellsEqual(first: CellState | undefined, second: CellState | undefined) {
  if (!first || !second || first.kind !== second.kind) {
    return first === second;
  }
  if (first.kind === 'placeholder') {
    return second.kind === 'placeholder' && first.incoming === second.incoming;
  }
  if (first.kind === 'rail') {
    return (
      second.kind === 'rail' &&
      first.connections.length === second.connections.length &&
      first.connections.every((direction) => second.connections.includes(direction))
    );
  }
  return true;
}

export function PuzzleBoard({
  puzzle,
  grid,
  analysis,
  selectedTool,
  onCellPress,
  onFixedRailPress,
  onDragPath,
  language = DEFAULT_LANGUAGE,
  vibrationEnabled = true,
}: PuzzleBoardProps) {
  const { height, width } = useWindowDimensions();
  const boardSize = Math.max(220, Math.min(430, width - 32, height - 260));
  const clueSize = Math.min(48, Math.max(38, Math.round(boardSize * 0.112)));
  const boardInset = 2;
  const gridAreaSize = boardSize - boardInset * 2 - clueSize;
  const cellSize = Math.floor(
    Math.min(gridAreaSize / puzzle.columns, gridAreaSize / puzzle.rows),
  );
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
  const [dragPath, setDragPath] = useState<number[] | null>(null);
  const interactionRef = useRef({
    puzzle,
    grid,
    vibrationEnabled,
    cellSize,
    clueSize,
    onCellPress,
    onFixedRailPress,
    onDragPath,
    selectedTool,
  });
  interactionRef.current = {
    puzzle,
    grid,
    vibrationEnabled,
    cellSize,
    clueSize,
    onCellPress,
    onFixedRailPress,
    onDragPath,
    selectedTool,
  };

  const updateDragPath = (nextPath: number[]) => {
    dragPathRef.current = nextPath;
    setDragPath(nextPath);
  };

  const appendPathIndex = (index: number) => {
    const path = dragPathRef.current;
    if (!path) {
      return;
    }

    const existingPosition = path.lastIndexOf(index);
    const nextPath =
      existingPosition === path.length - 1
        ? path
        : existingPosition >= 0
          ? path.slice(0, existingPosition + 1)
          : [...path, index];
    if (nextPath !== path) {
      if (existingPosition < 0) {
        const {
          grid: currentGrid,
          puzzle: currentPuzzle,
          vibrationEnabled: shouldVibrate,
        } = interactionRef.current;
        const previewGrid = drawPathGrid(currentPuzzle, currentGrid, nextPath);
        const newlyPlacedIndices = path.length === 1 ? [path[0], index] : [index];
        let playedHaptic = false;

        newlyPlacedIndices.forEach((placedIndex) => {
          if (
            placedIndex !== undefined &&
            !isFixedCell(currentPuzzle, placedIndex) &&
            !cellsEqual(currentGrid[placedIndex], previewGrid[placedIndex])
          ) {
            playLightHaptic(shouldVibrate);
            playedHaptic = true;
          }
        });

        if (
          !playedHaptic &&
          isFixedCell(currentPuzzle, index) &&
          previewGrid !== currentGrid
        ) {
          playLightHaptic(shouldVibrate);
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
    if (__DEV__) {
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
      if (__DEV__) {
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
    if (__DEV__) {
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
    if (__DEV__) {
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
      if (__DEV__) {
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

    if (__DEV__) {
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
    if (__DEV__) {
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
    onCellPress(index);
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

  const displayGrid =
    dragPath && dragToolRef.current === 'rail'
      ? drawPathGrid(puzzle, grid, dragPath)
      : grid;

  return (
    <View style={styles.boardContainer}>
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
            <Svg height={trainSize} viewBox="0 0 64 64" width={trainSize}>
              <Path
                d="M16 13h31a5 5 0 0 1 5 5v28H12V18a5 5 0 0 1 4-5Z"
                fill={theme.gameHud.panel}
                stroke={theme.gameHud.ink}
                strokeWidth={3}
              />
              <Path
                d="M19 19h10v11H19zm15 0h10v11H34z"
                fill={theme.gameHud.panel}
                stroke={theme.gameHud.ink}
                strokeWidth={2}
              />
              <Path
                d="M12 38h40M19 46l-5 7m33-7 5 7M20 37v8m22-8v8M23 8h14m-10 0v5"
                fill="none"
                stroke={theme.gameHud.ink}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={3}
              />
              <Circle cx={22} cy={47} fill={theme.gameHud.ink} r={4} />
              <Circle cx={42} cy={47} fill={theme.gameHud.ink} r={4} />
            </Svg>
          </View>
          <View style={[styles.columnClues, { width: boardWidth }]}>
            {puzzle.columnClues.map((clue, index) => (
              <View
                key={`column-clue-${index}`}
                style={[styles.columnClueCell, { height: clueSize, width: cellSize }]}
              >
                <Text
                  accessibilityLabel={t(language, 'columnClueAccessibility', {
                    column: index + 1,
                    clue,
                  })}
                  style={[
                    styles.clue,
                    {
                      color: countColor(analysis.columnCounts[index]?.status ?? 'under'),
                      fontSize: clueFontSize,
                    },
                  ]}
                >
                  {clue}
                </Text>
              </View>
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
              <View style={[styles.rowClueCell, { height: cellSize, width: clueSize }]}>
                <Text
                  accessibilityLabel={t(language, 'rowClueAccessibility', {
                    row: row + 1,
                    clue,
                  })}
                  style={[
                    styles.clue,
                    {
                      color: countColor(analysis.rowCounts[row]?.status ?? 'under'),
                      fontSize: clueFontSize,
                    },
                  ]}
                >
                  {clue}
                </Text>
              </View>
              <View style={styles.cellsRow}>
                {Array.from({ length: puzzle.columns }, (_, column) => {
                  const position = { row, column };
                  const index = row * puzzle.columns + column;
                  const endpoint = endpointForPosition(position, puzzle);
                  const fixed = isFixedCell(puzzle, index);
                  return (
                    <TrackCell
                      key={`${row}-${column}`}
                      cell={safeCell(displayGrid[index])}
                      endpoint={endpoint}
                      fixed={fixed}
                      invalid={!fixed && isRailPlacementInvalid(puzzle, displayGrid, index)}
                      language={language}
                      cancelable={selectedTool !== 'rail'}
                      onDragEnd={handleDragEnd}
                      onDragMove={handleDragMove}
                      onDragStart={(pageX, pageY, locationX, locationY) =>
                        handleDragStart(index, pageX, pageY, locationX, locationY)
                      }
                      onPress={() => handleCellPress(index)}
                      position={position}
                      size={cellSize}
                    />
                  );
                })}
              </View>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  boardContainer: {
    alignItems: 'center',
  },
  boardShell: {
    alignSelf: 'center',
    backgroundColor: theme.gameHud.panel,
    borderColor: theme.gameHud.outline,
    borderRadius: 4,
    borderWidth: 1.5,
    elevation: 2,
    overflow: 'visible',
    position: 'relative',
    shadowColor: theme.gameHud.outline,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.12,
    shadowRadius: 0,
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
    backgroundColor: theme.gameHud.fixed,
    borderBottomColor: theme.gameHud.outline,
    borderBottomWidth: 2,
    borderColor: theme.gameHud.panel,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
  },
  trainCorner: {
    alignItems: 'center',
    backgroundColor: theme.gameHud.fixed,
    borderBottomColor: theme.gameHud.outline,
    borderBottomWidth: 2,
    borderColor: theme.gameHud.panel,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
  },
  boardRow: {
    flexDirection: 'row',
  },
  rowsTouchArea: {
    position: 'absolute',
  },
  cellsRow: {
    flexDirection: 'row',
  },
  rowClueCell: {
    alignItems: 'center',
    backgroundColor: theme.gameHud.fixed,
    borderRightColor: theme.gameHud.outline,
    borderRightWidth: 2,
    borderColor: theme.gameHud.panel,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
  },
  clue: {
    color: theme.gameHud.outline,
    fontSize: theme.text.clue,
    fontWeight: '900',
    textAlign: 'center',
  },
});
