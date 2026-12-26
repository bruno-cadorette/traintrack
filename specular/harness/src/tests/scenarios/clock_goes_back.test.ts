/** D-22: the date goes back over midnight and forward again; the day's tickets start over. */
import { save, scenario } from '../app';

scenario('clock_goes_back', () => ({ save: save(1) }), [
  async (app) => {
    await app.launch();
    await app.awayUntil(2, '00:20');
    await app.openSettings();
    await app.tap('sound');
    await app.closeSettings();
    await app.tap('dailyPuzzle');
    await app.draw(1);
    await app.watchTrain();
    await app.tap('menu');
    await app.stepDateBack();
    await app.openSettings();
    await app.tap('sound');
    await app.awayUntil(2, '00:10');
    await app.tap('sound');
  },
]);
