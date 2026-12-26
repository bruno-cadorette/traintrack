# CR-D-9 investigation (evidence only)

Source: `cef8782`. Upstream `main` is `e2d8cde`, one commit earlier; the extra
commit only points `LEADERBOARD_URL` at localhost.

## 1. Code audit

- `src/state/ProgressProvider.tsx:516-523`: `replaceProgress` commits the imported
  document with `playerId: next.playerId ?? current.playerId`. An imported id wins,
  so the exporting and importing copies share one id. The importing copy's own id
  is dropped without any request.
- `src/storage/saveCode.ts`: the code is the whole serialized document, `playerId` included.
- `src/leaderboard/LeaderboardSync.tsx:19`: `lastSentRef` starts as `null` at every
  launch and is not stored. Lines 46-60: the first key built after loading always
  differs from `null`, so it is sent 2 s after launch even if nothing changed.
- `src/leaderboard/api.ts:114-140`: `submitScore` sends a blind `PATCH`. It does not
  read the record, and the body has no version, time or device.
- `src/leaderboard/stats.ts`: stars, levels and tickets only grow within one game, so
  a lower total always means an older copy (or a different game).

Call chain: `App.tsx` mounts `LeaderboardSync` -> document loaded -> key effect ->
2 s timer -> `submitScore` -> `PATCH /records/{first 15 characters of playerId}`.
Import: Settings -> `SaveTransfer.runImport` -> confirmation -> `replaceProgress`.
Both are reached in normal use.

Trigger: export on copy A, import on copy B, play on B, open A again.

Safeguards seen:
- Copy B sends again when its totals or name change, or when it is started again.
- `withOwnEntry` (`src/screens/LeaderboardScreen.tsx`) replaces the player's own row
  with local totals. That hides the wrong record from its owner; it does not fix it.
- Players without a name are never sent.

Former record of copy B: no code sends to an id other than the current one, and the
server's Delete rule is locked (`docs/leaderboard-api.md:36`). The game cannot remove it.

## 2. What the developers say

- `docs/leaderboard-api.md:4-5`: "one record per player, replaced whenever the
  player's totals or name change".
- `src/leaderboard/api.ts:7-8`: "one record per player, holding the player's latest
  name and totals".
- `src/app/locale.ts:568`: "Move your game to another copy of it (artifact, website,
  phone) with a code." Two installed copies are the purpose of the feature. Nothing
  tells the player to stop using or to reset the first one.
- Commit `6dad155` (save codes): "It moves a game between the Claude artifact, the
  hosted web page and the app, which keep separate saves." and "An imported save from
  before the leaderboard keeps this device's player id." It does not mention two
  copies sharing a record.
- PR #1: save transfer was checked "between two separate browsers", the leaderboard
  "against a local PocketBase-like mock". The two together are not mentioned.
- No test covers a shared player id.

## 3. Known status

Read-only REST search on 2026-12-26 of `bruno-cadorette/traintrack`: 6 issues/PRs in
total (all merged or closed PRs, #1 to #6), no issue or review comments, commits on
`main`, and the unmerged branches. None reports or fixes this. Branch
`claude/youthful-dirac-8n4qj6` holds output of this same Specular run, so it is not an
earlier report; its findings were not opened. Conclusion: not already reported.

## 4. Condition

Needs two copies of the game with separate saves (two devices, or two of the
artifact, hosted page and app) and a player name. Each copy runs once, so this does
not need two instances on one device.
