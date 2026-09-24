import React, { useRef } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { theme } from '../../app/theme';
import {
  GridAnalysis,
  cellKey,
  isFixedCell,
  isRailPlacementInvalid,
} from '../rules';
import { CellState, Direction, Grid, Position, PuzzleDefinition } from '../types';
import { TrackCell } from './TrackCell';

type PuzzleBoardProps = {
  puzzle: PuzzleDefinition;
  grid: Grid;
  analysis: GridAnalysis;
  onCellPress: (index: number) => void;
};

function endpointForPosition(
  position: Position,
  puzzle: PuzzleDefinition,
): { type: 'entry' | 'exit'; side: Direction } | undefined {
  if (cellKey(position) === cellKey(puzzle.entry.position)) {
    return { type: 'entry', side: puzzle.entry.side };
  }
  if (cellKey(position) === cellKey(puzzle.exit.position)) {
    return { type: 'exit', side: puzzle.exit.side };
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

export function PuzzleBoard({
  puzzle,
  grid,
  analysis,
  onCellPress,
}: PuzzleBoardProps) {
  const { height, width } = useWindowDimensions();
  const boardSize = Math.max(220, Math.min(430, width - 32, height - 260));
  const clueSize = Math.min(48, Math.max(38, Math.round(boardSize * 0.112)));
  const gridAreaSize = boardSize - 4 - clueSize;
  const cellSize = Math.floor(
    Math.min(gridAreaSize / puzzle.columns, gridAreaSize / puzzle.rows),
  );
  const clueFontSize = Math.min(32, Math.max(18, Math.round(cellSize * 0.5)));
  const trainSize = Math.min(32, Math.round(clueSize * 0.72));
  const boardWidth = cellSize * puzzle.columns;
  const boardHeight = cellSize * puzzle.rows;
  const gridOffsetX = (gridAreaSize - boardWidth) / 2;
  const gridOffsetY = (gridAreaSize - boardHeight) / 2;
  const boardRef = useRef<View>(null);
  const originRef = useRef({ x: 0, y: 0 });
  const activeDragRef = useRef(false);
  const originReadyRef = useRef(false);
  const pendingPointRef = useRef<{ x: number; y: number } | null>(null);
  const dragStartPointRef = useRef<{ x: number; y: number } | null>(null);
  const dragStartIndexRef = useRef<number | null>(null);
  const draggingRef = useRef(false);
  const lastTouchPointRef = useRef<{ x: number; y: number } | null>(null);
  const lastIndexRef = useRef<number | null>(null);
  const interactionRef = useRef({ puzzle, cellSize, clueSize, onCellPress });
  interactionRef.current = { puzzle, cellSize, clueSize, onCellPress };

  const paintAtPoint = (pageX: number, pageY: number) => {
    const {
      puzzle: currentPuzzle,
      cellSize: currentCellSize,
      clueSize: currentClueSize,
    } = interactionRef.current;
    const column = Math.floor(
      (pageX - originRef.current.x - currentClueSize) / currentCellSize,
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
    lastIndexRef.current = index;
    interactionRef.current.onCellPress(index);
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
    activeDragRef.current = false;
    originReadyRef.current = false;
    pendingPointRef.current = null;
    dragStartPointRef.current = null;
    dragStartIndexRef.current = null;
    draggingRef.current = false;
    lastTouchPointRef.current = null;
    lastIndexRef.current = null;
  };

  const activateDrag = (pageX: number, pageY: number) => {
    const startPoint = dragStartPointRef.current;
    const startIndex = dragStartIndexRef.current;
    if (!startPoint || startIndex === null || draggingRef.current) {
      return;
    }

    draggingRef.current = true;
    lastTouchPointRef.current = startPoint;
    lastIndexRef.current = startIndex;
    interactionRef.current.onCellPress(startIndex);
    paintBetweenPoints(pageX, pageY);
  };

  const handleDragStart = (index: number, pageX: number, pageY: number) => {
    resetGesture();
    activeDragRef.current = true;
    dragStartIndexRef.current = index;
    dragStartPointRef.current = { x: pageX, y: pageY };
    pendingPointRef.current = { x: pageX, y: pageY };
    boardRef.current?.measureInWindow((x, y) => {
      if (!activeDragRef.current) {
        return;
      }
      originRef.current = { x, y };
      originReadyRef.current = true;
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
      return;
    }
    if (!draggingRef.current) {
      activateDrag(pageX, pageY);
      return;
    }
    paintBetweenPoints(pageX, pageY);
  };

  return (
    <ScrollView
      contentContainerStyle={styles.scrollContent}
      horizontal
      showsHorizontalScrollIndicator={false}
    >
      <View style={[styles.boardShell, { height: boardSize, width: boardSize }]}>
        <View
          style={[
            styles.columnCluesRow,
            {
              height: clueSize,
              left: 0,
              top: gridOffsetY,
              width: clueSize + gridOffsetX + boardWidth,
            },
          ]}
        >
          <View
            accessibilityLabel="Train"
            style={[styles.trainCorner, { height: clueSize, width: clueSize + gridOffsetX }]}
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
                  accessibilityLabel={`Indice colonne ${index + 1} : ${clue}`}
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
              left: gridOffsetX,
              top: clueSize + gridOffsetY,
              width: clueSize + boardWidth,
            },
          ]}
        >
          {puzzle.rowClues.map((clue, row) => (
            <View key={`row-${row}`} style={styles.boardRow}>
              <View style={[styles.rowClueCell, { height: cellSize, width: clueSize }]}>
                <Text
                  accessibilityLabel={`Indice ligne ${row + 1} : ${clue}`}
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
                      cell={safeCell(grid[index])}
                      endpoint={endpoint?.type}
                      endpointSide={endpoint?.side}
                      fixed={fixed}
                      invalid={!fixed && isRailPlacementInvalid(puzzle, grid, index)}
                      onDragEnd={resetGesture}
                      onDragMove={handleDragMove}
                      onDragStart={(pageX, pageY) => handleDragStart(index, pageX, pageY)}
                      onPress={() => onCellPress(index)}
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
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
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
    borderColor: theme.gameHud.panel,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
  },
  trainCorner: {
    alignItems: 'center',
    backgroundColor: theme.gameHud.fixed,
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
