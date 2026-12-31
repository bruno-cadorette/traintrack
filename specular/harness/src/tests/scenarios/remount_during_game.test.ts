/** A weekly game saves its time while the activity is taken down; the new provider starts from that save. */
import { save, scenario } from '../app';
import { storageDevice } from '../device/storage';

scenario('remount_during_game', () => ({ modes: ['weekly'], gridMax: 3, save: save(1) }), [
  async (app) => {
    await app.launch();
    await app.tap('weeklyChallenge');
    await storageDevice.holdWrites();
    await app.draw(0.34);
    await app.remount();
    storageDevice.release();
    await app.settle();
    await app.tap('weeklyChallenge');
    await app.draw(1);
  },
]);
