/** D-7: hint taken, save imported, old board finished: the imported save gets the result. */
import { boards, gridBeforeRailHint, save, scenario } from '../app';

const campaignSave = (playerId: string | null) => () =>
  save(1, (document) => {
    const puzzle = boards.campaign(1);
    document.campaignDrafts = {
      [puzzle.id]: { puzzleId: puzzle.id, grid: gridBeforeRailHint(puzzle), elapsedMs: 0 },
    };
  }, playerId);

scenario('import_then_solve', () => ({ modes: ['campaign'], gridMax: 5, save: campaignSave('savedplayer0000000000001')() }), [
  async (app) => {
    await app.launch();
    await app.tap('playCampaign');
    await app.openLevel(1);
    await app.tap('hint');
    await app.openSettings();
    await app.importSave(campaignSave(null)()); // no id of its own: this phone's id stays
    await app.closeSettings();
    await app.draw(1);
  },
]);
