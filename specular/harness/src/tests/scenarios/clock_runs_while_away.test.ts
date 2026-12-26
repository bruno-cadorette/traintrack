/** D-36: time in another app and in the help counts as play time. One unit is ten minutes. */
import { save, scenario } from '../app';

const TEN_MINUTES = 10 * 60 * 1000;

scenario('clock_runs_while_away', () => ({ modes: ['campaign', 'weekly'], tickMs: TEN_MINUTES, save: save(1) }), [
  async (app) => {
    await app.launch();
    await app.tap('playCampaign');
    await app.openLevel(1);
    await app.draw(0.5);
    await app.leaveApp();
    await app.sleep(2 * TEN_MINUTES);
    await app.returnToApp();
    await app.draw(1); // the time star is lost
    await app.tap('previousScreen');
    await app.tap('backToMenu');
    await app.tap('weeklyChallenge');
    await app.draw(0.5);
    await app.tap('help');
    await app.tap('tutorialReplay');
    await app.leaveApp();
    await app.sleep(TEN_MINUTES);
    await app.returnToApp();
    await app.tap('tutorialSkipAccessibility');
    await app.draw(1);
  },
]);
