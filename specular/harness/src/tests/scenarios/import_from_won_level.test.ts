/** CR-3: a save imported from a level that is already won; the imported save has a draft of that level. */
import { boards, gridAt, save, scenario } from '../app';

const imported = () =>
  save(1, (document) => {
    const puzzle = boards.campaign(1);
    document.campaignDrafts = {
      [puzzle.id]: { puzzleId: puzzle.id, grid: gridAt(puzzle, 0.5), elapsedMs: 0 },
    };
  }, 'importedplayer0000000001');

scenario('import_from_won_level', () => ({ modes: ['campaign'], save: save(1) }), [
  async (app) => {
    await app.launch();
    await app.tap('playCampaign');
    await app.openLevel(1);
    await app.draw(1);
    await app.watchTrain();
    await app.closeDialog(); // the result; the won board stays open
    await app.openSettings();
    await app.importSave(imported());
    await app.closeSettings();
    await app.draw(1);
  },
]);
