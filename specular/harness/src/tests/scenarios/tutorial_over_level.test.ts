/** The tutorial above a campaign level: its Campaign button closes the level, its Menu button closes everything. */
import { save, scenario } from '../app';

scenario('tutorial_over_level', () => ({ modes: ['campaign'], levels: 2, save: save(1) }), [
  async (app) => {
    await app.launch();
    await app.tap('playCampaign');
    await app.openLevel(1);
    await app.draw(0.5);
    await app.tutorialTo('tutorialStartCampaign');
    await app.openLevel(1);
    await app.draw(1);
    await app.watchTrain();
    await app.tap('nextLevel');
    await app.draw(0.5);
    await app.tutorialTo('backToMenu');
  },
]);
