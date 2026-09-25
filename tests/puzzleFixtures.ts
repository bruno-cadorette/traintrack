import type { PuzzleDefinition } from '../src/game/types';

export const FULL_LINE_TEST_PUZZLE: PuzzleDefinition = {
  id: 'full-line',
  difficulty: 'Facile',
  rows: 3,
  columns: 3,
  rowClues: [3, 0, 0],
  columnClues: [1, 1, 1],
  entry: { position: { row: 0, column: 0 }, side: 'west' },
  exit: { position: { row: 0, column: 2 }, side: 'east' },
  forcedCells: [
    { position: { row: 0, column: 0 }, connections: ['west', 'east'] },
  ],
};
