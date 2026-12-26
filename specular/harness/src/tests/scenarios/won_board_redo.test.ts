/** D-1: undo and redo on a won board leave its draft behind; the replay opens almost solved. */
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
  },
]);
