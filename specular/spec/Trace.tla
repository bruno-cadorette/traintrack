------------------------------- MODULE Trace -------------------------------
(***************************************************************************)
(* Trace validation for base.tla (Category A: one linear trace; the whole  *)
(* client runs on one JavaScript thread).                                  *)
(*                                                                         *)
(* File: NDJSON.  One line {"tag":"config","config":{...}} describes the   *)
(* scenario; every line {"tag":"trace","event":{...}} is one spec action.  *)
(* instrumentation-spec.md defines each event, its trigger point and its   *)
(* fields, and how real values (dates, durations, grids, ids, tickets) are *)
(* turned into the numbers used here.                                      *)
(*                                                                         *)
(* Every wrapper matches the event name, calls the base action with the    *)
(* parameters of the event, compares the post-state, and moves the cursor. *)
(***************************************************************************)
EXTENDS base, Json, IOUtils

JsonFile ==
    IF "JSON" \in DOMAIN IOEnv THEN IOEnv.JSON
    ELSE "../traces/trace.ndjson"

AllLines == TLCEval(ndJsonDeserialize(JsonFile))

TraceLog == TLCEval(SelectSeq(AllLines,
                LAMBDA x : "tag" \in DOMAIN x /\ x.tag = "trace" /\ "event" \in DOMAIN x))

ConfigLines == TLCEval(SelectSeq(AllLines,
                LAMBDA x : "tag" \in DOMAIN x /\ x.tag = "config"))

ASSUME Len(TraceLog) > 0
ASSUME Len(ConfigLines) = 1

Cfg == ConfigLines[1].config

VARIABLE l            \* index of the next line of TraceLog to match

ev == TraceLog[l].event

SetOf(seq) == {seq[i] : i \in DOMAIN seq}

-----------------------------------------------------------------------------
(* Constants of base.tla taken from the config line (see Trace.cfg) *)

TraceModes        == SetOf(Cfg.modes)
TraceLevels       == 1..Cfg.levels
TraceMaxDay       == Cfg.maxDay
TraceGridMax      == Cfg.gridMax
TraceTargetTime   == Cfg.targetTime
TracePrice        == Cfg.cosmeticPrice
TraceReminders    == Cfg.reminders
TraceNotifGranted == Cfg.notifGranted
TraceLeaderboard  == Cfg.leaderboard
TraceStrictMode   == Cfg.strictMode

-----------------------------------------------------------------------------
(* Documents *)

DraftOfJson(j) == [board |-> j.board, grid |-> j.grid, clk |-> j.clk, hint |-> j.hint]
TicketDayOfJson(j) == [date |-> j.date, start |-> j.start]

\* The spec document for a document summary of the trace.  GHOST fields are
\* filled in consistently.
DocOfJson(j) ==
    LET d == [EmptyDoc EXCEPT
                !.draft    = [s \in Slots |-> DraftOfJson(j.draft[s])],
                !.best     = [m \in TimedModes |-> [x \in Days |-> j.best[m][x]]],
                !.stars    = [k \in Levels |-> j.stars[k]],
                !.hell     = j.hell,
                !.freeN    = j.freeN,
                !.freeLast = j.freeLast,
                !.shop     = j.shop,
                !.pref     = j.pref,
                !.name     = j.name,
                !.remOn    = j.remOn,
                !.remHour  = j.remHour,
                !.tday     = TicketDayOfJson(j.tday),
                !.pid      = j.pid,
                !.chg      = {0},
                !.freeIds  = IF j.freeN = 0 THEN {}
                             ELSE {j.freeLast} \cup {1000 + k : k \in 1..(j.freeN - 1)}]
    IN  [d EXCEPT !.earn = EarnOf(d)]

DocMatches(d, j) ==
    /\ \A s \in Slots : d.draft[s] = DraftOfJson(j.draft[s])
    /\ \A m \in TimedModes, x \in Days : d.best[m][x] = j.best[m][x]
    /\ \A k \in Levels : d.stars[k] = j.stars[k]
    /\ d.hell = j.hell
    /\ d.freeN = j.freeN
    /\ d.freeLast = j.freeLast
    /\ d.shop = j.shop
    /\ d.pref = j.pref
    /\ d.name = j.name
    /\ d.remOn = j.remOn
    /\ d.remHour = j.remHour
    /\ d.tday = TicketDayOfJson(j.tday)
    /\ d.pid = j.pid

\* Only a readable document has a content to compare.
DiskMatches(dk, j) ==
    /\ dk.kind = j.kind
    /\ dk.kind \in {"ok", "partial"} => DocMatches(dk.doc, j.doc)

KeyOfJson(j) ==
    [pid |-> j.pid, name |-> j.name, day |-> j.day, total |-> j.total, dayT |-> j.dayT]

\* The bag of scheduled reminders, given as a list of [day, hour].
BagOfJson(list) ==
    [x \in {<<list[i][1], list[i][2]>> : i \in DOMAIN list} |->
        Cardinality({i \in DOMAIN list : <<list[i][1], list[i][2]>> = x})]

TraceDisks ==
    { [kind |-> Cfg.disk.kind,
       doc  |-> IF Cfg.disk.kind \in {"ok", "partial"} THEN DocOfJson(Cfg.disk.doc)
                ELSE EmptyDoc] }

-----------------------------------------------------------------------------
(* Post-state validation *)

\* Checked after EVERY event: `state` is a snapshot of everything one thread can
\* read at that moment.
ValidatePostState ==
    LET st == ev.state IN
    /\ DocMatches(ref', st.doc)                          \* progressRef.current
    /\ loading' = st.loading                             \* isLoading (last value set)
    /\ canPersist' = st.canPersist                       \* canPersistRef.current
    /\ waiting'.on = st.waiting                          \* waitingWrite !== null
    /\ waiting'.on => DocMatches(waiting'.doc, st.waitingDoc)   \* waitingWrite.document
    /\ inflight'.on = st.inflight                        \* setItem calls not settled
    /\ now' = st.now
    /\ app' = st.app
    /\ Len(stack') = Len(st.stack)
    /\ \A i \in DOMAIN st.stack :
          /\ stack'[i].kind = st.stack[i].kind
          /\ stack'[i].mode = st.stack[i].mode
          /\ stack'[i].board = st.stack[i].board

\* useGame's own state, for the session at position i of the stack.
ValidateSession(i) ==
    LET s == stack'[i] IN
    /\ s.ready
    /\ s.grid = ev.sess.grid                             \* stateRef.current.grid
    /\ Len(s.past) = ev.sess.past                        \* stateRef.current.past.length
    /\ Len(s.fut) = ev.sess.fut                          \* stateRef.current.future.length
    /\ s.latched = ev.sess.latched                       \* completionRequestedRef.current
    /\ s.hint = ev.sess.hint                             \* hintUsedRef.current
    /\ s.start = ev.sess.start                           \* startedAtRef.current

ValidateRender ==
    /\ DocMatches(ui'.doc, ev.ui.doc)
    /\ ui'.loading = ev.ui.loading
    /\ ui'.rday = ev.ui.today                            \* DailyReminderSync `today`
    /\ ui'.day = ev.ui.day                               \* LeaderboardSync `day`
    /\ ui'.err = ev.ui.err                               \* storageError

ValidateDisk == DiskMatches(disk', ev.disk)

ValidateReminders ==
    /\ scheduled' = BagOfJson(ev.scheduled)
    /\ Len(runs') = ev.syncs

ValidateSubmit ==
    /\ timer'.on = ev.timer
    /\ lastSent' = KeyOfJson(ev.lastSent)                \* lastSentRef.current
    /\ Len(reqs') = ev.reqs

-----------------------------------------------------------------------------
(* Action wrappers *)

IsEvent(name) == l <= Len(TraceLog) /\ ev.name = name
StepTrace == l' = l + 1
Matched == ValidatePostState /\ StepTrace

\* --- write queue ---
TStartWrite ==
    /\ IsEvent("StartWrite") /\ StartWrite
    /\ DocMatches(inflight'.doc, ev.written)             \* what setItem receives
    /\ Matched
TFinishWrite == IsEvent("FinishWrite") /\ FinishWrite /\ ValidateDisk /\ Matched
TFailWrite == IsEvent("FailWrite") /\ FailWrite /\ ValidateDisk /\ Matched
THangWrite == IsEvent("HangWrite") /\ HangWrite /\ ValidateDisk /\ Matched

\* --- hydration ---
LoadedMatches(h) ==
    /\ h.can = ev.loaded.canPersist
    /\ h.err = ev.loaded.err
    /\ DocMatches(h.doc, ev.loaded.doc)
THydrateRead ==
    /\ IsEvent("HydrateRead") /\ HydrateRead(ev.load)
    /\ LoadedMatches(hyd'[ev.load]) /\ Len(hyd') = ev.loads /\ Matched
THydrateReadFail ==
    /\ IsEvent("HydrateReadFail") /\ HydrateReadFail(ev.load)
    /\ LoadedMatches(hyd'[ev.load]) /\ Len(hyd') = ev.loads /\ Matched
THydrateApply ==
    /\ IsEvent("HydrateApply") /\ HydrateApply(ev.load)
    /\ err' = ev.err                                     \* given to setStorageError
    /\ Len(hyd') = ev.loads /\ Matched

\* --- render and effects ---
TRender == IsEvent("Render") /\ Render /\ ValidateRender /\ Matched
TEffReminder ==
    /\ IsEvent("EffReminder") /\ EffReminder
    /\ remDeps' = [on |-> ev.plan.on, hour |-> ev.plan.hour, streak |-> ev.plan.streak,
                   today |-> ev.plan.today, done |-> ev.plan.done]
    /\ ValidateReminders /\ Matched
TEffPlayerId == IsEvent("EffPlayerId") /\ EffPlayerId /\ Matched
TEffTicketDay == IsEvent("EffTicketDay") /\ EffTicketDay /\ Matched
TEffSubmit ==
    /\ IsEvent("EffSubmit") /\ EffSubmit
    /\ lbKey' = KeyOfJson(ev.key)
    /\ ValidateSubmit /\ Matched

\* --- process and provider ---
\* What the new component tree starts with, and what outlived the old one.
ValidateFreshTree ==
    ValidateDisk /\ ValidateRender /\ ValidateReminders /\ ValidateSubmit
TCrash == IsEvent("Crash") /\ Crash(ev.applied) /\ ValidateFreshTree /\ Matched
TRemount == IsEvent("Remount") /\ Remount /\ ValidateFreshTree /\ Matched

\* --- settings, shop, import ---
TSetPreference == IsEvent("SetPreference") /\ SetPreference /\ Matched
TCommitOther == IsEvent("CommitOther") /\ CommitOther /\ Matched
TSetPlayerName == IsEvent("SetPlayerName") /\ SetPlayerName(ev.playerName) /\ Matched
TSetReminder == IsEvent("SetReminder") /\ SetReminder(ev.on, ev.hour) /\ Matched
TBuyCosmetic == IsEvent("BuyCosmetic") /\ BuyCosmetic /\ Matched
TImport == IsEvent("Import") /\ Import(DocOfJson(ev.imported)) /\ Matched

\* --- navigation ---
\* `today` is the date the archive screen was drawn with.  Home follows the
\* clock, so a daily opened there must be the one of the current date.
TReopenMenu ==
    /\ IsEvent("ReopenMenu") /\ ReopenMenu
    /\ Top'.seen = ev.today /\ Matched
TOpenDaily ==
    /\ IsEvent("OpenDaily")
    /\ IF ev.from = "archive" THEN Top.seen = ev.today /\ ev.board = ev.today
       ELSE ev.board = now
    /\ OpenDaily(ev.board) /\ Matched
TOpenArchive ==
    /\ IsEvent("OpenArchive") /\ Top.seen = ev.today
    /\ OpenArchive(ev.board) /\ Matched
TOpenWeekly == IsEvent("OpenWeekly") /\ OpenWeekly /\ Matched
TOpenHell == IsEvent("OpenHell") /\ OpenHell /\ Matched
TOpenFree == IsEvent("OpenFree") /\ OpenFree /\ Matched
TResumeFree == IsEvent("ResumeFree") /\ ResumeFree /\ Matched
TOpenCampaign == IsEvent("OpenCampaign") /\ OpenCampaign(ev.board) /\ Matched
TBack == IsEvent("Back") /\ Back /\ Matched
TOpenMenu == IsEvent("OpenMenu") /\ OpenMenu /\ Matched
TShowSummary == IsEvent("ShowSummary") /\ ShowSummary /\ Matched
TReplayDaily == IsEvent("ReplayDaily") /\ ReplayDaily /\ Matched
TNextBoard == IsEvent("NextBoard") /\ NextBoard /\ Matched

\* --- sessions ---
TInitSession ==
    /\ IsEvent("InitSession") /\ InitSession(ev.at)
    /\ ValidateSession(ev.at) /\ Matched
TMove ==
    /\ IsEvent("Move") /\ Move(ev.sess.grid)
    /\ ValidateSession(Len(stack)) /\ Matched
TUndo == IsEvent("Undo") /\ Undo /\ ValidateSession(Len(stack)) /\ Matched
TRedo == IsEvent("Redo") /\ Redo /\ ValidateSession(Len(stack)) /\ Matched
TRestart == IsEvent("Restart") /\ Restart /\ ValidateSession(Len(stack)) /\ Matched
TMarkHintUsed ==
    /\ IsEvent("MarkHintUsed") /\ MarkHintUsed
    /\ ValidateSession(Len(stack)) /\ Matched
TSolvedEffect ==
    /\ IsEvent("SolvedEffect") /\ SolvedEffect(ev.at)
    /\ ValidateSession(ev.at) /\ Matched

\* --- dates and time ---
TMidnight == IsEvent("Midnight") /\ Midnight /\ ValidateReminders /\ Matched
TDateStepBack == IsEvent("DateStepBack") /\ DateStepBack /\ ValidateReminders /\ Matched
TReminderHourPasses ==
    /\ IsEvent("ReminderHourPasses") /\ ReminderHourPasses
    /\ ValidateReminders /\ Matched
TGoAway == IsEvent("GoAway") /\ GoAway /\ Matched
TResume == IsEvent("Resume") /\ Resume /\ remToday' = ev.today /\ Matched
TTick == IsEvent("Tick") /\ Tick /\ clock' = ev.clock /\ Matched

\* --- reminder syncs ---
TCancelDone ==
    /\ IsEvent("CancelDone") /\ CancelDone(ev.sync)
    /\ runs[ev.sync].plan.on = ev.plan.on /\ runs[ev.sync].plan.hour = ev.plan.hour
    /\ ValidateReminders /\ Matched
TScheduleDone ==
    /\ IsEvent("ScheduleDone") /\ ScheduleDone(ev.sync)
    /\ runs[ev.sync].plan.on = ev.plan.on /\ runs[ev.sync].plan.hour = ev.plan.hour
    /\ ValidateReminders /\ Matched

\* --- leaderboard ---
SameRequest == /\ reqs[ev.req].key = KeyOfJson(ev.key)
               /\ reqs[ev.req].st = ev.method            \* "patch" or "post"
TTimerFires ==
    /\ IsEvent("TimerFires") /\ TimerFires
    /\ reqs'[Len(reqs')].key = KeyOfJson(ev.key)
    /\ ValidateSubmit /\ Matched
TServerHandles ==
    /\ IsEvent("ServerHandles") /\ ServerHandles(ev.req)
    /\ SameRequest
    /\ reqs[ev.req].cli = "wait" => reqs'[ev.req].srv = ev.answer
       \* the record after the request: a key, or pid 0 when there is none
    /\ IF ev.record.pid = 0 THEN ev.key.pid \notin DOMAIN server'
       ELSE ev.key.pid \in DOMAIN server' /\ server'[ev.key.pid] = KeyOfJson(ev.record)
    /\ ValidateSubmit /\ Matched
TClientSees ==
    /\ IsEvent("ClientSees") /\ ClientSees(ev.req)
    /\ SameRequest /\ reqs[ev.req].srv = ev.answer
    /\ ValidateSubmit /\ Matched
TClientTimeout ==
    /\ IsEvent("ClientTimeout") /\ ClientTimeout(ev.req)
    /\ SameRequest /\ ValidateSubmit /\ Matched
TNetworkFails ==
    /\ IsEvent("NetworkFails") /\ NetworkFails(ev.req)
    /\ SameRequest /\ ValidateSubmit /\ Matched

-----------------------------------------------------------------------------
(* No silent actions: every step of the spec that the code can show has its *)
(* own event.                                                               *)

-----------------------------------------------------------------------------

\* The trace may start on any day of its calendar, and with or without a record
\* on the server.
TraceInit ==
    /\ l = 1
    /\ InitAt(Cfg.day)
    /\ (DOMAIN server /= {}) = Cfg.record

TraceNext ==
    \/ TStartWrite \/ TFinishWrite \/ TFailWrite \/ THangWrite
    \/ THydrateRead \/ THydrateReadFail \/ THydrateApply
    \/ TRender \/ TEffReminder \/ TEffPlayerId \/ TEffTicketDay \/ TEffSubmit
    \/ TCrash \/ TRemount
    \/ TSetPreference \/ TCommitOther \/ TSetPlayerName \/ TSetReminder
    \/ TBuyCosmetic \/ TImport
    \/ TReopenMenu \/ TOpenDaily \/ TOpenArchive \/ TOpenWeekly \/ TOpenHell \/ TOpenFree
    \/ TResumeFree \/ TOpenCampaign \/ TBack \/ TOpenMenu \/ TShowSummary
    \/ TReplayDaily \/ TNextBoard
    \/ TInitSession \/ TMove \/ TUndo \/ TRedo \/ TRestart \/ TMarkHintUsed
    \/ TSolvedEffect
    \/ TMidnight \/ TDateStepBack \/ TReminderHourPasses \/ TGoAway \/ TResume \/ TTick
    \/ TCancelDone \/ TScheduleDone
    \/ TTimerFires \/ TServerHandles \/ TClientSees \/ TClientTimeout \/ TNetworkFails

traceVars == <<vars, l>>

TraceSpec == TraceInit /\ [][TraceNext]_traceVars /\ WF_traceVars(TraceNext)

\* Must be checked: without it TLC reports success even if l never moves.
TraceMatched == <>(l > Len(TraceLog))

TraceAlias ==
    [ l        |-> l,
      len      |-> Len(TraceLog),
      event    |-> IF l <= Len(TraceLog) THEN ev.name ELSE "DONE",
      expected |-> IF l <= Len(TraceLog) THEN ev ELSE "DONE",
      ref      |-> ref,
      ui       |-> ui,
      loading  |-> loading,
      canPersist |-> canPersist,
      err      |-> err,
      dirty    |-> dirty,
      effq     |-> effq,
      flushing |-> flushing,
      hyd      |-> hyd,
      waiting  |-> waiting,
      inflight |-> inflight,
      disk     |-> disk,
      stack    |-> stack,
      now      |-> now,
      app      |-> app,
      clock    |-> clock,
      remToday |-> remToday,
      remDeps  |-> remDeps,
      runs     |-> runs,
      scheduled |-> scheduled,
      lbKey    |-> lbKey,
      timer    |-> timer,
      lastSent |-> lastSent,
      reqs     |-> reqs,
      server   |-> server ]

=============================================================================
