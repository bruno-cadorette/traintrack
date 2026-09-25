import type { TranslationKey } from '../app/locale';
import type { PuzzleDefinition } from '../game/types';

export type TutorialStep = {
  puzzle: PuzzleDefinition;
  titleKey: TranslationKey;
  bodyKey: TranslationKey;
  successKey: TranslationKey;
};

// Hand-made boards, each with a single solution, that introduce one idea at a
// time. Like campaign levels, only the entry and exit rails are imposed.
export const TUTORIAL_STEPS: readonly TutorialStep[] = [
  {
    // Row 0 and column 2 are full: the track follows the edge of the board.
    puzzle: {
      id: 'tutorial-1',
      rows: 3,
      columns: 3,
      rowClues: [3, 1, 1],
      columnClues: [1, 1, 3],
      entry: { position: { row: 0, column: 0 }, side: 'west' },
      exit: { position: { row: 2, column: 2 }, side: 'south' },
      forcedCells: [
        { position: { row: 0, column: 0 }, connections: ['west', 'east'] },
        { position: { row: 2, column: 2 }, connections: ['north', 'south'] },
      ],
    },
    titleKey: 'tutorialDragTitle',
    bodyKey: 'tutorialDragBody',
    successKey: 'tutorialDragSuccess',
  },
  {
    // The shortest route breaks the clues; counting forces a zigzag.
    puzzle: {
      id: 'tutorial-2',
      rows: 4,
      columns: 4,
      rowClues: [2, 1, 3, 1],
      columnClues: [1, 3, 1, 2],
      entry: { position: { row: 0, column: 0 }, side: 'west' },
      exit: { position: { row: 3, column: 3 }, side: 'south' },
      forcedCells: [
        { position: { row: 0, column: 0 }, connections: ['west', 'east'] },
        { position: { row: 3, column: 3 }, connections: ['north', 'south'] },
      ],
    },
    titleKey: 'tutorialCluesTitle',
    bodyKey: 'tutorialCluesBody',
    successKey: 'tutorialCluesSuccess',
  },
  {
    // Column 4 reads 0, the cue to try the Empty tool.
    puzzle: {
      id: 'tutorial-3',
      rows: 5,
      columns: 5,
      rowClues: [1, 1, 3, 1, 2],
      columnClues: [1, 3, 1, 3, 0],
      entry: { position: { row: 4, column: 0 }, side: 'west' },
      exit: { position: { row: 0, column: 3 }, side: 'north' },
      forcedCells: [
        { position: { row: 4, column: 0 }, connections: ['west', 'east'] },
        { position: { row: 0, column: 3 }, connections: ['south', 'north'] },
      ],
    },
    titleKey: 'tutorialEmptyTitle',
    bodyKey: 'tutorialEmptyBody',
    successKey: 'tutorialEmptySuccess',
  },
];
