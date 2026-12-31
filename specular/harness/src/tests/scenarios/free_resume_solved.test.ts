/** D-1 in free play, then Resume and "one more": the solved board is offered again. */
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
    await app.systemBack();
    await app.tap('freePlayResume');
    await app.draw(1);
    await app.watchTrain();
    await app.tap('freePlayAgain');
    await app.draw(0.5);
  },
]);
