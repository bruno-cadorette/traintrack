/** D-23 (a): today's reminder stays although today's puzzle, opened after midnight, is solved. */
import { save, scenario } from '../app';

scenario('reminder_solved_after_midnight', () => ({ save: save(1, (document) => { document.settings.reminderEnabled = true; }) }), [
  async (app) => {
    await app.launch();
    await app.awayUntil(1, '23:59:55');
    await app.passUntil(2, '00:00:05');
    await app.tap('dailyPuzzle');
    await app.draw(1);
  },
]);
