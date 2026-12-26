/** Campaign: reset, solve, next level, back to the map. */
import { save, scenario } from '../app';

scenario('campaign_two_levels', () => ({ modes: ['campaign'], levels: 2, save: save(1) }), [
  async (app) => {
    await app.launch();
    await app.tap('playCampaign');
    await app.openLevel(1);
    await app.draw(0.5);
    await app.openSettings();
    await app.tap('vibration');
    await app.tap('resetLevel');
    await app.answer('reset');
    await app.draw(1);
    await app.watchTrain();
    await app.tap('nextLevel');
    await app.draw(1);
    await app.watchTrain();
    await app.tap('returnToCampaign');
    await app.openLevel(2);
  },
]);
