/** MC-5: undo and redo on a won board leave no draft; the replay opens empty. */
import { save, scenario } from '../app';

scenario('won_board_redo', () => ({ save: save(1) }), [
  async (app) => {
    await app.launch();
    await app.tap('dailyPuzzle');
    await app.draw(0.5);
    await app.draw(1);
    await app.tap('undo'); // the train is running
    await app.tap('redo');
    await app.watchTrain();
    await app.tap('replay');
    await app.draw(0.5);
    await app.openSettings();
    await app.tap('resetLevel');
    await app.answer('reset');
  },
]);
