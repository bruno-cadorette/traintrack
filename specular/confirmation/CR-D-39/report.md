# CR-D-39: Replaying a beaten weekly or hell board announces tickets that are not paid

- **Source**: Code Review
- **Novelty**: NEW (0 upstream issues; none of the 6 merged PRs mentions it; no later commits on `main`)
- **Severity**: Low (the finding proposed Medium): the message is wrong, but the ticket balance stays correct
- **Location**: `src/screens/GameScreen.tsx:176` (flags at 176-184, restart at 307-313, message at 330-354)

The last run was stopped by a rate limit, not by a validation failure. I kept the finished work and completed the rest.

## Description
`GameScreen` reads its three "already won" flags once, when the screen mounts. `restartPuzzle` clears the dialog and the timer but does not refresh those flags. The next win is therefore announced as a first win, with its tickets, although nothing more is paid.

I confirmed this for the weekly challenge, hell and free play. The finding knew the free play case only from reading the code.

## Trigger scenario
1. From the home screen, open the weekly challenge or a hell level and win. The dialog announces +100 or +50, and the tickets are paid.
2. Press "Rejouer" in that dialog and win again.
3. The dialog announces +100 or +50 again, and the balance does not change.

Free play has no "Rejouer" button. There, close the dialog, use Configuration > "Réinitialiser le niveau", and win again.

## Developer intent
The code shows that the repeated announcement is not intended:
- **Comment on the flags:** "What was already won before this game: a replay only keeps the better time, and a free board solved again after a restart counts once."
- **Comment in `wallet.ts`:** "replaying a level never pays twice".
- **Existing messages:** all three modes already have a text for a repeated win.
- **Hell mode:** from reading the code, the menus only open levels that are not beaten yet. The "Niveau déjà vaincu" message is therefore not shown in ordinary play.

No existing test replays a board after a win.

## Reproduction result
**Level 0.** The test runs the whole `<App/>` from empty storage, using only actions a player can do, and solves boards with the game's own "Indice" button. Only device modules are stubbed; no app code is mocked, no state is injected and the source is unchanged.

Command: `repro/test_bugCR-D-39_run.sh` (add `fixed` to test the patch). Excerpts from `repro/test_bugCR-D-39.log`:

```
[weekly]
  1st win
    dialog : Défi de la semaine relevé ! +100 tickets. Un nouveau défi arrive lundi.
    tickets: 0 -> 100 (gain 100)
  2nd win, after "Rejouer"
    dialog : Défi de la semaine relevé ! +100 tickets. Un nouveau défi arrive lundi.
    tickets: 100 -> 100 (gain 0)
  3rd win, after menu + reopen (control)
    dialog : Défi déjà relevé cette semaine : seul votre meilleur temps est gardé.
    tickets: 100 -> 100 (gain 0)

[hell]
  1st win
    dialog : Tu as survécu aux flammes ! +50 billets.
    tickets: 0 -> 50 (gain 50)
  2nd win, after "Rejouer"
    dialog : Tu as survécu aux flammes ! +50 billets.
    tickets: 50 -> 50 (gain 0)

[free play]
  1st win
    dialog : Trajet terminé ! +5 tickets.
    tickets: 0 -> 5 (gain 5)
  2nd win, after reset in the settings
    dialog : Trajet terminé ! +5 tickets.
    tickets: 5 -> 5 (gain 0)
```

The "2nd win" lines show the bug: tickets are announced with a gain of 0. All three tests fail there, because they assert the correct behaviour:

```
    Expected substring: not "+100 tickets"
    Received string:        "Défi de la semaine relevé ! +100 tickets. Un nouveau défi arrive lundi."
```

**Checklist**
1. **Did Level 0 or 1 alone trigger it?** Yes, Level 0.
2. **Was any state injected or source patched?** No, so this does not apply.
3. **Who sees the wrong outcome?** The player, in the result dialog: `ResultDialog` shows `message` at `src/game/components/GameDialogs.tsx:212`, passed from `GameScreen.tsx`.
4. **Is it permanent or masked?** Nothing corrects or masks the message while the screen stays open. Reopening the weekly board gives the right text on the next win. The balance is correct throughout, so the harm is limited to a false announcement.

## Recommendation
Refresh the three flags in `restartPuzzle`, before it sends `restart`. `repro/test_bugCR-D-39_fix.patch` does this, and I have not applied it to your source.

With the patch, on a temporary copy:
- All three reproduction cases pass.
- The typecheck passes.
- The 77 existing tests in the 11 test files related to `GameScreen` pass. I did not run the full suite.

`investigation.md` and `issue.json` are written, and `issue.json` passes validation.

---
