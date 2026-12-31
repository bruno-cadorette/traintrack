/** Campaign: a hint is saved with the draft, survives leaving and a restart, and costs a star. */
import { boards, gridBeforeRailHint, save, scenario } from '../app';

const marked = () =>
  save(1, (document) => {
    const puzzle = boards.campaign(1);
    document.campaignDrafts = {
      [puzzle.id]: { puzzleId: puzzle.id, grid: gridBeforeRailHint(puzzle), elapsedMs: 0 },
    };
  });

scenario('campaign_hint', () => ({ modes: ['campaign'], gridMax: 5, save: marked() }), [
  async (app) => {
    await app.launch();
    await app.tap('playCampaign');
    await app.openLevel(1);
    await app.tap('hint');
    await app.tap('undo');
    await app.tap('redo');
    await app.tap('previousScreen');
    await app.openLevel(1);
    await app.openSettings();
    await app.tap('resetLevel');
    await app.answer('reset');
    await app.draw(1);
  },
]);
