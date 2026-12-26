# CR-D-30 investigation (evidence only)

Source: cef8782 (upstream e2d8cde plus the localhost leaderboard URL).

## Code audit
- `src/storage/progressStorage.ts:566-576`: when `storage.getItem` rejects, `loadProgress` returns an empty document with `canPersist: false` and a warning. The empty document has `playerId: null`.
- `src/state/ProgressProvider.tsx:134-146`: hydration installs that document, keeps `canPersist` in a private ref and sets `isLoading` to false. The context exposes `isLoading` and `storageError`, not `canPersist`.
- `src/state/ProgressProvider.tsx:153-159`: `commit` updates the in-memory document and returns false without writing when `canPersist` is false.
- `src/leaderboard/LeaderboardSync.tsx:23-34`: the effect checks only `isLoading`, so it calls `setPlayerId(newPlayerId())` on the empty document. The id lives in memory only.
- `src/leaderboard/LeaderboardSync.tsx:36-66`: once a name is set, the in-memory id and the totals of the empty document are sent after 2 s.
- `src/leaderboard/api.ts:114-139`: PATCH on the id's first 15 characters, then POST on 404. A new id therefore always creates a record.
- `src/screens/LeaderboardScreen.tsx:210-218`: the "Choisir mon nom" banner is shown because the empty document has no name.

## Reachability
App launch -> ProgressProvider hydration -> read rejects -> leaderboard button -> banner -> SettingsDialog name field -> LeaderboardSync -> submitScore. All normal UI. On the web, AsyncStorage wraps `window.localStorage` in a promise, so a browser that denies storage rejects the read.

## Safeguards seen
- Nothing is sent while the player has no name, so the player must type it at each such launch.
- The stored save is not overwritten, so the real id is used again when reads work.
- No client code deletes or merges records.

## Developer knowledge
- `docs/leaderboard-api.md:3-5`: "one record per player, replaced whenever the player's totals or name change". Line 36: Delete is "locked (superusers only), to tidy up".
- `ARCHITECTURE.md:226`: on a read failure, say so without blocking the game and never silently overwrite data. It says nothing about the leaderboard.
- `LeaderboardSync.tsx:13-16`: "Players without a name are never sent." No comment about a failed load.
- Commits 2cbbbd9, 6bd742d, e6e2fc3 introduced the code; none mentions this case.
- No existing test covers LeaderboardSync or a failed load with the leaderboard.

## Prior reports
Upstream has PRs 1-6 (all closed), no separate issues, and no comments on the PRs. No PR title or body describes this. Main has no commit after e2d8cde.
Five unmerged upstream branches were compared with main; by their commit titles and changed files, none addresses this. `claude/youthful-dirac-8n4qj6` holds this Specular run's own published output, not a prior report; its content was not read.
