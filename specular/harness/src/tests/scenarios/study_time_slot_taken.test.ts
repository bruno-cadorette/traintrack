/** MC-22, remaining path: last week's started board keeps the slot, so the study time of this week's is forgotten. */
import { boards, gridAt, save, scenario } from '../app';

const UNIT = 20 * 1000;

const stored = () =>
  save(8, (document) => {
    const puzzle = boards.weekly(1);
    document.weeklyDraft = { week: '2026-W45', puzzleId: puzzle.id, grid: gridAt(puzzle, 0.5), elapsedMs: 0 };
  });

scenario('study_time_slot_taken', () => ({ modes: ['weekly'], day: 8, maxDay: 8, tickMs: UNIT, save: stored() }), [
  async (app) => {
    await app.launch();
    await app.tap('weeklyChallenge');
    await app.pass(UNIT);
    await app.tap('previousScreen');
    await app.tap('weeklyChallenge');
    await app.draw(1);
  },
]);
