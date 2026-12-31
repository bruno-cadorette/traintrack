# MC-23: investigation (evidence)

## Code audit (ed7b97c)
- `src/leaderboard/LeaderboardSync.tsx:76-78`: the send effect returns, scheduling nothing, when `key === settledKeyRef.current`.
- `settledKeyRef` is written only when a delivery ends: `:93` (taken) and `:96` (refused for good). While a delivery runs, and after a temporary failure, it still names the message before it.
- The effect depends on `[key, markLeaderboardRemoved]` (`:127`). A later write to the ref does not run it again.
- The cleanup of the previous effect (`:122-126`) sets `replaced`, clears the retry timer and removes the AppState listener. After the early return there is no timer, listener or queued send left.
- The second check, in `send` (`:109-110`), is made after `await sendingRef.current` and would be right, but the early return prevents it from being reached.

Call chain: name field of `SettingsDialog` (`onSubmitEditing`/`onBlur`/close, `SettingsDialog.tsx:141-147`) -> `setPlayerName` (`ProgressProvider.tsx:604`) -> `update` -> render of `LeaderboardSync` (mounted in `App.tsx:23`) -> `key` -> effect. Ordinary use.

Window: from the start of the delivery (2 s after the change) to its last answer. A delivery is a GET and a PATCH, each limited to 10 s (`api.ts:72`), so up to 20 s. When the PATCH was carried out and its answer lost, the window extends over the retry waits (15 s, doubling up to 10 min).

## Safeguards looked for
- Retry timer and return to the game (`:97-101`, `:116-121`): both belong to the effect that was cleaned up. Neither fires.
- `rev` update rule: refuses late requests. Here the wrong record is the last one sent, so it does not apply.
- `LeaderboardScreen.tsx:83-90` puts the player's own local row on their own screen, so the player cannot see that the record is wrong. The other players read the server's row.
- What ends it: another message. For a named player, a change of totals or name, a new day with the game open (`day` is in the key), or a new launch (the ref starts at null). For a player who left, the message holds only the player id, so neither days nor wins change it: only another name, or a new launch (`leaderboardRemoval` is still true in the save).

## Developer knowledge
- `LeaderboardSync.tsx:70`: "The last message the server took, or refused for good."
- `LeaderboardSync.tsx:107-108`: "One send at a time, or an older one could land last. Whatever changed while waiting has replaced this message with the newest one." The intent is that the newest message wins.
- `docs/leaderboard-api.md`: the record is "replaced whenever the player's totals or name change"; "A player who clears their name is taken off the boards."
- `tests/LeaderboardSync.test.tsx:104` covers A, B, C during a send. No test returns to A.
- `git log`: the ref and the early return came with 352be9e "Fix the bugs found by the Specular run". e2d8cde set `lastSentRef` when a send started, so A differed from it and was sent.

## Known status
Read-only REST search of the upstream repository on 2026-12-27: all 8 issues/PRs, open and closed (the 8 issues listed are the PRs), the bodies and comments of PRs #7 and #8, and the file on every branch. `main` has the same blob as this checkout. Nothing reports this mechanism. Persistent findings: `settledKeyRef` has no match; MC-16 has the same invariant but another cause (overlapping sends in the old version).

## Counterexample (spec/output/Update_s6_names_bfs.out)
12: "ann" settled. 13-15: name cleared, removal scheduled. 19-22: removal sent and carried out by the server. 23-25: "ann" typed again, the effect finds it settled (`staleSkip`). 26: the removal settles, nothing is scheduled, the server holds "-"/0. The test "counterexample: ..." follows the same order.
