# CR-D-11 investigation (evidence only)

## Code
- `src/storage/saveCode.ts:110-116`: `importSaveCode` refuses a code only when `parsed.warning && !parsed.recovered` (another version). When entries were dropped (`recovered: true`) it returns `{ ok: true, document }`; the flag and the warning text are not returned.
- `src/storage/progressStorage.ts:508-560`: `parseProgress` builds a new document from the fields it knows. An unknown field is left out and does not set `recovered`. Neither do bad values in the fields added after version 2 (`campaignStars`, `archiveBestTimes`, `weeklyBestTimes`, `freeSolves`, `hellCleared`, ...).
- `src/components/SaveTransfer.tsx:63-91`: `runImport` tests only `result.ok`, asks "replace your game? This cannot be undone", calls `replaceProgress`, then shows `saveImportDone` ("Partie importée !" / "Game imported!").
- `src/state/ProgressProvider.tsx:516-523` commits the reduced document, which overwrites the device's stored save. A successful commit also clears `storageError` (`:164-168`).

## Call chain and reachability
Settings > Sauvegarde > Importer > paste > "Importer ce code" > confirm. Ordinary public UI.

Which codes hold entries the build cannot read?
1. A code from a build with other fields. On upstream main no two builds that have save codes differ in saved fields: save codes arrived in 6dad155, and nothing under `src/storage` changed after it. The unmerged upstream branch `ccr-85c2254f-lb8htw` (06a14d88d "Remove the trial 3D board", head c077a6316) does differ: it drops `settings.board3d` and keeps `PROGRESS_VERSION = 2`. Its commit message says "A saved board3d setting is now ignored." Its `saveCode.ts` and `SaveTransfer.tsx` are identical to main's.
2. A damaged code. The code has no checksum: only the base64 shape, UTF-8 and JSON are checked.

Safeguards seen: version check, base64/UTF-8/JSON checks, confirmation dialog. None reports dropped entries.

## Developer knowledge
- `PROGRESS_VERSION` has been 2 since 36c5cc4 (2026-09-24). `ProgressDocument` went from 7 to 27 fields under it, in 10 commits.
- `saveCode.ts:111-112`: "one with a few bad entries is kept with those entries dropped, as when the game loads its own save." Commit 6dad155: "a save with a few bad entries loads with those dropped, as at startup". So the dropping is intended. At start-up, though, the player is told: `progressStorage.ts:557-559`, shown by `HomeScreen.tsx:409` and `CampaignScreen.tsx:220`.
- `ARCHITECTURE.md:226`: ignore only the invalid part when possible and keep valid progress; report read or write failures.
- `saveImportDamaged`: "Ce code est incomplet ou abîmé. Recopie-le en entier." The app means to detect damaged codes.
- `tests/storage/saveCode.test.ts` covers a round trip, white space, a truncated code and another version. No test imports a code with bad entries or unknown fields.

## Known status
Read all 6 upstream issues/PRs (all are merged PRs, latest 2026-11-08), with comments and reviews, and the commit log of main: none reports this. The branch `claude/youthful-dirac-8n4qj6` holds Specular's own output; it is not an issue or PR and its findings were not opened.
