# MC-17 investigation (evidence only)

Source: cef8782 (worktree, unmodified). Upstream main e2d8cde; the only difference is the leaderboard URL.

## 1. Code audit

- `src/leaderboard/LeaderboardSync.tsx:46-60`: the send effect has the single dependency `[key]`
  (`key` = JSON of player id, name, day, stars, levels, tickets, dayTickets). It arms one 2 s timer;
  the timer stores `lastSentRef.current = key` (:51) and calls `submitScore` once (:52).
- `:52-57`: on rejection the handler only does `lastSentRef.current = null`. A ref write causes no render,
  `key` is unchanged, so the effect does not run again. The reset is useful only if the effect runs
  again for another reason, and it runs again only when `key` differs, when `key !== lastSentRef.current`
  holds anyway. So the reset helps in one case only: key A fails, key becomes B before B's timer
  fires, then goes back to A.
- `src/leaderboard/api.ts:47-79`: every request rejects on a network error, on any non-2xx status, and after 10 s
  (`TIMEOUT_MS`). `submitScore` (:114-139) does PATCH, then POST only on 404. No retry in either.
- Only caller of `submitScore`: `LeaderboardSync.tsx:52`. No `online` listener, NetInfo, AppState listener or
  interval refers to the leaderboard. AppState is used by DailyReminderSync and HomeScreen only.
- The failure is swallowed: no state, no message, no log.

Call chain: player types a name / solves a board -> `ProgressProvider.commit` -> `setProgress` ->
`LeaderboardSync` render (mounted once in `App.tsx:23`) -> new `key` -> effect -> 2 s -> `submitScore`.
Reachable in normal use by every player who has a name.

Readers of the server record: `LeaderboardScreen.tsx:89` (`fetchLeaderboard`) on every OTHER player's device.
On the player's own device `withOwnEntry` (`LeaderboardScreen.tsx:49-55, 128-132`) replaces the own row with local
values, so the player sees the right total and has no hint that the server lacks it.

Safeguards to test:
- a later change of `key` (ranked total, name, or local date at a later render) sends the full current record;
- a new launch starts with `lastSentRef = null` and sends the current record;
- commits that change no ranked value (sound, drafts), app background/foreground, `online`, and opening the
  leaderboard screen: by reading, none of them sends.
- "Today" board: rows are filtered by `day` (`api.ts:184-189`) and the record holds one day only, so a send on the
  next day replaces `day`/`dayTickets`; the missed day's total cannot be shown any more.

Trigger scenario: Ann (has a name) solves the daily puzzle or changes the name; the one request 2 s later meets a dropped
connection, a 503, or a >10 s answer; the network is fine again right after; Ann makes no other ranked change.

Counterexample (`spec/output/MC_hunt_s6_failure_live_bfs.out`): states 1-6 launch, record ann/30 on the server,
key ann/30 armed; 7 `SetPlayerName` bob; 11 `EffSubmit` key bob; 12 `TimerFires`, lastSent = bob;
13 `NetworkFails`: lastSent = none, no timer, no request, server still ann; 14 stuttering for ever.

## 2. Developer knowledge

- Comment at :53: "Sent again with the next change; a failed send never retries in a loop." Added with the component in
  2cbbbd9 (2026-11-06), never edited since. The missing retry loop is therefore deliberate.
- Component contract at :13-15: "Keeps the player's leaderboard record up to date: ... sends the totals whenever they or
  the name change."
- `docs/leaderboard-api.md`: one record per player, "replaced whenever the player's totals or name change". It says nothing on
  failed sends or on boards being allowed to stay old.
- Commit 2cbbbd9: "The player's own row shows their current totals at once, before the server has them", so the server is
  expected to get them later.
- PR #1 (adds the leaderboard): no word on failures; tested "against a local PocketBase-like mock".
- `tests/leaderboard.test.ts` covers `api.ts` and `stats.ts` only. No test renders `LeaderboardSync`, none asserts "no resend".
- Target guidance, question 6, expected behavior: "once the network is stable, the record converges to the player's latest
  name and totals."

## 3. Known status

GitHub REST, read-only, 2026-12-26: 0 issues; 6 PRs, all merged (#1-#6, 2026-11-06 to 11-08), none about a failed or repeated
submission; 0 issue and review comments. `LeaderboardSync.tsx` has one commit (2cbbbd9) and the same blob 340c361e on main and
on every branch that has the file. Branch `claude/youthful-dirac-8n4qj6` (pushed today) is an upload of this same Specular run,
not an earlier report. `specular findings lookup`: no record. => not known. MC-sourced with a real counterexample => Phase 2.

## Phase 2 notes

- Recipe: worktree at cef8782, dependencies of the original checkout bind-mounted, loopback-only network namespace. App bundle built
  from the unmodified worktree. No instrumentation.
- `repro/test_bugMC-17_run.sh jest` (jest.log): 9/9. `repro/test_bugMC-17_run.sh browser` (browser.log, shots/): exit 0.
- Safeguards measured: later ranked change = repairs; new launch the same day = repairs; new launch the next day = repairs the totals,
  not the missed Today value; `online` event, foreground, sound setting, opening the leaderboard = send nothing.
- `suggested-fix.patch` tried in a temporary clone (jest-fixed.log): the record converges after every injected fault; typecheck clean.
  All six BUG tests then fail, and one CONTROL, each at its "only one save was sent" / "others see the old value" assertion.
