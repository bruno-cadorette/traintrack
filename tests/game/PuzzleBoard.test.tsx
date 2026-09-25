import React from 'react';
import { Dimensions } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';

import { PUZZLES } from '../../src/content/puzzles';
import { PuzzleBoard } from '../../src/game/components/PuzzleBoard';
import { analyzeGrid, createInitialGrid } from '../../src/game/rules';

jest.mock('expo-haptics', () => ({
  ImpactFeedbackStyle: { Light: 'light' },
  impactAsync: jest.fn(async () => undefined),
}));

describe('PuzzleBoard drag drawing', () => {
  it('sends the cells crossed from a fixed rail to the path reducer', () => {
    const puzzle = PUZZLES[0];
    if (!puzzle) {
      throw new Error('Puzzle de test absent');
    }

    const { width, height } = Dimensions.get('window');
    const boardSize = Math.max(220, Math.min(430, width - 32, height - 260));
    const clueSize = Math.min(48, Math.max(38, Math.round(boardSize * 0.112)));
    const gridAreaSize = boardSize - 4 - clueSize;
    const cellSize = Math.floor(
      Math.min(gridAreaSize / puzzle.columns, gridAreaSize / puzzle.rows),
    );
    const halfCell = cellSize / 2;
    const grid = createInitialGrid(puzzle);
    const onCellPress = jest.fn();
    const onDragPath = jest.fn();
    jest.mocked(Haptics.impactAsync).mockClear();
    const { getByLabelText } = render(
      <PuzzleBoard
        analysis={analyzeGrid(puzzle, grid)}
        grid={grid}
        onCellPress={onCellPress}
        onFixedRailPress={jest.fn()}
        onDragPath={onDragPath}
        puzzle={puzzle}
        selectedTool="rail"
      />,
    );
    const startCell = getByLabelText(/Ligne 1, colonne 1/);

    fireEvent(startCell, 'pressIn', {
      nativeEvent: {
        pageX: halfCell,
        pageY: halfCell,
        locationX: halfCell,
        locationY: halfCell,
      },
    });
    fireEvent(startCell, 'touchMove', {
      nativeEvent: { pageX: halfCell + cellSize, pageY: halfCell },
    });
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);

    fireEvent(startCell, 'touchMove', {
      nativeEvent: { pageX: halfCell + cellSize, pageY: halfCell + cellSize },
    });
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(2);

    fireEvent(startCell, 'touchEnd', {
      nativeEvent: { pageX: halfCell + cellSize, pageY: halfCell + cellSize },
    });

    expect(onDragPath).toHaveBeenCalledWith([0, 1, 4]);
    expect(onCellPress).not.toHaveBeenCalled();
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(2);
  });

  it('keeps the path already drawn when the native touch is cancelled', () => {
    const puzzle = PUZZLES[0];
    if (!puzzle) {
      throw new Error('Puzzle de test absent');
    }

    const { width, height } = Dimensions.get('window');
    const boardSize = Math.max(220, Math.min(430, width - 32, height - 260));
    const clueSize = Math.min(48, Math.max(38, Math.round(boardSize * 0.112)));
    const gridAreaSize = boardSize - 4 - clueSize;
    const cellSize = Math.floor(
      Math.min(gridAreaSize / puzzle.columns, gridAreaSize / puzzle.rows),
    );
    const halfCell = cellSize / 2;
    const grid = createInitialGrid(puzzle);
    const onDragPath = jest.fn();
    const { getByLabelText } = render(
      <PuzzleBoard
        analysis={analyzeGrid(puzzle, grid)}
        grid={grid}
        onCellPress={jest.fn()}
        onFixedRailPress={jest.fn()}
        onDragPath={onDragPath}
        puzzle={puzzle}
        selectedTool="rail"
      />,
    );
    const startCell = getByLabelText(/Ligne 1, colonne 1/);

    fireEvent(startCell, 'pressIn', {
      nativeEvent: {
        pageX: halfCell,
        pageY: halfCell,
        locationX: halfCell,
        locationY: halfCell,
      },
    });
    fireEvent(startCell, 'touchMove', {
      nativeEvent: { pageX: halfCell, pageY: halfCell + cellSize },
    });
    fireEvent(startCell, 'touchCancel', {
      nativeEvent: { pageX: halfCell, pageY: halfCell + cellSize },
    });

    expect(onDragPath).toHaveBeenCalledWith([0, 3]);
  });

  it('vibrates when a placeholder connects to a fixed rail', () => {
    const basePuzzle = PUZZLES[0];
    if (!basePuzzle) {
      throw new Error('Puzzle de test absent');
    }

    const puzzle = {
      ...basePuzzle,
      forcedCells: [
        ...(basePuzzle.forcedCells ?? []),
        {
          position: { row: 0, column: 2 },
          connections: ['west', 'east'] as const,
        },
      ],
    };
    const { width, height } = Dimensions.get('window');
    const boardSize = Math.max(220, Math.min(430, width - 32, height - 260));
    const clueSize = Math.min(48, Math.max(38, Math.round(boardSize * 0.112)));
    const gridAreaSize = boardSize - 4 - clueSize;
    const cellSize = Math.floor(
      Math.min(gridAreaSize / puzzle.columns, gridAreaSize / puzzle.rows),
    );
    const halfCell = cellSize / 2;
    const grid = createInitialGrid(puzzle);
    const onDragPath = jest.fn();
    jest.mocked(Haptics.impactAsync).mockClear();
    const { getByLabelText } = render(
      <PuzzleBoard
        analysis={analyzeGrid(puzzle, grid)}
        grid={grid}
        onCellPress={jest.fn()}
        onFixedRailPress={jest.fn()}
        onDragPath={onDragPath}
        puzzle={puzzle}
        selectedTool="rail"
      />,
    );
    const startCell = getByLabelText(/Ligne 1, colonne 1/);

    fireEvent(startCell, 'pressIn', {
      nativeEvent: {
        pageX: halfCell,
        pageY: halfCell,
        locationX: halfCell,
        locationY: halfCell,
      },
    });
    fireEvent(startCell, 'touchMove', {
      nativeEvent: { pageX: halfCell + cellSize, pageY: halfCell },
    });
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);

    fireEvent(startCell, 'touchMove', {
      nativeEvent: { pageX: halfCell + cellSize * 2, pageY: halfCell },
    });
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(2);

    fireEvent(startCell, 'touchEnd', {
      nativeEvent: { pageX: halfCell + cellSize * 2, pageY: halfCell },
    });

    expect(onDragPath).toHaveBeenCalledWith([0, 1, 2]);
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(2);
  });
});
