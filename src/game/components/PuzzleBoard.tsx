import React, { useRef } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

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
  const { width } = useWindowDimensions();
  const clueSize = 42;
  const boardSize = Math.max(220, Math.min(360, width - 32));
  const gridAreaSize = boardSize - 4 - clueSize;
  const cellSize = Math.floor(
    Math.min(gridAreaSize / puzzle.columns, gridAreaSize / puzzle.rows),
  );
  const clueFontSize = Math.min(24, Math.max(15, Math.round(cellSize * 0.32)));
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
          <View style={{ height: clueSize, width: clueSize + gridOffsetX }} />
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
              <Text
                accessibilityLabel={`Indice ligne ${row + 1} : ${clue}`}
                style={[
                  styles.clue,
                  styles.rowClue,
                  {
                    width: clueSize,
                    color: countColor(analysis.rowCounts[row]?.status ?? 'under'),
                    fontSize: clueFontSize,
                  },
                ]}
              >
                {clue}
              </Text>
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
    borderRadius: theme.radius.md,
    borderWidth: 2,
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
    justifyContent: 'flex-end',
    paddingBottom: 2,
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
  clue: {
    color: theme.gameHud.outline,
    fontSize: theme.text.clue,
    fontWeight: '900',
    textAlign: 'center',
  },
  rowClue: {
    alignSelf: 'center',
  },
});
