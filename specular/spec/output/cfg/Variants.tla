------------------------------ MODULE Variants ------------------------------
(* Filters used while bug hunting: each looks past a known counterexample of *)
(* the same invariant, or checks that a cause is the only one.  Run with the *)
(* cfgs MC_var_*.cfg next to it, in a folder with base.tla and MC.tla.       *)
EXTENDS MC

\* The step that first records breach k.
NewBreach(k) == k \in viol' /\ k \notin viol
SomeSlot(P(_)) == \E s \in Slots : P(s)

\* S2: past "older grid of the same board": another board's draft is replaced.
NoOtherBoardReplaced ==
    [][NewBreach("olderMove") =>
         \A s \in Slots : (ref.draft[s] /= NoDraft /\ ref'.draft[s] /= NoDraft)
                              => ref.draft[s].board = ref'.draft[s].board]_mcVars

\* S3: past "pre-import grid": only the pre-import hint flag is written.
NoOldHintAlone ==
    [][NewBreach("mixDraft") => stack'[Len(stack')].ep < ref.ep]_mcVars

\* S5: the stale `today` of DailyReminderSync is the only cause of D-23.
ReminderAgreesOnSameToday == remToday = now => ReminderDayAgrees

\* S6: at most one submission is awaited, so that only a late request is left.
OneAwaited == Cardinality({i \in DOMAIN reqs : reqs[i].cli = "wait"}) <= 1

\* S7: past "reminders left although switched off": two reminders on one day.
OneReminderPerDay ==
    (RemindersQuiet /\ remToday = now) =>
        \A x, y \in DOMAIN scheduled : x[1] = y[1] => (x = y /\ scheduled[x] = 1)

\* D-27, D-28 as states: nothing is pending and the server is out of date.
QuietMeansSent == (SubmitIdle /\ lbKey /= NoKey) => OnServer(lbKey)
=============================================================================
