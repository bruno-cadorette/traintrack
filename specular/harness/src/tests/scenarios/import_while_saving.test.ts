/** Import with one write running, one waiting and a submission on its way (Priority Question 5). */
import { save, scenario } from '../app';
import { storageDevice } from '../device/storage';

const imported = () =>
  save(1, (document) => {
    document.settings.playerName = 'Bob';
    document.settings.soundEnabled = false;
  }, 'importedplayer0000000001');

scenario('import_while_saving', () => ({ save: save(1, (document) => { document.settings.playerName = 'Ann'; }), record: true }), [
  async (app) => {
    await app.launch();
    await app.sendDelay();
    const read = await app.nextRequest();
    await app.openSettings();
    await storageDevice.holdWrites();
    await app.tap('sound');
    await app.tap('vibration');
    await app.importSave(imported());
    storageDevice.release();
    await app.settle();
    await app.serverHandles(read);
    await app.answerArrives(read);
    await app.step();
    await app.sendDelay();
    await app.exchange();
  },
]);
