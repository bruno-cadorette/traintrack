/** First launch ever: tutorial, player id, first daily solved, summary, replay, summary from both menus. */
import { scenario } from '../app';

scenario('first_launch', () => ({ save: null }), [
  async (app) => {
    await app.launch();
    await app.tap('tutorialSkipAccessibility');
    await app.tap('dailyPuzzle');
    await app.draw(0.5);
    await app.draw(1);
    await app.watchTrain();
    await app.tap('replay');
    await app.draw(0.5);
    await app.tap('previousScreen');
    await app.tap('dailyPuzzle');
    await app.tap('menu');
    await app.tap('archiveTitle');
    await app.openDay(1);
  },
]);
