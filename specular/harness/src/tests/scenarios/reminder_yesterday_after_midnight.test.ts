/** D-23 (b): yesterday's puzzle finished after midnight removes today's reminder. */
import { save, scenario } from '../app';

scenario('reminder_yesterday_after_midnight', () => ({ save: save(1, (document) => { document.settings.reminderEnabled = true; }) }), [
  async (app) => {
    await app.launch();
    await app.tap('dailyPuzzle');
    await app.draw(0.5);
    await app.awayUntil(1, '23:59:55');
    await app.passUntil(2, '00:00:05');
    await app.draw(1);
  },
]);
