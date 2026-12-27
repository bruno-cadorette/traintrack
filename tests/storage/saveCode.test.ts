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
    expect(code.startsWith('TRAINTRACK1.')).toBe(true);
    expect(code).toMatch(/^TRAINTRACK1\.[A-Za-z0-9+/]+=*$/);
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
});
