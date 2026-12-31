import { createEmptyProgress, PROGRESS_VERSION } from '../../src/storage/progressStorage';
import { exportSaveCode, importSaveCode } from '../../src/storage/saveCode';

function sampleProgress() {
  const progress = createEmptyProgress();
  progress.completedCampaignIds = ['c1', 'c2'];
  progress.campaignStars = { c1: 3, c2: 2 };
  progress.hellCleared = 4;
  progress.settings = { ...progress.settings, playerName: 'Zoé 🚂 Gare' };
  progress.playerId = 'abc123abc123abc123abc123';
  return progress;
}

describe('save codes', () => {
  it('round-trips a whole game, accents and emoji included', () => {
    const progress = sampleProgress();
    const code = exportSaveCode(progress);
    expect(code).toMatch(/^TRAINTRACK2\.[0-9a-f]{8}\.[A-Za-z0-9+/]+=*$/);
    const result = importSaveCode(code);
    expect(result).toEqual({ ok: true, document: progress, recovered: false });
  });

  it('ignores spaces and line breaks picked up while copying', () => {
    const code = exportSaveCode(sampleProgress());
    const messy = `  ${code.slice(0, 20)}\n${code.slice(20, 50)} \r\n${code.slice(50)}  `;
    expect(importSaveCode(messy).ok).toBe(true);
  });

  it('tells apart text that is not a code, a damaged code and another version', () => {
    expect(importSaveCode('bonjour')).toEqual({ ok: false, reason: 'not_a_code' });
    const code = exportSaveCode(sampleProgress());
    expect(importSaveCode(code.slice(0, code.length - 7))).toEqual({
      ok: false,
      reason: 'damaged',
    });
    const otherVersion = exportSaveCode({
      ...sampleProgress(),
      version: (PROGRESS_VERSION + 1) as typeof PROGRESS_VERSION,
    });
    expect(importSaveCode(otherVersion)).toEqual({ ok: false, reason: 'incompatible' });
  });

  it('refuses a code in which a single character changed', () => {
    const code = exportSaveCode(sampleProgress());
    const [name, sum, base64] = code.split('.') as [string, string, string];
    const json = Buffer.from(base64, 'base64').toString('utf8');
    const changed = json.replace('"hellCleared":4', '"hellCleared":5');
    expect(changed).not.toBe(json);
    const tampered = `${name}.${sum}.${Buffer.from(changed, 'utf8').toString('base64')}`;
    expect(importSaveCode(tampered)).toEqual({ ok: false, reason: 'damaged' });
    expect(importSaveCode(`${name}.${base64}`)).toEqual({ ok: false, reason: 'damaged' });
  });

  describe('codes exported before the checksum existed', () => {
    const oldCode = (save: object) =>
      `TRAINTRACK1.${Buffer.from(JSON.stringify(save), 'utf8').toString('base64')}`;

    it('are still read, even from a save without the newest fields', () => {
      const progress = sampleProgress();
      expect(importSaveCode(oldCode(progress))).toEqual({
        ok: true,
        document: progress,
        recovered: false,
      });
      const { freeSolvedIds: _ids, ticketHistory: _days, leaderboardRemoval: _flag, ...older } =
        progress;
      expect(importSaveCode(oldCode(older))).toEqual({
        ok: true,
        document: progress,
        recovered: false,
      });
    });

    it('are refused when cut short, and flagged when part of them cannot be read', () => {
      expect(importSaveCode(oldCode(sampleProgress()).slice(0, -7))).toEqual({
        ok: false,
        reason: 'damaged',
      });
      const partial = { ...sampleProgress(), weeklyBestTimes: { nonsense: 1 } };
      expect(importSaveCode(oldCode(partial))).toMatchObject({ ok: true, recovered: true });
    });
  });

  it('refuses the codes of versions it does not know', () => {
    const base64 = exportSaveCode(sampleProgress()).split('.')[2]!;
    for (const code of [`TRAINTRACK3.${base64}`, `TRAINTRACK20.${base64}`]) {
      expect(importSaveCode(code)).toEqual({ ok: false, reason: 'incompatible' });
    }
  });

  it('leaves out the setting of the 3D board, which is gone, without a warning', () => {
    const progress = sampleProgress();
    const settings = { ...progress.settings, board3d: true };
    expect(importSaveCode(exportSaveCode({ ...progress, settings }))).toEqual({
      ok: true,
      document: progress,
      recovered: false,
    });
  });

  it('says when part of the save had to be left out', () => {
    const progress = sampleProgress();
    const unreadable = { ...progress, weeklyBestTimes: { '2026-W45': 90000, nonsense: 1 } };
    expect(importSaveCode(exportSaveCode(unreadable))).toMatchObject({ ok: true, recovered: true });
    const unknown = { ...progress, medals: ['gold'] };
    expect(importSaveCode(exportSaveCode(unknown))).toMatchObject({ ok: true, recovered: true });
  });
});
