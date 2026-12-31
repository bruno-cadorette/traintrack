--------------------------------- MODULE MC ---------------------------------
(***************************************************************************)
(* Model checking wrapper for base.tla.                                    *)
(*                                                                         *)
(* BOUNDED: faults (Crash, Remount, HydrateReadFail, FailWrite, HangWrite, *)
(* SlowWrite, ClientTimeout, NetworkFails), date and clock steps, and the  *)
(* player's workload (games opened, menus stacked, moves, settings,        *)
(* imports).                                                               *)
(* NOT BOUNDED: everything that reacts to existing state (queue, reading   *)
(* and reading again, render, effects, sessions that load, leave or come   *)
(* back, undo/redo/restart/back, sync runs, server and client steps of a   *)
(* delivery, its retries).                                                 *)
(*                                                                         *)
(* SCHEDULING GATES (constants, never a change to an action of base.tla):  *)
(*   EagerReact  player and date events wait until React has rendered and  *)
(*               run its effects.  React flushes the render of a press     *)
(*               before it handles the next press, so TRUE is the realistic*)
(*               schedule; FALSE also explores events in that gap.  Timers *)
(*               and the answers of storage and server are tasks of their  *)
(*               own and wait as well (Prompt).                            *)
(*   EagerIO     player events wait until the write queue is empty, and    *)
(*               player and date events wait until no reminder sync runs.  *)
(*               Used by runs that study neither storage nor overlapping   *)
(*               syncs.                                                    *)
(*   EarlyUI     the player can act while the save is still loading (web   *)
(*               build or slow getItem; the native splash screen normally  *)
(*               covers the menu, SplashGate.tsx).                         *)
(*   StaleMenus  the player can use an archive screen that was drawn on    *)
(*               another date (Scenario 5, D-24).  FALSE keeps that cause  *)
(*               out of the runs that study something else.                *)
(*   FastPlayer  the player and the clock may act between an answer of the *)
(*               storage or the server and the microtasks that follow it.  *)
(*               FALSE is the realistic schedule (microtasks run first).   *)
(*                                                                         *)
(* No VIEW or SYMMETRY is used.  Values are integers and strings with an   *)
(* order or a fixed role, so there is no symmetry; a view without `cnt`    *)
(* would keep the first path to a state and could lose behaviors that need *)
(* the budget another path still has.  The counters stay in the state.     *)
(***************************************************************************)
EXTENDS base

CONSTANTS
    EagerReact, EagerIO, EarlyUI, StaleMenus, FastPlayer,
    MaxDepth,        \* screens in the navigation stack, bottom menu included
    MaxOpen,         \* games opened
    MaxMenu,         \* menus pushed above a mounted game or summary
    MaxMove,         \* moves that change the grid (undo and redo are free)
    MaxCrash, MaxRemount, MaxReadFail, MaxWriteFail, MaxHang,
    MaxImport, MaxPref, MaxOther, MaxName, MaxReminder, MaxBuy,
    MaxMidnight, MaxStepBack, MaxHour, MaxAway, MaxTick,
    MaxNetFail, MaxTimeout,
    MaxSlow          \* 10 s timers of a save that fire (ProgressProvider.tsx:246)

VARIABLE cnt

mcVars == <<vars, cnt>>

-----------------------------------------------------------------------------
(* Documents (GHOST fields filled in consistently) *)

Consistent(d) == [d EXCEPT !.earn = EarnOf(d)]

\* A returning player: id, today's ticket day, nothing else.
PlainDoc == Consistent([EmptyDoc EXCEPT !.chg = {0}, !.pid = 80,
                                        !.tday = [date |-> 1, start |-> 0]])
\* The same player, on the leaderboard, with one level done (30 tickets).
NamedDoc ==
    LET d == [EmptyDoc EXCEPT !.chg = {0}, !.pid = 80, !.name = "ann",
                              !.stars = [l \in Levels |-> IF l = 1 THEN 3 ELSE 0]]
    IN  Consistent([d EXCEPT !.tday = [date |-> 1, start |-> Earned(d)]])
\* A named player whose save has no id yet: first submission ever.
NewcomerDoc == [NamedDoc EXCEPT !.pid = 0]
\* Reminders on.
ReminderDoc == [PlainDoc EXCEPT !.remOn = TRUE]

MCDisksPlain    == {[kind |-> "ok", doc |-> PlainDoc]}
MCDisksNamed    == {[kind |-> "ok", doc |-> NamedDoc]}
MCDisksNewcomer == {[kind |-> "ok", doc |-> NewcomerDoc]}
MCDisksReminder == {[kind |-> "ok", doc |-> ReminderDoc]}
MCDisksBad      == {[kind |-> "bad", doc |-> EmptyDoc]}
\* A returning player whose save holds finished grids as drafts (board 1 of each
\* slot).  The game does not write such a save, but it loads one.
SolvedDraftDoc ==
    [PlainDoc EXCEPT !.draft = [s \in Slots |->
        [board |-> IF s = "camp2" THEN 2 ELSE IF s = "camp3" THEN 3
                   ELSE IF s = "camp4" THEN 4 ELSE 1,
         grid |-> GridMax, clk |-> 0, el |-> 0, hint |-> FALSE, u |-> FALSE]]]
\* Every load outcome of progressStorage.ts:563-602 but the rejected read,
\* which is the fault HydrateReadFail.
MCDisksAll ==
    { [kind |-> "absent",  doc |-> EmptyDoc],
      [kind |-> "ok",      doc |-> PlainDoc],
      [kind |-> "ok",      doc |-> SolvedDraftDoc],
      [kind |-> "partial", doc |-> PlainDoc],
      [kind |-> "bad",     doc |-> EmptyDoc] }
\* A returning player with a started game in every slot (board 1; free board 60).
StartedDoc ==
    [PlainDoc EXCEPT !.draft = [s \in Slots |->
        [board |-> IF s = "camp2" THEN 2 ELSE IF s = "camp3" THEN 3
                   ELSE IF s = "camp4" THEN 4 ELSE IF s = "free" THEN 60 ELSE 1,
         grid |-> 1, clk |-> 0, el |-> 0, hint |-> FALSE, u |-> FALSE]]]
MCDisksStarted == {[kind |-> "ok", doc |-> StartedDoc]}
\* The player has just given up the name and the removal was not sent yet.
MCDisksRemoval == {[kind |-> "ok", doc |-> [PlainDoc EXCEPT !.rmv = TRUE]]}
MCDisksLoadable == {x \in MCDisksAll : x.kind /= "bad"}

\* An imported save: one draft per slot on board 1 (free board 50), and one
\* ticket day on date 1.  With and without a player id of its own.
ImportedDoc(pid) ==
    LET d == [EmptyDoc EXCEPT
                !.draft = [s \in Slots |->
                             [board |-> IF s = "free" THEN 50
                                        ELSE IF s = "camp2" THEN 2
                                        ELSE IF s = "camp3" THEN 3
                                        ELSE IF s = "camp4" THEN 4 ELSE 1,
                              grid |-> 1, clk |-> 0, el |-> 0, hint |-> FALSE, u |-> FALSE]],
                !.name = "bob", !.pid = pid]
    IN  Consistent([d EXCEPT !.tday = [date |-> 1, start |-> Earned(d)]])

MCImportsNone == {}
MCImportsOne  == {ImportedDoc(90)}
MCImportsTwo  == {ImportedDoc(90), ImportedDoc(0)}

-----------------------------------------------------------------------------
(* Gates and counters *)

IOIdle == ~waiting.on /\ ~inflight.on /\ runs = <<>>
Settled ==
    /\ ~RenderPending /\ effq = <<>> /\ ~ActivityPending /\ impq = <<>>
    /\ ui.loading \/ (IsGame(Top) =>
         /\ Ready(Top) /\ ~Top.ret
            \* SolvedEffect is a pending effect too (useGame.ts:454-463)
         /\ Top.grid = GridMax => Top.latched)
\* A press, a typed name or a submitted field is a discrete event: React renders it
\* and runs its effects before the task ends, a game that closes or is covered
\* included, so before any timer or answer.
Prompt == EagerReact => (~RenderPending /\ effq = <<>> /\ ~ActivityPending)
\* Promise continuations that follow an answer at once: the queue starts its next
\* write, waiting callers go on, a queued send or sync takes its turn.
MicrotasksDone ==
    /\ ~(waiting.on /\ ~inflight.on)
    /\ ~(lateW > 0 /\ canPersist)
    /\ ~(job.st = "queued" /\ ~Busy)
    /\ ~(runs /= <<>> /\ runs[1].st = "wait")
    /\ \A k \in DOMAIN hyd : hyd[k].st /= "read" /\ ~hyd[k].queued

Gate ==
    /\ EagerReact => Settled
    /\ EagerIO => IOIdle
    /\ EarlyUI \/ ~loading
    /\ FastPlayer \/ MicrotasksDone

CounterNames ==
    { "open", "menu", "move", "crash", "remount", "readFail", "writeFail", "hang",
      "import", "pref", "other", "name", "reminder", "buy", "midnight", "stepBack",
      "hour", "away", "tick", "netFail", "timeout", "slow" }

\* A bounded wrapper checks and increments its counter in the same step.
Left(c, limit) == cnt[c] < limit
Count(c) == cnt' = [cnt EXCEPT ![c] = @ + 1]

-----------------------------------------------------------------------------
(* Reactive steps, not bounded *)

MCStartWrite      == StartWrite /\ UNCHANGED cnt
MCFinishWrite     == Prompt /\ FinishWrite /\ UNCHANGED cnt
MCHydrateRead     == Prompt /\ \E k \in DOMAIN hyd : HydrateRead(k) /\ UNCHANGED cnt
MCHydrateApply    == \E k \in DOMAIN hyd : HydrateApply(k) /\ UNCHANGED cnt
MCLateWrite       == LateWrite /\ UNCHANGED cnt
MCRetryRead       == Prompt /\ RetryRead /\ UNCHANGED cnt
MCImportStore     == ImportStore /\ UNCHANGED cnt
MCRender          == Render /\ UNCHANGED cnt
MCEffReminder     == EffReminder /\ UNCHANGED cnt
MCEffPlayerId     == EffPlayerId /\ UNCHANGED cnt
MCEffTicketDay    == EffTicketDay /\ UNCHANGED cnt
MCEffSubmit       == EffSubmit /\ UNCHANGED cnt
MCInitSession     == \E i \in DOMAIN stack : InitSession(i) /\ UNCHANGED cnt
MCReturnKeeps     == \E i \in DOMAIN stack : ReturnKeeps(i) /\ UNCHANGED cnt
MCLeaveSession    == \E i \in DOMAIN stack : LeaveSession(i) /\ UNCHANGED cnt
MCReturnSession   == \E i \in DOMAIN stack : ReturnSession(i) /\ UNCHANGED cnt
MCLeaveClosed     == LeaveClosed /\ UNCHANGED cnt
MCSolvedEffect    == \E i \in DOMAIN stack : SolvedEffect(i) /\ UNCHANGED cnt
MCStaleSolvedEffect == \E i \in DOMAIN stack : StaleSolvedEffect(i) /\ UNCHANGED cnt
MCSyncTurn        == SyncTurn /\ UNCHANGED cnt
MCCancelDone      == \E i \in DOMAIN runs : CancelDone(i) /\ UNCHANGED cnt
MCScheduleDone    == \E i \in DOMAIN runs : ScheduleDone(i) /\ UNCHANGED cnt
MCTimerFires      == Prompt /\ TimerFires /\ UNCHANGED cnt
MCSendStarts      == SendStarts /\ UNCHANGED cnt
MCServerHandles   == \E i \in DOMAIN snds : ServerHandles(i) /\ UNCHANGED cnt
MCServerLate      == \E i \in DOMAIN orph : ServerHandlesLate(i) /\ UNCHANGED cnt
MCClientSees      == Prompt /\ \E i \in DOMAIN snds : ClientSees(i) /\ UNCHANGED cnt

(* Player *)

CanPush == Len(stack) < MaxDepth
\* StaleMenus = FALSE: the player never uses a day list drawn on another date.
FreshMenu == StaleMenus \/ Top.seen = now
MCOpenDaily    == \E d \in Days : Gate /\ CanPush /\ (FreshMenu \/ d = now)
                                  /\ Left("open", MaxOpen) /\ OpenDaily(d) /\ Count("open")
MCOpenArchive  == \E d \in Days : Gate /\ CanPush /\ FreshMenu
                                  /\ Left("open", MaxOpen) /\ OpenArchive(d) /\ Count("open")
MCOpenWeekly   == Gate /\ CanPush /\ Left("open", MaxOpen) /\ OpenWeekly /\ Count("open")
MCOpenHell     == Gate /\ CanPush /\ Left("open", MaxOpen) /\ OpenHell /\ Count("open")
MCOpenFree     == Gate /\ CanPush /\ Left("open", MaxOpen) /\ OpenFree /\ Count("open")
MCResumeFree   == Gate /\ CanPush /\ Left("open", MaxOpen) /\ ResumeFree /\ Count("open")
MCOpenCampaign == \E l \in Levels :
                    Gate /\ CanPush /\ Left("open", MaxOpen) /\ OpenCampaign(l) /\ Count("open")
MCReplayDaily  == Gate /\ Left("open", MaxOpen) /\ ReplayDaily /\ Count("open")
MCNextBoard    == Gate /\ Left("open", MaxOpen) /\ NextBoard /\ Count("open")
MCOpenMenu     == Gate /\ CanPush /\ Left("menu", MaxMenu) /\ OpenMenu /\ Count("menu")
MCReopenMenu   == Gate /\ Top.seen /= now /\ ReopenMenu /\ UNCHANGED cnt
MCBack         == Gate /\ Back /\ UNCHANGED cnt
MCBackToMenu   == Gate /\ BackToMenu /\ UNCHANGED cnt
MCBackToMap    == Gate /\ BackToMap /\ UNCHANGED cnt
MCShowSummary  == Gate /\ ShowSummary /\ UNCHANGED cnt
MCMove         == \E g \in 0..GridMax : Gate /\ Left("move", MaxMove) /\ Move(g) /\ Count("move")
MCUndo         == Gate /\ Undo /\ UNCHANGED cnt
MCRedo         == Gate /\ Redo /\ UNCHANGED cnt
MCRestart      == Gate /\ Restart /\ UNCHANGED cnt
MCMarkHintUsed == Gate /\ MarkHintUsed /\ UNCHANGED cnt

MCSetPreference == Gate /\ Left("pref", MaxPref) /\ SetPreference /\ Count("pref")
MCCommitOther   == Gate /\ Left("other", MaxOther) /\ CommitOther /\ Count("other")
MCSetPlayerName == \E n \in Names : Gate /\ Left("name", MaxName) /\ SetPlayerName(n) /\ Count("name")
MCSetReminder   == \E on \in BOOLEAN, h \in Hours :
                     Gate /\ Left("reminder", MaxReminder) /\ SetReminder(on, h) /\ Count("reminder")
MCBuyCosmetic   == Gate /\ Left("buy", MaxBuy) /\ BuyCosmetic /\ Count("buy")
MCImport        == \E d \in ImportDocs : Gate /\ Left("import", MaxImport)
                                       /\ (Import(d) \/ ImportBackup(d)) /\ Count("import")

(* Dates and time *)

TimeGate == /\ EagerReact => Settled
            /\ EagerIO => runs = <<>>
            /\ FastPlayer \/ MicrotasksDone
MCMidnight     == TimeGate /\ Left("midnight", MaxMidnight) /\ Midnight /\ Count("midnight")
MCDateStepBack == TimeGate /\ Left("stepBack", MaxStepBack) /\ DateStepBack /\ Count("stepBack")
MCHourPasses   == TimeGate /\ Left("hour", MaxHour) /\ ReminderHourPasses /\ Count("hour")
MCGoAway       == TimeGate /\ Left("away", MaxAway) /\ GoAway /\ Count("away")
MCResume       == TimeGate /\ Resume /\ UNCHANGED cnt
MCTick         == TimeGate /\ Left("tick", MaxTick) /\ Tick /\ Count("tick")

(* Faults *)

MCCrash         == \E a \in BOOLEAN : Left("crash", MaxCrash) /\ Crash(a) /\ Count("crash")
MCRemount       == Left("remount", MaxRemount) /\ Remount /\ Count("remount")
MCHydrateReadFail ==
    Prompt /\ \E k \in DOMAIN hyd : Left("readFail", MaxReadFail) /\ HydrateReadFail(k) /\ Count("readFail")
MCFailWrite     == Prompt /\ Left("writeFail", MaxWriteFail) /\ FailWrite /\ Count("writeFail")
MCHangWrite     == Left("hang", MaxHang) /\ HangWrite /\ Count("hang")
MCNetworkFails  == Prompt /\ \E i \in DOMAIN snds : Left("netFail", MaxNetFail) /\ NetworkFails(i) /\ Count("netFail")
MCClientTimeout == Prompt /\ \E i \in DOMAIN snds : Left("timeout", MaxTimeout) /\ ClientTimeout(i) /\ Count("timeout")
MCSlowWrite     == Prompt /\ Left("slow", MaxSlow) /\ SlowWrite /\ Count("slow")

-----------------------------------------------------------------------------

MCInit == Init /\ cnt = [c \in CounterNames |-> 0]

ReactStep ==
    \/ MCRender \/ MCEffReminder \/ MCEffPlayerId \/ MCEffTicketDay \/ MCEffSubmit
    \/ MCInitSession \/ MCReturnKeeps \/ MCSolvedEffect \/ MCStaleSolvedEffect
    \/ MCLeaveSession \/ MCReturnSession \/ MCLeaveClosed

StorageStep == MCFinishWrite \/ MCHydrateRead

PlayerStep ==
    \/ MCOpenDaily \/ MCOpenArchive \/ MCOpenWeekly \/ MCOpenHell \/ MCOpenFree
    \/ MCResumeFree \/ MCOpenCampaign \/ MCReplayDaily \/ MCNextBoard \/ MCOpenMenu
    \/ MCBack \/ MCBackToMenu \/ MCBackToMap \/ MCReopenMenu \/ MCShowSummary \/ MCMove \/ MCUndo \/ MCRedo \/ MCRestart
    \/ MCMarkHintUsed \/ MCSetPreference \/ MCCommitOther \/ MCSetPlayerName
    \/ MCSetReminder \/ MCBuyCosmetic \/ MCImport

TimeStep == MCMidnight \/ MCDateStepBack \/ MCHourPasses \/ MCGoAway \/ MCResume \/ MCTick

FaultStep ==
    \/ MCCrash \/ MCRemount \/ MCHydrateReadFail \/ MCFailWrite \/ MCHangWrite
    \/ MCNetworkFails \/ MCClientTimeout \/ MCSlowWrite

MCNext ==
    \/ ReactStep \/ StorageStep \/ MCStartWrite \/ MCHydrateApply \/ MCLateWrite
    \/ MCRetryRead \/ MCImportStore
    \/ MCSyncTurn \/ MCCancelDone \/ MCScheduleDone
    \/ MCTimerFires \/ MCSendStarts \/ MCServerHandles \/ MCServerLate \/ MCClientSees
    \/ PlayerStep \/ TimeStep \/ FaultStep

MCSpec == MCInit /\ [][MCNext]_mcVars

-----------------------------------------------------------------------------
(* Fairness for the _live configurations.  One weak fairness condition per  *)
(* independent process, on all of its non-fault steps.                      *)

\* The JavaScript event loop runs every queued task: promise continuations
\* (progressStorage.ts:728-752, ProgressProvider.tsx:248-291,349-352), renders and
\* passive effects, and the timers that are set: 2 s before a send, 15 s to 10 min
\* before a retry (LeaderboardSync.tsx:97-115), 2 s to 60 s before the next read
\* (ProgressProvider.tsx:287-291).  The live configurations keep the app in the
\* foreground (MaxAway = 0), where timers run.
JsStep ==
    \/ ReactStep \/ MCStartWrite \/ MCHydrateApply \/ MCLateWrite \/ MCImportStore
    \/ MCSendStarts \/ MCClientSees
\* Each timer is a process of its own.
RetryStep == MCRetryRead
SendStep  == MCTimerFires
\* The 10 s timer of a save; live configurations give it an unlimited budget.
SlowStep  == Prompt /\ SlowWrite /\ UNCHANGED cnt

\* AsyncStorage settles its promises, unless HangWrite says otherwise
\* (progressStorage.ts:654,745); FinishWrite is disabled for a hung write.
\* The server answers or applies every request that reached it.
Fairness ==
    /\ WF_mcVars(JsStep)
    /\ WF_mcVars(RetryStep) /\ WF_mcVars(SendStep) /\ WF_mcVars(SlowStep)
    /\ WF_mcVars(StorageStep)
    /\ WF_mcVars(MCServerHandles) /\ WF_mcVars(MCServerLate)

LiveSpec == MCInit /\ [][MCNext \/ SlowStep]_mcVars /\ Fairness

\* Premise checks: each must be VIOLATED in the matching _live cfg, otherwise
\* the liveness property holds only because nothing happened.
NoCommitInv == nchg = 0
NoSubmissionInv == lbKey = NoKey

=============================================================================
