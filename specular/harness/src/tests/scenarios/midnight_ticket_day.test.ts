/** D-21: the first change of the new day is the win itself, so its tickets are not today's. */
import { save, scenario } from '../app';

scenario('midnight_ticket_day', () => ({ save: save(1, (document) => { document.settings.playerName = 'Ann'; }), record: true }), [
  async (app) => {
    await app.launch();
    await app.sendDelay();
    await app.exchange();
    await app.tap('dailyPuzzle');
    await app.draw(0.5);
    await app.awayUntil(1, '23:59:55');
    await app.passUntil(2, '00:00:05');
    await app.draw(1);
    await app.sendDelay();
    await app.exchange();
  },
]);
