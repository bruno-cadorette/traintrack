import { t } from '../../src/app/locale';
import { countPuzzleSolutions } from '../../src/content/solutionValidator';
import { TUTORIAL_STEPS } from '../../src/content/tutorial';
import { validatePuzzleDefinition } from '../../src/game/rules';

describe('tutorial boards', () => {
  it.each(TUTORIAL_STEPS.map((step) => [step.puzzle.id, step] as const))(
    '%s is a valid board with a single solution',
    (_id, step) => {
      expect(validatePuzzleDefinition(step.puzzle).errors).toEqual([]);
      expect(countPuzzleSolutions(step.puzzle)).toBe(1);
    },
  );

  it('grows one step at a time', () => {
    const sizes = TUTORIAL_STEPS.map(({ puzzle }) => puzzle.rows * puzzle.columns);
    expect(sizes).toEqual([...sizes].sort((a, b) => a - b));
  });

  it('teaches the Empty tool with a zero clue on the last board', () => {
    const { puzzle } = TUTORIAL_STEPS[TUTORIAL_STEPS.length - 1]!;
    expect([...puzzle.rowClues, ...puzzle.columnClues]).toContain(0);
  });

  it('has lesson copy in both languages', () => {
    for (const step of TUTORIAL_STEPS) {
      for (const key of [step.titleKey, step.bodyKey, step.successKey]) {
        expect(t('fr', key)).not.toBe(t('en', key));
      }
    }
  });
});
