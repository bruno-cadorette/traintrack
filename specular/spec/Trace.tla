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

DraftOfJson(j) == [board |-> j.board, grid |-> j.grid, clk |-> j.clk, el |-> j.el,
                   hint |-> j.hint, u |-> j.u]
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
                !.freeSet  = SetOf(j.freeSet),
                !.shop     = j.shop,
                !.pref     = j.pref,
                !.name     = j.name,
                !.remOn    = j.remOn,
                !.remHour  = j.remHour,
                !.tday     = TicketDayOfJson(j.tday),
                !.hist     = [x \in Days |-> j.hist[x]],
                !.pid      = j.pid,
                !.rmv      = j.rmv,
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
    /\ d.freeSet = SetOf(j.freeSet)
    /\ d.shop = j.shop
    /\ d.pref = j.pref
    /\ d.name = j.name
    /\ d.remOn = j.remOn
    /\ d.remHour = j.remHour
    /\ d.tday = TicketDayOfJson(j.tday)
    /\ \A x \in Days : d.hist[x] = j.hist[x]
    /\ d.pid = j.pid
    /\ d.rmv = j.rmv

\* Only a readable document has a content to compare.
DiskMatches(dk, j) ==
    /\ dk.kind = j.kind
    /\ dk.kind \in {"ok", "partial"} => DocMatches(dk.doc, j.doc)

KeyOfJson(j) ==
    [pid |-> j.pid, name |-> j.name, day |-> j.day, total |-> j.total, dayT |-> j.dayT,
     rm |-> j.rm]
RecordOfJson(j) ==
    [name |-> j.name, day |-> j.day, total |-> j.total, dayT |-> j.dayT, rev |-> j.rev]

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
    /\ retryable' = st.retryable                         \* retryableRef.current
    /\ rtimer' = st.retryTimer                           \* retryTimerRef: still set
       \* unsavedRef.current.length; write() removes the saved changes a few promise
       \* steps after setItem has answered, so not at the two write events.
    /\ (Tracked' /\ ev.name \notin {"FinishWrite", "StartWrite"}) => Len(unsaved') = st.unsaved
    /\ (hyd' /= <<>>) = st.reading                       \* readingRef.current !== null
    /\ imp' = st.imports                                 \* importCount (last value set)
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
    /\ s.key = ev.sess.key                               \* importCount of initializedSessionRef
    /\ s.grid = ev.sess.grid                             \* stateRef.current.grid
    /\ Len(s.past) = ev.sess.past                        \* stateRef.current.past.length
    /\ Len(s.fut) = ev.sess.fut                          \* stateRef.current.future.length
    /\ s.latched = ev.sess.latched                       \* completionRequestedRef.current
    /\ s.won = ev.sess.won                               \* wonRef.current
    /\ s.hint = ev.sess.hint                             \* hintUsedRef.current
    /\ s.act = ev.sess.act                               \* activeRef.current
    /\ (s.since /= -1) = ev.sess.running                 \* runningSinceRef.current
    /\ s.mode \in WallModes => s.start = ev.sess.start   \* startedAtRef.current
    /\ Elapsed(s) = ev.sess.elapsed                      \* elapsedNow()
    /\ s.last.on = ev.sess.last.on                       \* lastDraftRef.current
    /\ s.last.on => (s.last.grid = ev.sess.last.grid /\ s.last.el = ev.sess.last.el)

ValidateRender ==
    /\ DocMatches(ui'.doc, ev.ui.doc)
    /\ ui'.loading = ev.ui.loading
    /\ ui'.day = ev.ui.day                               \* useToday() of both syncs
    /\ ui'.err = ev.ui.err                               \* storageError
    /\ ui'.can = ev.ui.canPersist
    /\ ui'.imp = ev.ui.imports

ValidateDisk == DiskMatches(disk', ev.disk)

ValidateReminders ==
    /\ scheduled' = BagOfJson(ev.scheduled)
    /\ Len(runs') = ev.syncs

ValidateSubmit ==
    /\ job'.st = ev.job                                  \* what the send effect waits for
    /\ settled' = KeyOfJson(ev.settled)                  \* settledKeyRef.current
    /\ Len(snds') = ev.sends
    /\ Len(orph') = ev.late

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
TSlowWrite ==
    /\ IsEvent("SlowWrite") /\ SlowWrite /\ err' = ev.err
    /\ waiting'.slow /= waiting.slow <=> ev.waits        \* the timer of which write
    /\ Matched

\* --- reading the save ---
LoadedMatches(h) ==
    /\ h.can = ev.loaded.canPersist
    /\ h.err = ev.loaded.err
    /\ DocMatches(h.doc, ev.loaded.doc)
THydrateRead ==
    /\ IsEvent("HydrateRead") /\ HydrateRead(1)
    /\ hyd[1].queued = ev.queued                         \* answered by newestWrite
    /\ LoadedMatches(hyd'[1]) /\ Matched
THydrateReadFail ==
    /\ IsEvent("HydrateReadFail") /\ HydrateReadFail(1)
    /\ LoadedMatches(hyd'[1]) /\ Matched
THydrateApply ==
    /\ IsEvent("HydrateApply") /\ HydrateApply(1)
    /\ err' = ev.err                                     \* given to setStorageError
    /\ Matched
TLateWrite == IsEvent("LateWrite") /\ LateWrite /\ Matched
TRetryRead == IsEvent("RetryRead") /\ RetryRead /\ Matched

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
TImportBackup ==
    /\ IsEvent("ImportBackup") /\ ImportBackup(DocOfJson(ev.imported))
       \* whether the copy succeeds is seen when the import goes on
    /\ \A k \in (l + 1)..Len(TraceLog) :
          (/\ TraceLog[k].event.name = "Import"
           /\ \A j \in (l + 1)..(k - 1) : TraceLog[j].event.name /= "Import")
              => bak' = TraceLog[k].event.backup
    /\ Matched
TImport ==
    /\ IsEvent("Import")
    /\ IF impq = <<>> THEN Import(DocOfJson(ev.imported))
       ELSE /\ impq = <<DocOfJson(ev.imported)>> /\ ImportStore
            /\ bak = ev.backup                           \* under PROGRESS_BACKUP_KEY
    /\ Matched

\* --- navigation ---
\* `today` is the date the archive screen was drawn with.
TReopenMenu ==
    /\ IsEvent("ReopenMenu") /\ ReopenMenu
    /\ Top'.seen = ev.today /\ Matched
TOpenDaily ==
    /\ IsEvent("OpenDaily")
    /\ ev.from = "archive" => (Top.seen = ev.today /\ ev.board <= ev.today)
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
TBackToMenu == IsEvent("BackToMenu") /\ BackToMenu /\ Matched
TBackToMap == IsEvent("BackToMap") /\ BackToMap /\ Matched
TOpenMenu == IsEvent("OpenMenu") /\ OpenMenu /\ Matched
TShowSummary == IsEvent("ShowSummary") /\ ShowSummary /\ Matched
TReplayDaily == IsEvent("ReplayDaily") /\ ReplayDaily /\ Matched
TNextBoard == IsEvent("NextBoard") /\ NextBoard /\ Matched

\* --- sessions ---
TInitSession ==
    /\ IsEvent("InitSession") /\ InitSession(ev.at)
    /\ ValidateSession(ev.at) /\ Matched
TReturnKeeps ==
    /\ IsEvent("ReturnKeeps") /\ ReturnKeeps(ev.at)
    /\ ValidateSession(ev.at) /\ Matched
TLeaveSession ==
    /\ IsEvent("LeaveSession") /\ LeaveSession(ev.at)
    /\ ValidateSession(ev.at) /\ Matched
TReturnSession ==
    /\ IsEvent("ReturnSession") /\ ReturnSession(ev.at)
    /\ ValidateSession(ev.at) /\ Matched
TLeaveClosed ==
    /\ IsEvent("LeaveClosed") /\ LeaveClosed
    /\ Head(closing).mode = ev.mode /\ Head(closing).board = ev.board
    /\ Matched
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
    /\ IsEvent("SolvedEffect") /\ (SolvedEffect(ev.at) \/ StaleSolvedEffect(ev.at))
    /\ ValidateSession(ev.at) /\ Matched

\* --- dates and time ---
TMidnight == IsEvent("Midnight") /\ Midnight /\ ValidateReminders /\ Matched
TDateStepBack == IsEvent("DateStepBack") /\ DateStepBack /\ ValidateReminders /\ Matched
TReminderHourPasses ==
    /\ IsEvent("ReminderHourPasses") /\ ReminderHourPasses
    /\ ValidateReminders /\ Matched
TGoAway == IsEvent("GoAway") /\ GoAway /\ Matched
TResume == IsEvent("Resume") /\ Resume /\ Matched
TTick == IsEvent("Tick") /\ Tick /\ clock' = ev.clock /\ Matched

\* --- reminder syncs ---
SamePlan(r) == r.plan.on = ev.plan.on /\ r.plan.hour = ev.plan.hour
TSyncTurn ==
    /\ IsEvent("SyncTurn") /\ SyncTurn
    /\ SamePlan(runs[1]) /\ (Len(runs) > 1) = ev.skipped
    /\ ValidateReminders /\ Matched
TCancelDone ==
    /\ IsEvent("CancelDone") /\ CancelDone(1) /\ SamePlan(runs[1])
    /\ ValidateReminders /\ Matched
TScheduleDone ==
    /\ IsEvent("ScheduleDone") /\ ScheduleDone(1) /\ SamePlan(runs[1])
    /\ ValidateReminders /\ Matched

\* --- leaderboard ---
SameSend == /\ snds[ev.send].key = KeyOfJson(ev.key)
            /\ snds[ev.send].st = ev.op                  \* "get", "patch" or "post"
TTimerFires ==
    /\ IsEvent("TimerFires") /\ TimerFires
    /\ job.key = KeyOfJson(ev.key)
    /\ ValidateSubmit /\ Matched
TSendStarts ==
    /\ IsEvent("SendStarts") /\ SendStarts
    /\ job.key = KeyOfJson(ev.key)
    /\ ValidateSubmit /\ Matched
\* `record`: the record after the request, rev -1 when there is none.
ServerMatches(pid) ==
    IF ev.record.rev = -1 THEN pid \notin DOMAIN server'
    ELSE pid \in DOMAIN server' /\ server'[pid] = RecordOfJson(ev.record)
TServerHandles ==
    /\ IsEvent("ServerHandles") /\ ServerHandles(ev.send)
    /\ SameSend
    /\ snds'[ev.send].srv = ev.answer
    /\ ServerMatches(ev.key.pid)
    /\ ValidateSubmit /\ Matched
TServerHandlesLate ==
    /\ IsEvent("ServerHandlesLate")
    /\ \E i \in DOMAIN orph :
          /\ orph[i].st = ev.op /\ orph[i].pid = ev.pid /\ orph[i].body = RecordOfJson(ev.body)
          /\ (\A k \in 1..(i - 1) : orph[k] /= orph[i])
          /\ ServerHandlesLate(i)
    /\ ServerMatches(ev.pid)
    /\ ValidateSubmit /\ Matched
TClientSees ==
    /\ IsEvent("ClientSees") /\ ClientSees(ev.send)
    /\ SameSend /\ snds[ev.send].srv = ev.answer
    /\ ValidateSubmit /\ Matched
TClientTimeout ==
    /\ IsEvent("ClientTimeout") /\ ClientTimeout(ev.send)
    /\ SameSend /\ ValidateSubmit /\ Matched
TNetworkFails ==
    /\ IsEvent("NetworkFails") /\ NetworkFails(ev.send)
    /\ SameSend /\ ValidateSubmit /\ Matched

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
    \/ TStartWrite \/ TFinishWrite \/ TFailWrite \/ THangWrite \/ TSlowWrite
    \/ THydrateRead \/ THydrateReadFail \/ THydrateApply \/ TLateWrite \/ TRetryRead
    \/ TRender \/ TEffReminder \/ TEffPlayerId \/ TEffTicketDay \/ TEffSubmit
    \/ TCrash \/ TRemount
    \/ TSetPreference \/ TCommitOther \/ TSetPlayerName \/ TSetReminder
    \/ TBuyCosmetic \/ TImport \/ TImportBackup
    \/ TReopenMenu \/ TOpenDaily \/ TOpenArchive \/ TOpenWeekly \/ TOpenHell \/ TOpenFree
    \/ TResumeFree \/ TOpenCampaign \/ TBack \/ TBackToMenu \/ TBackToMap \/ TOpenMenu
    \/ TShowSummary \/ TReplayDaily \/ TNextBoard
    \/ TInitSession \/ TReturnKeeps \/ TLeaveSession \/ TReturnSession \/ TLeaveClosed
    \/ TMove \/ TUndo \/ TRedo \/ TRestart \/ TMarkHintUsed \/ TSolvedEffect
    \/ TMidnight \/ TDateStepBack \/ TReminderHourPasses \/ TGoAway \/ TResume \/ TTick
    \/ TSyncTurn \/ TCancelDone \/ TScheduleDone
    \/ TTimerFires \/ TSendStarts \/ TServerHandles \/ TServerHandlesLate
    \/ TClientSees \/ TClientTimeout \/ TNetworkFails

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
      retryable |-> retryable,
      rtimer   |-> rtimer,
      unsaved  |-> unsaved,
      lateW    |-> lateW,
      imp      |-> imp,
      impq     |-> impq,
      closing  |-> closing,
      refr     |-> refr,
      waiting  |-> waiting,
      inflight |-> inflight,
      disk     |-> disk,
      stack    |-> stack,
      now      |-> now,
      app      |-> app,
      clock    |-> clock,
      remDeps  |-> remDeps,
      runs     |-> runs,
      scheduled |-> scheduled,
      lbKey    |-> lbKey,
      job      |-> job,
      settled  |-> settled,
      snds     |-> snds,
      orph     |-> orph,
      viol     |-> viol,
      server   |-> server ]

=============================================================================
