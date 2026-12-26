# MC-9: One failed read at launch means nothing is saved for the whole session

- **Source**: MC (`MC_hunt_s4_readfail_live_bfs.out`, `SaveSettlesOrTold` violated)
- **Novelty**: NEW. I searched upstream issues and PRs in all states: 6 entries, all closed PRs on other topics. The newest upstream commit is the base of this checkout.
- **Severity**: Medium. The stored save survives and a notice is shown, but every win of the session is lost.
- **Location**: `src/state/ProgressProvider.tsx:157` (flag set only at `:141`), `src/storage/progressStorage.ts:566`

## Description
`loadProgress` runs once per launch. If its `getItem` rejects, the app starts from an empty document and `canPersistRef` stays false until the app is restarted. Every later `commit` updates memory and returns `false` before it reaches `saveProgress`. `useGame.ts:196-206` discards that result, and nothing reads the save again, so the whole session is lost at exit even if storage recovers at once.

**Correction to the finding:** the notice is not limited to launch. It stays on the Home, Campaign, Game and DailySummary screens all session.
- It only says "La progression locale est indisponible pour le moment" (local progress is temporarily unavailable).
- It never says that new progress is not being stored.
- It stays up after storage works again.
- At launch the tutorial opens over Home, and no notice shows there.

## Trigger scenario
1. A returning player has a 4-day daily streak. The single read at launch fails, and storage works again right after.
2. The player skips the tutorial, wins the daily puzzle and wins the weekly challenge. The dialog announces "+100 tickets".
3. The player closes the app and opens it the next day. Both wins are gone and the streak is 0.

A read error does reach the app as a rejected `getItem`: AsyncStorage 2.2.0 passes cursor exceptions to its callback (`AsyncStorageModule.java:139-141`). How often this happens on real phones is unknown.

## Developer intent
`ARCHITECTURE.md:226` says to report a failed read or write without blocking the game and without claiming the game is saved. It also says not to silently overwrite data after a failed load.

Protecting the old save is therefore intended, and it works. Nothing in the document accepts losing the rest of the session. No commit message discusses the flag, and no test covers a rejected `getItem`.

## Reproduction result
**PASS at Level 0.** The test drives the real `<App />` through its own buttons, with AsyncStorage's real JavaScript over a real SQLite file. The fault is a real "database is locked" error on one read. The relaunch is a new process, and the source is unchanged.

Command, run from the finding work directory: `MC9_LOGS=$PWD/logs ../../repro/test_bugMC-9_run.sh worktree` (58 s, exit 0). I linked `node_modules` into the worktree to run it.

```
=== read_fails_once: session of Friday 2026-11-06
  [disk] before: {"dailies":["11-02","11-03","11-04","11-05"],"weeklies":[],"earnedTickets":160}
  [device] read of the save failed: database is locked
  [device] storage works again from here on
  [device] probe through the same AsyncStorage, right after launch: write and read back OK
  [screen] at launch (Tutorial): storage notice = []
  [screen] menu (Home): storage notice = ["La progression locale est indisponible pour le moment."]
  [screen] daily board (Game): storage notice = ["La progression locale est indisponible pour le moment."]
  [screen] daily won (DailySummary): storage notice = ["La progression locale est indisponible pour le moment."]
  [screen] weekly result dialog says: "Défi de la semaine relevé ! +100 tickets. Un nouveau défi arrive lundi."
  [screen] menu after both wins (Home): storage notice = ["La progression locale est indisponible pour le moment."]
  [device] probe through the same AsyncStorage, after both wins: write and read back OK
  [device] probe through the same AsyncStorage, 20 minutes later: write and read back OK
  [screen] menu 20 minutes later (Home): storage notice = ["La progression locale est indisponible pour le moment."]
  [device] calls for the save: {"reads":0,"failedReads":1,"writes":0,"failedWrites":0}
  [disk] at exit: {"dailies":["11-02","11-03","11-04","11-05"],"weeklies":[],"earnedTickets":160}
  [disk] save identical to the one before the session: true
=== read_fails_once: relaunch on Saturday 2026-11-07, storage healthy
  [screen] menu (Home): storage notice = []
  [screen] weekly ticket: "Semaine 45 · À jouer · 2 jours restants"
  [screen] statistics around the current streak: ["0 jours","Série actuelle","4 jours"]
  [disk] {"dailies":["11-02","11-03","11-04","11-05"],"weeklies":[],"earnedTickets":160}
  RESULT lost: daily puzzle of 2026-11-06, weekly challenge 2026-W45

wins of the session still there after the relaunch:
  healthy: yes
  writes_fail_then_recover: yes
  read_fails_once: no
MC-9 REPRODUCED
```

| Case | Writes stored | Writes failed | After relaunch |
|---|---|---|---|
| No fault | 135 | 0 | 5-day streak, weekly done, 345 tickets |
| Writes fail during the daily, then recover | 82 | 53 | Same as no fault; the player saw "La dernière modification n'a pas pu être sauvegardée" (the latest change could not be saved) |
| One read fails at launch | 0 | 0 (none tried) | Streak 0, weekly to play, 160 tickets |

**Match with the counterexample:** a failed read (state 2) is applied with `canPersist = FALSE` (state 3). Later commits (states 9 and 11) then never reach the disk, although it is healthy. The counterexample changes a preference and my run wins puzzles; both go through the same `commit`.

**Progress never happens:** storage passed a write-and-read probe three times. The app's timers ran for 20 simulated minutes, including a trip to the background and back. The longest related delay in the app is 2 s, and no write was ever tried.

### Checklist
1. **Level 0 or 1 alone?** Yes, Level 0, with one storage read error as the environment fault.
2. **Injected state?** None. The fault is counterexample step 2, `MCHydrateReadFail`.
3. **Who observes the wrong outcome?** After the relaunch, `HomeScreen.tsx` shows the won weekly challenge as still to play and `StatsScreen.tsx:203` shows a streak of 0. During the session, `useGame.ts:198` and `:202` drop the `false` result.
4. **Permanent?** Yes. Nothing retries during the session, and the wins are not on disk at the next launch.

## Recommendation
- **Retry the read:** after a failed read, try again on the next commit, when the app returns to the foreground, or after a short delay. Once a read succeeds, merge the session's progress into the stored save and then allow writes. Do not simply set `canPersist` to true, because that would overwrite the good save with a nearly empty one.
- **Tell the player:** until the read succeeds, say plainly that new progress is not being saved. Offer a retry before the tutorial opens.
- **Add a test:** cover a `getItem` that rejects once.

---
