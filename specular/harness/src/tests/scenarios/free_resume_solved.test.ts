/** MC-5 in free play: undo and redo on a won board save nothing; the next board is resumed where it was left. */
import { save, scenario } from '../app';

scenario('free_resume_solved', () => ({ modes: ['free'], save: save(1) }), [
  async (app) => {
    await app.launch();
    await app.tap('freePlayTitle');
    await app.tap('freePlayStart');
    await app.draw(0.5);
    await app.draw(1);
    await app.tap('undo');
    await app.tap('redo');
    await app.watchTrain();
    await app.tap('freePlayAgain');
    await app.systemBack(); // nothing drawn: leaves no trace
    await app.tap('freePlayStart');
    await app.draw(0.5);
    await app.systemBack();
    await app.tap('freePlayResume');
    await app.draw(1);
  },
]);
