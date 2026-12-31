import fs from 'fs';
import { importSaveCode } from '../src/storage/saveCode';
import { parseProgress } from '../src/storage/progressStorage';
it('reads the old code and the old document in full', () => {
  const { code, doc } = JSON.parse(fs.readFileSync('/tmp/oldcode.json', 'utf8'));
  const r = importSaveCode(code); if (!r.ok) throw new Error(r.reason);
  expect(code.slice(0, 12)).toBe('TRAINTRACK1.'); expect(r.recovered).toBe(false); expect(r.document).toMatchObject(doc);
  const p = parseProgress(doc); expect(p.recovered).toBe(false); expect(p.warning).toBeUndefined(); expect(p.document).toMatchObject(doc);
});
