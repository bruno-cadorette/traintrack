--------------------------------- MODULE MC ---------------------------------
(***************************************************************************)
(* Model checking wrapper for base.tla.                                    *)
(*                                                                         *)
(* BOUNDED: faults (Crash, Remount, HydrateReadFail, FailWrite, HangWrite, *)
(* ClientTimeout, NetworkFails), date and clock steps, and the player's    *)
(* workload (games opened, menus stacked, moves, settings, imports).       *)
(* NOT BOUNDED: everything that reacts to existing state (queue, loading,  *)
(* render, effects, session initialization, undo/redo/restart/back, sync   *)
(* runs, server and client steps of a request).                            *)
(*                                                                         *)
(* SCHEDULING GATES (constants, never a change to an action of base.tla):  *)
(*   EagerReact  player and date events wait until React has rendered and  *)
(*               run its effects.  React flushes the render of a press     *)
(*               before it handles the next press, so TRUE is the realistic*)
(*               schedule; FALSE also explores events in that gap.         *)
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
(*   WaitTicketDay  the player only plays or buys once the ticket day of   *)
(*               the current date has started.  TRUE filters the known     *)
(*               counterexample D-21 to look past it.                      *)
(*                                                                         *)
(* No VIEW or SYMMETRY is used.  Values are integers and strings with an   *)
(* order or a fixed role, so there is no symmetry; a view without `cnt`    *)
(* would keep the first path to a state and could lose behaviors that need *)
(* the budget another path still has.  The counters stay in the state.     *)
(***************************************************************************)
EXTENDS base

CONSTANTS
    EagerReact, EagerIO, EarlyUI, StaleMenus, WaitTicketDay,
    MaxDepth,        \* screens in the navigation stack, bottom menu included
    MaxOpen,         \* games opened
    MaxMenu,         \* menus pushed above a mounted game or summary
    MaxMove,         \* moves that change the grid (undo and redo are free)
    MaxCrash, MaxRemount, MaxReadFail, MaxWriteFail, MaxHang,
    MaxImport, MaxPref, MaxOther, MaxName, MaxReminder, MaxBuy,
    MaxMidnight, MaxStepBack, MaxHour, MaxAway, MaxTick,
    MaxNetFail, MaxTimeout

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
         grid |-> GridMax, clk |-> 0, hint |-> FALSE]]]
\* Every load outcome of progressStorage.ts:563-602 but the rejected read,
\* which is the fault HydrateReadFail.
MCDisksAll ==
    { [kind |-> "absent",  doc |-> EmptyDoc],
      [kind |-> "ok",      doc |-> PlainDoc],
      [kind |-> "ok",      doc |-> SolvedDraftDoc],
      [kind |-> "partial", doc |-> PlainDoc],
      [kind |-> "bad",     doc |-> EmptyDoc] }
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
                              grid |-> 1, clk |-> 0, hint |-> FALSE]],
                !.name = "bob", !.pid = pid]
    IN  Consistent([d EXCEPT !.tday = [date |-> 1, start |-> Earned(d)]])

MCImportsNone == {}
MCImportsOne  == {ImportedDoc(90)}
MCImportsTwo  == {ImportedDoc(90), ImportedDoc(0)}

-----------------------------------------------------------------------------
(* Gates and counters *)

IOIdle == ~waiting.on /\ ~inflight.on /\ runs = <<>>
Settled ==
    /\ ~RenderPending /\ effq = <<>>
    /\ ui.loading \/ \A i \in DOMAIN stack :
         IsGame(stack[i]) => /\ stack[i].ready
                             \* SolvedEffect is a pending effect too (useGame.ts:322-331)
                             /\ stack[i].grid = GridMax => stack[i].latched

Gate ==
    /\ EagerReact => Settled
    /\ EagerIO => IOIdle
    /\ EarlyUI \/ ~loading

CounterNames ==
    { "open", "menu", "move", "crash", "remount", "readFail", "writeFail", "hang",
      "import", "pref", "other", "name", "reminder", "buy", "midnight", "stepBack",
      "hour", "away", "tick", "netFail", "timeout" }

\* A bounded wrapper checks and increments its counter in the same step.
Left(c, limit) == cnt[c] < limit
Count(c) == cnt' = [cnt EXCEPT ![c] = @ + 1]

-----------------------------------------------------------------------------
(* Reactive steps, not bounded *)

MCStartWrite      == StartWrite /\ UNCHANGED cnt
MCFinishWrite     == FinishWrite /\ UNCHANGED cnt
MCHydrateRead     == \E k \in DOMAIN hyd : HydrateRead(k) /\ UNCHANGED cnt
MCHydrateApply    == \E k \in DOMAIN hyd : HydrateApply(k) /\ UNCHANGED cnt
MCRender          == Render /\ UNCHANGED cnt
MCEffReminder     == EffReminder /\ UNCHANGED cnt
MCEffPlayerId     == EffPlayerId /\ UNCHANGED cnt
MCEffTicketDay    == EffTicketDay /\ UNCHANGED cnt
MCEffSubmit       == EffSubmit /\ UNCHANGED cnt
MCInitSession     == \E i \in DOMAIN stack : InitSession(i) /\ UNCHANGED cnt
MCSolvedEffect    == \E i \in DOMAIN stack : SolvedEffect(i) /\ UNCHANGED cnt
MCCancelDone      == \E i \in DOMAIN runs : CancelDone(i) /\ UNCHANGED cnt
MCScheduleDone    == \E i \in DOMAIN runs : ScheduleDone(i) /\ UNCHANGED cnt
MCTimerFires      == TimerFires /\ UNCHANGED cnt
MCServerHandles   == \E i \in DOMAIN reqs : ServerHandles(i) /\ UNCHANGED cnt
MCClientSees      == \E i \in DOMAIN reqs : ClientSees(i) /\ UNCHANGED cnt

(* Player *)

CanPush == Len(stack) < MaxDepth
DayStarted == WaitTicketDay => ref.tday.date = now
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
MCShowSummary  == Gate /\ ShowSummary /\ UNCHANGED cnt
MCMove         == \E g \in 0..GridMax : Gate /\ DayStarted /\ Left("move", MaxMove) /\ Move(g) /\ Count("move")
MCUndo         == Gate /\ Undo /\ UNCHANGED cnt
MCRedo         == Gate /\ DayStarted /\ Redo /\ UNCHANGED cnt
MCRestart      == Gate /\ Restart /\ UNCHANGED cnt
MCMarkHintUsed == Gate /\ MarkHintUsed /\ UNCHANGED cnt

MCSetPreference == Gate /\ Left("pref", MaxPref) /\ SetPreference /\ Count("pref")
MCCommitOther   == Gate /\ Left("other", MaxOther) /\ CommitOther /\ Count("other")
MCSetPlayerName == \E n \in Names : Gate /\ Left("name", MaxName) /\ SetPlayerName(n) /\ Count("name")
MCSetReminder   == \E on \in BOOLEAN, h \in Hours :
                     Gate /\ Left("reminder", MaxReminder) /\ SetReminder(on, h) /\ Count("reminder")
MCBuyCosmetic   == Gate /\ DayStarted /\ Left("buy", MaxBuy) /\ BuyCosmetic /\ Count("buy")
MCImport        == \E d \in ImportDocs : Gate /\ Left("import", MaxImport) /\ Import(d) /\ Count("import")

(* Dates and time *)

TimeGate == (EagerReact => Settled) /\ (EagerIO => runs = <<>>)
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
    \E k \in DOMAIN hyd : Left("readFail", MaxReadFail) /\ HydrateReadFail(k) /\ Count("readFail")
MCFailWrite     == Left("writeFail", MaxWriteFail) /\ FailWrite /\ Count("writeFail")
MCHangWrite     == Left("hang", MaxHang) /\ HangWrite /\ Count("hang")
MCNetworkFails  == \E i \in DOMAIN reqs : Left("netFail", MaxNetFail) /\ NetworkFails(i) /\ Count("netFail")
MCClientTimeout == \E i \in DOMAIN reqs : Left("timeout", MaxTimeout) /\ ClientTimeout(i) /\ Count("timeout")

-----------------------------------------------------------------------------

MCInit == Init /\ cnt = [c \in CounterNames |-> 0]

ReactStep ==
    \/ MCRender \/ MCEffReminder \/ MCEffPlayerId \/ MCEffTicketDay \/ MCEffSubmit
    \/ MCInitSession \/ MCSolvedEffect

StorageStep == MCFinishWrite \/ MCHydrateRead

PlayerStep ==
    \/ MCOpenDaily \/ MCOpenArchive \/ MCOpenWeekly \/ MCOpenHell \/ MCOpenFree
    \/ MCResumeFree \/ MCOpenCampaign \/ MCReplayDaily \/ MCNextBoard \/ MCOpenMenu
    \/ MCBack \/ MCReopenMenu \/ MCShowSummary \/ MCMove \/ MCUndo \/ MCRedo \/ MCRestart
    \/ MCMarkHintUsed \/ MCSetPreference \/ MCCommitOther \/ MCSetPlayerName
    \/ MCSetReminder \/ MCBuyCosmetic \/ MCImport

TimeStep == MCMidnight \/ MCDateStepBack \/ MCHourPasses \/ MCGoAway \/ MCResume \/ MCTick

FaultStep ==
    \/ MCCrash \/ MCRemount \/ MCHydrateReadFail \/ MCFailWrite \/ MCHangWrite
    \/ MCNetworkFails \/ MCClientTimeout

MCNext ==
    \/ ReactStep \/ StorageStep \/ MCStartWrite \/ MCHydrateApply
    \/ MCCancelDone \/ MCScheduleDone
    \/ MCTimerFires \/ MCServerHandles \/ MCClientSees
    \/ PlayerStep \/ TimeStep \/ FaultStep

MCSpec == MCInit /\ [][MCNext]_mcVars

-----------------------------------------------------------------------------
(* Fairness for the _live configurations.  One weak fairness condition per  *)
(* independent process, on all of its non-fault steps.                      *)

\* The JavaScript event loop runs every queued task: promise continuations
\* (progressStorage.ts:626-636, ProgressProvider.tsx:135-143,162-174), renders
\* and passive effects, the 2 s timer (LeaderboardSync.tsx:50-58) and the
\* continuations of a settled request (api.ts:62-79).  The live configurations
\* keep the app in the foreground (MaxAway = 0), where timers run.
JsStep ==
    \/ ReactStep \/ MCStartWrite \/ MCHydrateApply \/ MCTimerFires \/ MCClientSees

\* AsyncStorage settles its promises, unless HangWrite says otherwise
\* (progressStorage.ts:568,633); FinishWrite is disabled for a hung write.
\* The server answers or applies every request that reached it.
Fairness ==
    /\ WF_mcVars(JsStep)
    /\ WF_mcVars(StorageStep)
    /\ WF_mcVars(MCServerHandles)

LiveSpec == MCSpec /\ Fairness

\* Premise checks: each must be VIOLATED in the matching _live cfg, otherwise
\* the liveness property holds only because nothing happened.
NoCommitInv == nchg = 0
NoSubmissionInv == lbKey = NoKey

=============================================================================
