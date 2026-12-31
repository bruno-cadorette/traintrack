/** MC-3: yesterday's board, left under the campaign map, is finished after midnight; it counts for its own day. */
import { save, scenario } from '../app';

scenario('old_daily_completes', () => ({ modes: ['daily', 'campaign'], save: save(1) }), [
  async (app) => {
    await app.launch();
    await app.tap('dailyPuzzle');
    await app.draw(0.5);
    await app.tutorialTo('tutorialStartCampaign'); // the map opens above the daily board
    await app.awayUntil(2, '08:00');
    await app.openLevel(1);
    await app.draw(0.5);
    await app.systemBack();
    await app.systemBack(); // the board of day 1
    await app.draw(1);
    await app.watchTrain();
    await app.tap('menu');
    await app.tap('dailyPuzzle');
    await app.draw(0.5);
  },
]);
