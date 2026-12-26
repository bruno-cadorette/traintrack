# CR-D-20: On the web, a second tab overwrites the progress of the first

- **Source**: Code Review
- **Novelty**: NEW. The upstream tracker has 6 closed PRs, no issues and no open PRs, and none of the PR text describes this. No commit on `main` or title on an unmerged branch points to a fix. The branch `claude/youthful-dirac-8n4qj6` holds Specular findings, apparently from this same run, so I did not open it.
- **Severity**: Medium suggested (filed as High). The loss is silent and permanent, but it needs the web build and two open tabs.
- **Location**: `src/storage/progressStorage.ts:633-636`, with `src/state/ProgressProvider.tsx:128` and `:153-162`
- **Reproduction test**: `repro/test_bugCR-D-20_second_tab_overwrites_progress.js`, escalation Level 0

## Description

Each tab loads the progress document once, at startup, and keeps its own copy in `progressRef`. Every action then saves that whole copy with `localStorage.setItem`. Nothing checks whether the stored document has changed since the tab loaded it.

The write queue is a module variable, so it only orders writes within one tab. A tab opened earlier therefore replaces newer progress with its older copy, and no warning is shown.

**Condition:** this needs two tabs of the web build on the same origin. That is outside the one-instance assumption, so it should be reported separately with that condition.

## Trigger scenario

1. Open the game in tab 1 and tab 2.
2. Win level 1 in tab 1. The win is stored.
3. Turn the sound off in tab 2. Tab 2 saves its older document.
4. Close both tabs and reopen the game. Level 1 is no longer won.

If both tabs win levels, one tab's wins are lost whichever tab writes last.

## Developer intent

- **Stated goal:** `ARCHITECTURE.md:220` asks to "Serialiser les ecritures pour qu'une ancienne sauvegarde ne remplace pas une plus recente" (serialise writes so an old save does not replace a newer one). This bug breaks that goal across tabs.
- **No sign it is accepted:** I found no comment, TODO, test or document that mentions several tabs.
- **Separate saves:** commit `6dad155` says the artifact, the hosted page and the app keep separate saves. That is about different origins, not two tabs of one.
- **No safeguard:** the source has no `storage` listener, `BroadcastChannel` or lock. The `AppState` listeners only refresh the date.

## Reproduction result

**PASS: the bug triggers at Level 0.** The test runs the unmodified web export of `cef8782` in real Chromium, with real tabs sharing real `localStorage`. It only clicks and types in the UI. The leaderboard is a local stub, and all other hosts are blocked.

Command: `timeout 100 node repro/test_bugCR-D-20_second_tab_overwrites_progress.js`

```
Chromium 159.0.8154.112, app from .../confirmation/CR-D-20/worktree

[HARM-1 setting in old tab] tab 1 and tab 2 are open; nothing is won yet
[HARM-1 setting in old tab] tab 1 wins level 1      -> localStorage completed=["campaign-01"] stars={"campaign-01":2} sound=true
[HARM-1 setting in old tab] tab 2 turns sound off   -> localStorage completed=[] stars={} sound=false
[HARM-1 setting in old tab] any save warning shown?    tab 1: false, tab 2: false
[HARM-1 setting in old tab] all tabs closed, reopened -> localStorage completed=[] stars={} sound=false
[HARM-1 setting in old tab] campaign map shows 0/250; Niveau 1, grille 3 par 3, JOUER
=> HARM-1 setting in old tab: PROGRESS LOST (bug triggered)

[HARM-2 both tabs play] tab 1 wins levels 1, 2  -> localStorage completed=["campaign-01","campaign-02"] stars={"campaign-01":2,"campaign-02":2} sound=true
[HARM-2 both tabs play] leaderboard record      -> {"id":"uhdgjfxkymv6np8","stars":4,"levels":2,"tickets":60}
[HARM-2 both tabs play] tab 2 wins level 3      -> localStorage completed=["campaign-03"] stars={"campaign-03":2} sound=true
[HARM-2 both tabs play] leaderboard record      -> {"id":"uhdgjfxkymv6np8","stars":2,"levels":1,"tickets":40}   (3 levels were won)
[HARM-2 both tabs play] tab 1 turns sound off   -> localStorage completed=["campaign-01","campaign-02"] stars={"campaign-01":2,"campaign-02":2} sound=false
[HARM-2 both tabs play] all tabs closed, reopened -> campaign map shows 2/250; Niveau 1, grille 3 par 3, VICTOIRE | Niveau 2, grille 3 par 4, VICTOIRE | Niveau 3, grille 4 par 3, JOUER
[HARM-2 both tabs play] leaderboard record      -> {"id":"uhdgjfxkymv6np8","stars":4,"levels":2,"tickets":60}
=> HARM-2 both tabs play: PROGRESS LOST (bug triggered)

=> HARM-1 on dist/index.html (file://): PROGRESS LOST (bug triggered)
=> CONTROL-A one tab: progress kept (as expected)
=> CONTROL-B tab opened after: progress kept (as expected)

BUG TRIGGERED: CR-D-20
exit code 0
```

The last three results are shortened here; the full output is in `repro/test_bugCR-D-20_second_tab_overwrites_progress.log`.

- **Lines that show the bug:** "tab 2 turns sound off" empties `completed`, and the reopened map shows `0/250` with level 1 back to `JOUER` (to play).
- **Expected:** `1/250` with level 1 as `VICTOIRE`. Both controls show exactly that, so the cause is tab 2's older copy, not the setting change or the reopening.
- **Same bug as the finding:** the older whole-document write is the one described at the cited lines.
- **Earlier runs:** two runs failed because of mistakes in my script, a wrong stop condition and a race with the result dialog. I fixed the script and never changed the app.

**Correction to the finding:** the leaderboard record is not overwritten continuously. A tab only sends again when its own totals or name change. The record did drop from 2 levels to 1 after 3 wins, then returned to 2 once the game was reopened.

### Checklist

1. **Level 0 or 1 alone?** Yes, Level 0.
2. **State injection or source patch?** None, so this does not apply.
3. **Who sees the wrong outcome?** The player, on the campaign map. The reopened tab loads the reduced document (`ProgressProvider.tsx:135-140`), and `CampaignScreen.tsx:122` and `:130` show the level as not won. `LeaderboardSync.tsx:52` also sends the lower totals.
4. **Permanent or masked?** Permanent once the first tab is closed or reloaded; nothing merges or restores the data. If tab 1 stays open, its next change writes its own copy back, but that erases tab 2's wins (HARM-2), so it does not mask the bug.

## Recommendation

- **Minimum fix:** on the web, listen for the `storage` event on `PROGRESS_STORAGE_KEY` and reload `progressRef` and the React state from the new document. Background tabs then stay current before their next change.
- **Stronger fix:** re-read the stored document just before each save and apply the change to that, inside `navigator.locks` where available. This also covers two tabs writing at almost the same time.
- **Simple alternative:** allow one active tab, and show "the game is open in another tab" in the others.
- **Open games:** reloading should not reset a puzzle being played. `useGame` only reads the draft when a session starts, so this should hold, but it needs a test.

---
