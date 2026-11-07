import { Dimensions } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';

import { getBoardMetrics, PuzzleBoard } from '../../src/game/components/PuzzleBoard';
import { analyzeGrid, createInitialGrid } from '../../src/game/rules';
import { FULL_LINE_TEST_PUZZLE } from '../puzzleFixtures';

jest.mock('expo-haptics', () => ({
  ImpactFeedbackStyle: { Light: 'light' },
  impactAsync: jest.fn(async () => undefined),
}));

const puzzle = FULL_LINE_TEST_PUZZLE;

describe('PuzzleBoard drag drawing', () => {
  let now = 0;

  beforeEach(() => {
    jest.mocked(Haptics.impactAsync).mockClear();
    // Each simulated touch lands well after the last, like a finger would.
    jest.spyOn(Date, 'now').mockImplementation(() => (now += 1000));
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('sends the cells crossed from a fixed rail to the path reducer', () => {
    const { width, height } = Dimensions.get('window');
    const { cellSize } = getBoardMetrics(width, height, puzzle.rows, puzzle.columns);
    const halfCell = cellSize / 2;
    const grid = createInitialGrid(puzzle);
    const onCellPress = jest.fn();
    const onDragPath = jest.fn();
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
    const { width, height } = Dimensions.get('window');
    const { cellSize } = getBoardMetrics(width, height, puzzle.rows, puzzle.columns);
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
    const basePuzzle = FULL_LINE_TEST_PUZZLE;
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
    const { cellSize } = getBoardMetrics(width, height, puzzle.rows, puzzle.columns);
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

  it('clicks once for rails laid faster than the feedback can keep up', () => {
    jest.spyOn(Date, 'now').mockReturnValue(now);
    const { width, height } = Dimensions.get('window');
    const { cellSize } = getBoardMetrics(width, height, puzzle.rows, puzzle.columns);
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
      nativeEvent: { pageX: halfCell + cellSize, pageY: halfCell },
    });
    fireEvent(startCell, 'touchMove', {
      nativeEvent: { pageX: halfCell + cellSize, pageY: halfCell + cellSize },
    });
    fireEvent(startCell, 'touchEnd', {
      nativeEvent: { pageX: halfCell + cellSize, pageY: halfCell + cellSize },
    });

    expect(onDragPath).toHaveBeenCalledWith([0, 1, 4]);
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);
  });
});

describe('PuzzleBoard clues', () => {
  it('lets a met clue be tapped to fill its line, and not the others', () => {
    const grid = createInitialGrid(puzzle);
    const onCluePress = jest.fn();
    const { getByTestId } = render(
      <PuzzleBoard
        analysis={analyzeGrid(puzzle, grid)}
        grid={grid}
        onCellPress={jest.fn()}
        onCluePress={onCluePress}
        onDragPath={jest.fn()}
        onFixedRailPress={jest.fn()}
        puzzle={puzzle}
        selectedTool="rail"
      />,
    );

    fireEvent.press(getByTestId('row-clue-0'));
    fireEvent.press(getByTestId('column-clue-1'));
    expect(onCluePress).not.toHaveBeenCalled();

    fireEvent.press(getByTestId('column-clue-0'));
    fireEvent.press(getByTestId('row-clue-1'));
    expect(onCluePress.mock.calls).toEqual([
      ['column', 0],
      ['row', 1],
    ]);
  });
});
