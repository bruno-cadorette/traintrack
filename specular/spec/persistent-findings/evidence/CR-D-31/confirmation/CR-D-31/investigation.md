# CR-D-31 investigation (evidence only)

Source revision: worktree at cef8782 (= upstream main e2d8cde + LEADERBOARD_URL pointed at 127.0.0.1:18090).

## Step 1: code audit

Call chain (all reachable in normal use):
- `src/screens/HomeScreen.tsx:188` trophy button -> `navigation.navigate('Leaderboard')`
- `src/app/navigation.tsx:74` -> `LeaderboardScreen`
- `src/screens/LeaderboardScreen.tsx:89` `fetchLeaderboard(board, today)`
- `src/leaderboard/api.ts:180-191`: asks for `perPage=50` (`LEADERBOARD_LIMIT`, api.ts:47), `skipTotal=1`, and
  only the fields `id,name,{field}`. Nothing in the request or the answer carries a rank or a total.
- `src/screens/LeaderboardScreen.tsx:128-132`: builds the player's own row from local totals and calls `withOwnEntry`.
- `src/screens/LeaderboardScreen.tsx:49-55` `withOwnEntry`: drops the own row from the fetched rows, appends the
  local one, sorts by value. If the player is not among the 50 fetched rows, the list has 51 rows.
- `src/screens/LeaderboardScreen.tsx:138-139`: `rank = index + 1`. Rendered at :158 and put in the accessibility
  label at :143-147.

Facts:
- For a player whose value is not above the 50th fetched value, the index is always 50, so the number is always 51.
  Equal values too: the sort is stable and the own row is appended last.
- It is right only when the real rank is exactly 51 (or the player ties for it).
- It is not "every player outside the first 50 on the server": if the local total has just risen above the 50th
  value, the row sorts into its correct place.

Safeguards looked for: a second request for the player's rank (none), a total count (`skipTotal=1` disables it), a
visual gap, "50+" or "..." before the own row (none), a guard when `entries.length === LEADERBOARD_LIMIT` (none).

Trigger scenario: more than 51 named players on a board; a player below the 51st place opens the leaderboard.
Simplest case: a new player picks a name before winning anything.

## Step 2: developer knowledge

- Comment, LeaderboardScreen.tsx:45-48: "The server's board with the player's own row as this device knows it now:
  a score just won shows at once, before the server has heard of it." The purpose is freshness of the value; the
  rank of a player outside the fetched rows is not mentioned.
- Commit 2cbbbd9: "The player's own row shows their current totals at once, before the server has them." Same.
- api.ts: "The top players of one board, best first."
- docs/leaderboard-api.md: documents `perPage=50&skipTotal=1`; says nothing about rank outside the first 50. Notes
  "Fine for playing among friends", which bears on how likely >51 players is, not on whether the number is right.
- Tests: tests/leaderboard.test.ts:150-163 cover `withOwnEntry` on short boards (own row replaced / no own row). No
  test sets up a full board with the player outside it.
- No TODO/FIXME at the site.

## Step 3: known status

- `specular findings lookup --query withOwnEntry --query LeaderboardScreen` -> `[]`.
- GitHub (REST, read-only) `issues?state=all`: 6 items, all merged PRs (#1-#6), no issues. PR #1 introduced the
  leaderboard; its body does not mention the rank. No PR review comments or issue comments exist.
- Commits up to e2d8cde (2026-11-08): nothing changes the rank after 2cbbbd9.
- Side branches: `ccr-8692a5ff-985u77` (PocketBase collection definition), `claude/high-scores-facebook-leaderboard-tue7oc`
  (an older, separate Fastify leaderboard) - neither reports or fixes this. `claude/youthful-dirac-8n4qj6` contains
  this Specular run's own published output, so it is not an independent prior report (contents not opened).
- Conclusion: not previously reported. No drop.

## Phase 2 record

- Level 0, real public UI. `repro/test_bugCR-D-31_run.sh <worktree>`; output in `repro/test_bugCR-D-31.log`; screenshots in `shots/`.
- Part A: unmodified web export in Chrome + stock PocketBase v0.40.6. 30 and 50 others: right (31, 51). 60, 120, 200
  others: shown 51 on all four boards, real rank 61, 121, 201. Still so after the server stored the player's record.
- Part B: real provider/sync/client/screen in Jest, same server. Shown 51 at real ranks 121, 90, 54, 52; right at 51 and 30.
- Harness faults corrected on the way (not app behaviour): the first-launch tutorial had to be skipped; React Native's
  fetch has no native network module in Jest; a tie at 180 stars made one "real rank" ambiguous.
