------------------------------- MODULE Update -------------------------------
(***************************************************************************)
(* Checking view of the update e2d8cde -> ed7b97c ("Fix the bugs found by  *)
(* the Specular run").  Behavior is owned by base.tla and MC.tla; this     *)
(* module only selects actions and states the properties of the update.    *)
(*                                                                         *)
(* The update rewrites the provider, the session hook, the navigation out  *)
(* of a game, the leaderboard sync and the reminder sync, so almost every  *)
(* action is affected.  The focused spec therefore leaves out only the     *)
(* unchanged actions listed in ContextActions; EnvUpdate is their rely,    *)
(* and DischargeContext checks it.                                         *)
(***************************************************************************)
EXTENDS MC

-----------------------------------------------------------------------------
(* Affected actions, by mechanism *)

\* reference: base!CommitAs, Rebase, HydrateRead, HydrateApply, RetryRead, LateWrite,
\*            SlowWrite, FinishWrite, Remount
\* code: src/state/ProgressProvider.tsx:226-355; src/storage/progressStorage.ts:646-785
ProviderFocus ==
    \/ MCHydrateRead \/ MCHydrateReadFail \/ MCHydrateApply \/ MCRetryRead \/ MCLateWrite
    \/ MCStartWrite \/ MCFinishWrite \/ MCFailWrite \/ MCSlowWrite \/ MCRemount
    \/ MCSetPreference

\* reference: base!Import, ImportBackup, ImportStore, InitSession, StaleSolvedEffect, Ready
\* code: src/state/ProgressProvider.tsx:637-668; src/game/useGame.ts:114,193-254,446-463
ImportFocus == MCImport \/ MCImportStore \/ MCInitSession \/ MCStaleSolvedEffect

\* reference: base!DraftRefused, Back, BackToMenu, BackToMap, ReplayDaily, ApplyGrid,
\*            InitSession, ReturnKeeps
\* code: src/state/ProgressProvider.tsx:175-181,385-522; src/screens/GameScreen.tsx:431-453;
\*       src/screens/TutorialScreen.tsx:172-181; src/screens/DailySummaryScreen.tsx:551-567
SlotFocus ==
    \/ MCBack \/ MCBackToMenu \/ MCBackToMap \/ MCReplayDaily \/ MCShowSummary
    \/ MCMove \/ MCUndo \/ MCRedo \/ MCSolvedEffect \/ MCReturnKeeps \/ MCInitSession

\* reference: base!Elapsed, LeaveSession, ReturnSession, LeaveClosed, Restart
\* code: src/game/useGame.ts:149-163,256-301; src/app/useScreenActivity.ts:12-36
ClockFocus ==
    MCLeaveSession \/ MCReturnSession \/ MCLeaveClosed \/ MCRestart \/ MCMarkHintUsed

\* reference: base!StartDay, Apply, EffTicketDay, Render, Midnight, Resume, OpenDaily,
\*            OpenArchive
\* code: src/game/wallet.ts:57-80; src/app/useToday.ts:12-40;
\*       src/screens/DailyArchiveScreen.tsx:183,195-206
DayFocus ==
    MCRender \/ MCEffTicketDay \/ MCMidnight \/ MCResume \/ MCOpenDaily \/ MCOpenArchive

\* reference: base!SubmissionKey, EffSubmit, TimerFires, SendStarts, ServerHandles,
\*            ServerHandlesLate, ClientSees, ClientTimeout, NetworkFails, SetPlayerName
\* code: src/leaderboard/LeaderboardSync.tsx:44-126; src/leaderboard/api.ts:57-285
SubmitFocus ==
    \/ MCEffSubmit \/ MCTimerFires \/ MCSendStarts \/ MCServerHandles \/ MCServerLate
    \/ MCClientSees \/ MCClientTimeout \/ MCNetworkFails \/ MCSetPlayerName

\* reference: base!EffReminder, SyncTurn, CancelDone, ScheduleDone
\* code: src/state/DailyReminderSync.tsx:15-58; src/app/reminders.ts:74-138
ReminderFocus == MCEffReminder \/ MCSyncTurn \/ MCCancelDone \/ MCScheduleDone

AffectedActions ==
    \/ ProviderFocus \/ ImportFocus \/ SlotFocus \/ ClockFocus \/ DayFocus
    \/ SubmitFocus \/ ReminderFocus

-----------------------------------------------------------------------------
(* Unchanged actions that establish, read or cross the affected state *)

\* reference: base!Crash, EffPlayerId, GoAway, Tick, DateStepBack, OpenWeekly, OpenHell,
\*            OpenFree, ResumeFree, OpenCampaign, NextBoard, OpenMenu, BuyCosmetic, SetReminder
\* code: src/screens/HomeScreen.tsx:205-366; src/leaderboard/LeaderboardSync.tsx:50-52
InteractionActions ==
    \/ MCCrash \/ MCEffPlayerId \/ MCGoAway \/ MCTick \/ MCDateStepBack
    \/ MCOpenWeekly \/ MCOpenHell \/ MCOpenFree \/ MCResumeFree \/ MCOpenCampaign
    \/ MCNextBoard \/ MCOpenMenu \/ MCBuyCosmetic \/ MCSetReminder

FocusNext == AffectedActions \/ InteractionActions
FocusSpec == MCInit /\ [][FocusNext]_mcVars

-----------------------------------------------------------------------------
(* Omitted context and its rely *)

ContextActions == MCHangWrite \/ MCHourPasses \/ MCReopenMenu \/ MCCommitOther

\* What the omitted actions may do to the state the update reads: mark the write under
\* way as stuck, let today's reminder ring, redraw the archive list with today's date,
\* or commit a document that differs in no modeled field but the ticket day.
EnvUpdate ==
    \/ inflight.on /\ inflight' = [inflight EXCEPT !.hung = TRUE]
          /\ UNCHANGED <<ref, disk, waiting, stack, scheduled, late, now>>
    \/ late' = TRUE /\ DOMAIN scheduled' \subseteq DOMAIN scheduled
          /\ UNCHANGED <<ref, disk, waiting, inflight, stack, now>>
    \/ /\ Len(stack') = Len(stack) /\ stack'[1].seen = now
       /\ UNCHANGED <<ref, disk, waiting, inflight, scheduled, late, now>>
    \/ /\ \E d \in {StartDay(ref)} :
            ref'.draft = d.draft /\ ref'.best = d.best /\ ref'.tday = d.tday
            /\ ref'.hist = d.hist /\ ref'.name = d.name /\ ref'.rmv = d.rmv /\ ref'.pid = d.pid
       /\ UNCHANGED <<disk, inflight, stack, scheduled, late, now>>
EnvFrame == UNCHANGED <<lbKey, job, settled, snds, orph, server, runs, closing, imp, canPersist>>
DischargeContext == [][ContextActions => (EnvUpdate /\ EnvFrame)]_mcVars
\* Nothing else is left out of the focused spec.
FocusIsComplete == [][FocusNext \/ ContextActions]_mcVars

-----------------------------------------------------------------------------
(* Properties of the update *)

\* Scenario 9.  A save that could not be read at launch keeps its started games when
\* it is read at last: a board opened or played meanwhile does not take their place.
\* Old behavior: nothing of such a session was stored, so the stored games survived.
\* source: ProgressProvider.tsx:149-154 ("applied again when the save turns out to be
\* another one, read late"), :175-181 ("A board that was only looked at does not take
\* the place of another one the player has worked on"), :261-265.
NoLookedBoardReplacesStoredGame == "recoverLooked" \notin viol
NoPlayedBoardReplacesStoredGame == "recoverPlayed" \notin viol
RecoveryKeepsStoredGames ==
    NoLookedBoardReplacesStoredGame /\ NoPlayedBoardReplacesStoredGame

\* Scenario 6, revised for one delivery at a time with retries: when nothing is
\* scheduled or under way, the server holds what the client wants it to hold.
\* source: LeaderboardSync.tsx:26-31 ("Keeps the player's leaderboard record up to
\* date"), :70 ("The last message the server took, or refused for good").
BelievedCurrentIsCurrent == (SubmitIdle /\ lbKey /= NoKey) => OnServer(lbKey)

\* The same without a failed request, and without a refused creation.
CurrentWithoutFailure == lbClean => BelievedCurrentIsCurrent

\* source: LeaderboardSync.tsx:29-31 ("one who gives up their name is taken off the
\* boards"), locale.ts leaderboard name help ("Leave empty to stay off it").
NoNameNoRecord ==
    (SubmitIdle /\ canPersist /\ ref.pid /= 0 /\ ref.name = "" /\ ref.pid \in DOMAIN server)
        => server[ref.pid].name = RemovedName

\* Liveness, after the last change and the last failure.
RecordConverges == <>[](lbKey /= NoKey => OnServer(lbKey))

\* An older request never undoes a newer one (docs/leaderboard-api.md:39-40).
RevisionsGrow ==
    [][ \A p \in DOMAIN server : /\ p \in DOMAIN server'
                                 /\ server'[p] /= server[p] => server'[p].rev > server[p].rev ]_server

\* Scenario 4, revised: every change is stored, or the player is told: "not saved"
\* (also after 10 s without an answer), or that nothing is saved until the save can be
\* read (locale.ts storageUnavailable).  source: ProgressProvider.tsx:142-143,239-265.
Told(c) == \/ res[c].st \in {"ok", "told", "dead"}
           \/ res[c].st \in {"kept", "warned"} /\ err = "unavailable"
SaveSettlesOrTold == \A c \in 1..MaxChange : (nchg >= c) ~> Told(c)

\* Its safety part: while a write whose 10 s are over is still under way, the message
\* stands ("announced as failed, until it lands").
SlowSaveStaysTold == (inflight.on /\ inflight.cur /\ inflight.slow) => err /= "none"

\* A save that could not be read is copied before an import takes its place
\* (progressStorage.ts:21,696-707), or at least the player confirmed.
OnlyImportReplacesUnreadable == (disk0 = "bad" /\ disk.kind /= "bad") => disk.doc.ep > 0

\* Follow-up runs: the same properties past the known causes, which leave a mark in the
\* ghost set `viol`: MC-23 (staleSkip) and MC-26 (createRefused, createLate).
SubmitCauses == {"staleSkip", "createRefused", "createLate"}
Unmarked == viol \cap SubmitCauses = {}
CurrentPastKnown == Unmarked => BelievedCurrentIsCurrent
NoNamePastKnown  == Unmarked => NoNameNoRecord
ConvergesPastKnown == <>[](Unmarked => (lbKey /= NoKey => OnServer(lbKey)))
\* State constraints: what lies behind a known cause is not explored.  MC-27: a removal
\* is under way whose provider is gone.  MC-24, MC-25 leave their own marks.
NoOldProviderAnswer == ~(old.on /\ old.doc.rmv /\ \E i \in DOMAIN snds : ~snds[i].live)
\* MC-30 (and MC-27): any delivery goes on although its component is gone.
NoOldDelivery == \A i \in DOMAIN snds : snds[i].live
\* Not of this update: a message is sent although the change behind it is not stored yet;
\* a save that is rejected, or slower than the 2 s delay, and a kill leave a record the device does not know.
StoredBeforeSent ==
    snds /= <<>> => /\ ~waiting.on /\ ~inflight.on
                    /\ disk.doc.name = ref.name /\ disk.doc.pid = ref.pid
\* CR-3 leaves the mark "staleWin".
ImportIsolationPastKnown == viol \cap {"mixDraft", "mixDone"} = {}
NoStaleWin == "staleWin" \notin viol
\* CR-5 leaves the mark "lateDay".
DayTicketsPastKnown == "lateDay" \notin viol => DayTicketsExact
PastKnownCauses == /\ Unmarked /\ NoStaleWin /\ NoOldDelivery
                   /\ viol \cap {"recoverLooked", "recoverPlayed", "timeShort", "lateDay"} = {}

PastKnownStored == PastKnownCauses /\ StoredBeforeSent

\* Reachability canaries: each must be VIOLATED (a witness of the path).
WitnessRecovered   == ~(canPersist /\ gen = 1 /\ err /= "unavailable" /\ cnt["readFail"] > 0
                         /\ disk.doc.chg /= {} /\ cnt["move"] > 0)
WitnessRetry       == job.st /= "retry"
WitnessRemoval     == \A p \in DOMAIN server : server[p].name /= RemovedName
WitnessConflict    == \A i \in DOMAIN snds : ~(snds[i].st = "patch" /\ snds[i].srv = "404")
WitnessRefusedPost == \A i \in DOMAIN snds : ~(snds[i].st = "post" /\ snds[i].srv = "400")
WitnessImportStore == ~(impq /= <<>> /\ bak = "bad")
WitnessReload      == \A i \in DOMAIN stack : ~(IsGame(stack[i]) /\ stack[i].key > 0)
WitnessLeaveSaves  == \A i \in DOMAIN stack :
                         ~(IsGame(stack[i]) /\ ~stack[i].act /\ stack[i].own /\ stack[i].played > 0)
WitnessKeptDraft   == \A s \in Slots \cap {"archive", "weekly", "hell"} :
                         ~(IsGame(Top) /\ Top.act /\ ~Top.own /\ InSlot(Top, s) /\ Ready(Top)
                           /\ Untouched(Top) /\ UnderWay(ref.draft[s])
                           /\ ref.draft[s].board /= Top.board)
WitnessDayBack     == \A d \in Days : ~(ref.tday.date = d /\ ref.tday.start < Earned(ref)
                                        /\ cnt["stepBack"] > 0 /\ cnt["midnight"] > 1)
WitnessSkippedSync == Len(runs) < 3
WitnessLoadQueued  == \A k \in DOMAIN hyd : ~hyd[k].queued

=============================================================================
