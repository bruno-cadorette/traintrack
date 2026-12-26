/**
 * CR-D-17, reachability half. Loads, with the CURRENT loader, every document
 * recorded by test_bugCR-D-17_writers.gen.tsx from the app versions themselves,
 * and counts those the loader calls partly invalid. Also passes them through the
 * current save-code import, the only other way a document enters storage.
 */
import { exportSaveCode, importSaveCode } from '../src/storage/saveCode';
import { loadProgress, parseProgress, serializeProgress } from '../src/storage/progressStorage';

const fs = require('fs');
const path = require('path');
const DIR = process.env.CR17_SAVES as string;

it('loads what every app version stored', async () => {
  let total = 0;
  let partlyInvalid = 0;
  let refused = 0;
  let importedInvalid = 0;
  for (const file of fs.readdirSync(DIR).filter((name: string) => name.endsWith('.jsonl')).sort()) {
    const lines: string[] = fs.readFileSync(path.join(DIR, file), 'utf8').split('\n').filter(Boolean);
    let bad = 0;
    for (const raw of lines) {
      const loaded = await loadProgress({ getItem: async () => raw, setItem: async () => undefined } as any);
      if (loaded.warning && loaded.canPersist) bad += 1;
      if (loaded.warning && !loaded.canPersist) refused += 1;
      const imported = importSaveCode(exportSaveCode(loaded.document));
      if (!imported.ok || parseProgress(JSON.parse(serializeProgress(imported.document))).recovered) {
        importedInvalid += 1;
      }
    }
    process.stdout.write(`  written by ${file.replace('.jsonl', '')}: ${lines.length} saves, ${bad} partly invalid\n`);
    total += lines.length;
    partlyInvalid += bad;
  }
  process.stdout.write(`  TOTAL ${total} saves: ${partlyInvalid} partly invalid, ${refused} refused, ${importedInvalid} invalid after export+import\n`);
  // Positive control: the check does see a partly invalid save when there is one.
  const damaged = JSON.stringify({ version: 2, settings: { language: 'fr', vibrationEnabled: true },
    completedCampaignIds: [], campaignDrafts: {}, dailyDraft: null,
    completedDaily: { '2026-11-07': 'daily-2026-11-07' }, dailyBestTimes: {} });
  const control = await loadProgress({ getItem: async () => damaged, setItem: async () => undefined } as any);
  process.stdout.write(`  positive control (hand-damaged save): warning=${JSON.stringify(control.warning)}\n`);
  expect(control.warning).toBeTruthy();
  expect(total).toBeGreaterThan(1000);
  expect(partlyInvalid).toBe(0);
}, 120_000);
