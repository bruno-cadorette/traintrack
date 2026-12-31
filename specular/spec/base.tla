-------------------------------- MODULE base --------------------------------
(***************************************************************************)
(* TrainTrack: local progress document, sessions and synchronizers.        *)
(* Source: bruno-cadorette/traintrack @ cef8782 (paths below are relative  *)
(* to the repository root).  Category A.                                   *)
(*                                                                         *)
(* One JSON progress document is changed in memory (progressRef), rendered *)
(* by React (ui), and saved through a coalescing write queue (waiting,     *)
(* inflight, disk).  Game sessions, the leaderboard sync, the reminder     *)
(* sync, the save import and the local date all act on that document.      *)
(*                                                                         *)
(* GRANULARITY.  JavaScript is single-threaded.  Code between two `await`  *)
(* points, timers, effects or event handlers is one action.  Passive       *)
(* effects of one React render run back to back: they are separate actions *)
(* here (one per effect), but `flushing` stops anything else from running  *)
(* between them.                                                           *)
(*                                                                         *)
(* GHOST STATE (no counterpart in the code) is marked GHOST.  Contract     *)
(* breaches that are visible only in the step where they happen are        *)
(* recorded in the ghost set `viol`, by kind (see ViolKinds).              *)
(***************************************************************************)
EXTENDS Integers, Sequences, FiniteSets, TLC

CONSTANTS
    Modes,                 \* subset of {"campaign","daily","archive","weekly","free","hell"}
    Levels,                \* campaign levels, 1..n with n <= 4
    MaxDay,                \* calendar days are 1..MaxDay
    DaysPerWeek,           \* 7 in reality; 1 gives a new weekly board every day
    GridMax,               \* a grid is its number of right cells: 0..GridMax, GridMax = solved
    TargetTime,            \* campaign target time (stars.ts:12-16)
    CosmeticPrice,         \* price of one shop item (content/cosmetics.ts)
    Names,                 \* leaderboard names the player may type ("" = none)
    Hours,                 \* reminder hours (progressStorage.ts:29)
    DaysAhead,             \* REMINDER_DAYS_AHEAD (reminders.ts:9)
    MaxChange,             \* GHOST: number of commits tracked one by one (0 = none)
    RemindersSupported,    \* remindersSupported() (reminders.ts:11-13)
    NotifGranted,          \* notification permission granted by the system
    LeaderboardConfigured, \* isLeaderboardConfigured() (api.ts:50-52)
    StrictMode,            \* React StrictMode double mount; FALSE in the shipped app
    BatchedRender,         \* a mounting screen renders all pending provider updates
    InitialDisks,          \* possible stored documents at first launch: set of [kind, doc]
    ImportDocs             \* documents a pasted save code may contain

VARIABLES
    \* --- ProgressProvider (ProgressProvider.tsx:124-177) ---
    ref,          \* progressRef.current
    ui,           \* last render: [doc, loading, err, day, rday]
    loading,      \* React state isLoading
    canPersist,   \* canPersistRef.current
    err,          \* storageError: none|unavailable|unreadable|partial|notSaved
    dirty,        \* the document or isLoading was set since the last render
    gen,          \* provider instance number (mountedRef belongs to one instance)
    hyd,          \* hydrateProgress calls under way
    \* --- write queue, module level (progressStorage.ts:608-668) ---
    disk,         \* [kind, doc] under PROGRESS_STORAGE_KEY
    waiting,      \* waitingWrite
    inflight,     \* the setItem call under way
    \* --- commit bookkeeping (GHOST) ---
    nchg, res, epoch, lastImp, disk0,
    \* --- navigation stack and useGame sessions ---
    stack, usedFree,
    spent, viol,  \* GHOST
    \* --- React passive effects ---
    effq, flushing,
    \* --- local date and app state ---
    now, late, app,
    \* --- DailyReminderSync / reminders.ts ---
    remToday, remDeps, runs, scheduled,
    expect,       \* GHOST: result of the latest plan
    \* --- LeaderboardSync / api.ts / server ---
    lbKey, timer, lastSent, reqs, server,
    lbClean,      \* GHOST: no failure and no overlap in this process
    \* --- wall clock for play time ---
    clock

provVars  == <<ref, ui, loading, canPersist, err, dirty, gen, hyd>>
queueVars == <<disk, waiting, inflight>>
chgVars   == <<nchg, res, epoch, lastImp, disk0>>
sessVars  == <<stack, usedFree, spent, viol>>
effVars   == <<effq, flushing>>
dateVars  == <<now, late, app>>
remVars   == <<remToday, remDeps, runs, scheduled, expect>>
lbVars    == <<lbKey, timer, lastSent, reqs, server, lbClean>>
vars == <<provVars, queueVars, chgVars, sessVars, effVars, dateVars, remVars,
          lbVars, clock>>

-----------------------------------------------------------------------------
(* Helpers *)

Max(a, b) == IF a >= b THEN a ELSE b
Min(a, b) == IF a <= b THEN a ELSE b

Days == 1..MaxDay

\* Modes with a best time per date or week (dailyBestTimes, archiveBestTimes,
\* weeklyBestTimes; progressStorage.ts:42-50,66-67).
TimedModes == Modes \cap {"daily", "archive", "weekly"}

\* Modes whose draft stores an absolute start (startedAtMs) instead of the play
\* time so far (elapsedMs): useGame.ts:131-138,168-171.
WallModes == {"daily", "archive"}

\* Modes whose duration is stored (time or stars): useGame.ts:193-202.
RecordedModes == {"campaign", "daily", "archive", "weekly"}

CampSlot(l) == CASE l = 1 -> "camp1" [] l = 2 -> "camp2"
                 [] l = 3 -> "camp3" [] l = 4 -> "camp4"

\* One draft slot per mode, but one per level for the campaign
\* (progressStorage.ts:40-41,49,65,69,77).
SlotOf(m, b) == IF m = "campaign" THEN CampSlot(b) ELSE m
Slots == (Modes \ {"campaign"})
         \cup (IF "campaign" \in Modes THEN {CampSlot(l) : l \in Levels} ELSE {})

WeekOf(d) == ((d - 1) \div DaysPerWeek) + 1

\* A draft: board (date, week, level or free id; 0 = no draft), grid, clk
\* (startedAtMs in WallModes, elapsedMs elsewhere) and the campaign hint flag.
NoDraft == [board |-> 0, grid |-> 0, clk |-> 0, hint |-> FALSE]

NoTicketDay == [date |-> 0, start |-> 0]

\* createEmptyProgress().  chg, ep, earn and freeIds are GHOST fields:
\*   chg     numbers of the commits this document contains (0 = the save that
\*           was on the device at first launch)
\*   ep      number of the import this document comes from (0 = none)
\*   earn    tickets earned while the local date was d
\*   freeIds free boards counted in freeN
EmptyDoc ==
    [ draft    |-> [s \in Slots |-> NoDraft],
      best     |-> [m \in TimedModes |-> [d \in Days |-> -1]],
      stars    |-> [l \in Levels |-> 0],
      hell     |-> 0,
      freeN    |-> 0,
      freeLast |-> 0,
      shop     |-> 0,
      pref     |-> 0,
      name     |-> "",
      remOn    |-> FALSE,
      remHour  |-> 18,                   \* progressStorage.ts:113
      tday     |-> NoTicketDay,
      pid      |-> 0,
      chg      |-> {},
      ep       |-> 0,
      earn     |-> [d \in Days |-> 0],
      freeIds  |-> {} ]

\* Defaults used by base.cfg: a device without a save, and no import.
BaseInitialDisks == {[kind |-> "absent", doc |-> EmptyDoc]}
BaseImportDocs == {}

\* wallet.ts:8-13,34-53.  Of the achievement rewards only "new-look" (first
\* purchase, achievements.ts:210-219) is kept, because it makes a purchase earn.
Earned(doc) ==
    LET best(m)  == IF m \in TimedModes
                    THEN Cardinality({d \in Days : doc.best[m][d] >= 0}) ELSE 0
        stars(k) == Cardinality({l \in Levels : doc.stars[l] >= k})
    IN  10 * (stars(1) + stars(2) + stars(3))
        + 25 * best("daily")
        + 10 * best("archive")
        + 100 * best("weekly")
        + 5 * doc.freeN
        + 50 * doc.hell
        + (IF doc.shop > 0 THEN 20 ELSE 0)

\* wallet.ts:55-64
Balance(doc) == Max(0, Earned(doc) - doc.shop * CosmeticPrice)

\* stats.ts:26-32
DayTickets(doc, day) ==
    IF doc.tday.date = day THEN Max(0, Earned(doc) - doc.tday.start) ELSE 0

DailySolved(doc, d) ==
    "daily" \in Modes /\ d \in Days /\ doc.best["daily"][d] >= 0

\* dailyProgress.ts:83-88
Streak(doc, today) ==
    LET last == IF DailySolved(doc, today) THEN today ELSE today - 1
    IN  Cardinality({d \in 1..last : \A e \in d..last : DailySolved(doc, e)})

\* stars.ts:19-36
StarsFor(dur, hint) ==
    1 + (IF hint THEN 0 ELSE 1) + (IF dur <= TargetTime THEN 1 ELSE 0)

\* --- navigation stack entries ---
Entry(k, m, b, d) ==
    [ kind |-> k, mode |-> m, board |-> b,
      ready |-> FALSE,             \* initializedSessionRef.current = sessionKey
      grid |-> 0, past |-> <<>>, fut |-> <<>>,   \* reducer state
      latched |-> FALSE,           \* completionRequestedRef.current
      hint |-> FALSE,              \* hintUsedRef.current
      start |-> 0,                 \* startedAtRef.current
      seen |-> d,                  \* menus: `today` of the last render
      \* GHOST
      opened |-> d,                \* local date when the screen was opened
      ep |-> 0,                    \* import the grid and clock belong to
      hep |-> 0,                   \* import the hint flag belongs to
      rec |-> 0,                   \* completions recorded for this attempt
      own |-> FALSE,               \* the draft now in the slot is this session's
      stale |-> FALSE,             \* another session moved in the slot since
      over |-> FALSE ]             \* another session completed this board since

\* `hub` stands for any chain of menus on top of the last game screen (Home,
\* Campaign, FreePlay, DailyArchive, Tutorial): they keep no session.
Hub(d)        == Entry("hub", "", 0, d)
Summary(b, d) == Entry("summary", "daily", b, d)
Game(m, b, d) == Entry("game", m, b, d)

Top == stack[Len(stack)]
IsGame(e) == e.kind = "game"
InSlot(e, sl) == IsGame(e) /\ SlotOf(e.mode, e.board) = sl

\* --- write queue entries ---
NoEntry == [on |-> FALSE, doc |-> EmptyDoc, who |-> {}, cur |-> FALSE, hung |-> FALSE]

\* --- leaderboard ---
NoKey == [pid |-> 0, name |-> "", day |-> 0, total |-> 0, dayT |-> 0]

\* LeaderboardSync.tsx:36-44
SubmissionKey(doc, isLoading, day) ==
    IF ~isLoading /\ doc.pid /= 0 /\ doc.name /= "" /\ LeaderboardConfigured
    THEN [pid |-> doc.pid, name |-> doc.name, day |-> day,
          total |-> Earned(doc), dayT |-> DayTickets(doc, day)]
    ELSE NoKey

NoTimer == [on |-> FALSE, key |-> NoKey]

\* --- reminders ---
\* DailyReminderSync.tsx:16-23,45: the values the sync effect depends on.
RemPlan(doc, today) ==
    [on |-> doc.remOn, hour |-> doc.remHour, streak |-> Streak(doc, today),
     today |-> today, done |-> DailySolved(doc, today)]
NoPlan == [on |-> FALSE, hour |-> 0, streak |-> 0, today |-> 0, done |-> FALSE]

\* reminders.ts:28-43 (getReminderDates)
ReminderDates(day, hour, done, isLate) ==
    { <<day + o, hour>> : o \in {x \in 0..(DaysAhead - 1) :
                                    ~(x = 0 /\ (done \/ isLate))} }

\* Scheduled notifications: a bag of <<day, hour>>, zero counts left out.
AddAll(bag, S) ==
    [x \in DOMAIN bag \cup S |->
        (IF x \in DOMAIN bag THEN bag[x] ELSE 0) + (IF x \in S THEN 1 ELSE 0)]
KeepIf(bag, S) == [x \in S |-> bag[x]]
EmptyBag == <<>>

\* GHOST: kinds of contract breach.
ViolKinds ==
    { "olderMove",          \* an older session replaced a newer draft (S2)
      "openDropsNewer",     \* opening a daily dropped a newer date's draft (S2)
      "completeDropsOther", \* completing a daily dropped another date's draft (S2)
      "revived",            \* an older session re-created a completed board's draft (S2)
      "mixDraft",           \* pre-import grid, clock or hint saved after the import (S3)
      "mixDone",            \* pre-import board credited to the imported save (S3)
      "mixEffect",          \* ticket day computed from the pre-import document (S3)
      "streakWrongDay",     \* daily credited to a day it was not opened on (S5)
      "timeLong",           \* recorded time longer than the time played (S8)
      "timeShort" }         \* recorded time shorter than the time played (S8)

If(c, k) == IF c THEN {k} ELSE {}

-----------------------------------------------------------------------------
(* JavaScript turns *)

\* Nothing runs in the middle of an effect flush.
TurnFree == ~flushing

\* The player can act: the app is in the foreground.
Player == TurnFree /\ app = "active"

-----------------------------------------------------------------------------
(* commit(): ProgressProvider.tsx:153-177, saveProgress(): 647-668 *)

CommitVars == <<ref, dirty, waiting, nchg, res>>
NoCommit == UNCHANGED CommitVars

\* Everything commit() does before its first await: replace progressRef and the
\* React state, then enter the queue.
EnterCommit(next) ==
    LET n == IF nchg < MaxChange THEN nchg + 1 ELSE 0             \* GHOST
        d == [next EXCEPT !.chg = IF n > 0 THEN @ \cup {n} ELSE @] \* GHOST
        r(st) == IF n = 0 THEN res
                 ELSE [res EXCEPT ![n] =
                        [st |-> st, ep |-> d.ep, live |-> TRUE, mnt |-> TRUE]]
    IN  /\ ref' = d                                  \* ProgressProvider.tsx:155
        /\ dirty' = TRUE                             \* :156 setProgress(next)
        /\ nchg' = IF n > 0 THEN n ELSE nchg
        /\ IF canPersist                             \* :157
           THEN \* :162 saveProgress(next)
                \* progressStorage.ts:653-657 a waiting write takes the newer
                \* document and its callers share the result;
                \* :659-666 otherwise a new entry waits for the queue.
                /\ waiting' = [on |-> TRUE, doc |-> d,
                               who |-> waiting.who \cup ({n} \ {0}),
                               cur |-> TRUE, hung |-> FALSE]
                /\ res' = r("pending")
           ELSE \* :158 return false, without touching storageError
                /\ UNCHANGED waiting
                /\ res' = r(IF err = "none" THEN "silent" ELSE "warned")

\* A commit made by any function but replaceProgress.  GHOST earn: tickets
\* earned by this change count for the current local date.
Commit(next) ==
    EnterCommit([next EXCEPT !.earn[now] = @ + Earned(next) - Earned(ref)])

-----------------------------------------------------------------------------
(* Write queue: progressStorage.ts:608-668 *)

\* writeAfter() after the previous write settled: :630-636.
StartWrite ==
    /\ TurnFree
    /\ waiting.on
    /\ ~inflight.on                               \* :626 await previousWrite
    /\ inflight' = waiting                        \* :633 setItem(document)
    /\ waiting' = NoEntry                         \* :630-632 waitingWrite = null
    /\ UNCHANGED <<provVars, disk, chgVars, sessVars, effVars, dateVars,
                   remVars, lbVars, clock>>

\* setItem resolves; its callers continue in commit():163-168.
FinishWrite ==
    /\ TurnFree
    /\ inflight.on /\ ~inflight.hung
    /\ disk' = [kind |-> "ok", doc |-> inflight.doc]
    /\ inflight' = NoEntry
    /\ res' = [c \in DOMAIN res |->
                 IF c \in inflight.who THEN [res[c] EXCEPT !.st = "ok"] ELSE res[c]]
       \* ProgressProvider.tsx:163-167: only a mounted provider clears the
       \* message, and the "indisponible" one is kept.
    /\ err' = IF inflight.cur /\ err /= "unavailable" THEN "none" ELSE err
    /\ UNCHANGED <<ref, ui, loading, canPersist, dirty, gen, hyd, waiting, nchg, epoch,
                   lastImp, disk0, sessVars, effVars, dateVars, remVars, lbVars,
                   clock>>

\* FAULT: setItem rejects; all merged callers get false (:169-174) and
\* keepQueueAlive (:639-645) lets the next entry start.
FailWrite ==
    /\ TurnFree
    /\ inflight.on /\ ~inflight.hung
    /\ inflight' = NoEntry
       \* :170-172 the message is shown only by a mounted provider.
    /\ res' = [c \in DOMAIN res |->
                 IF c \in inflight.who
                 THEN [res[c] EXCEPT !.st = IF res[c].mnt THEN "told" ELSE "silent"]
                 ELSE res[c]]
    /\ err' = IF inflight.cur THEN "notSaved" ELSE err
    /\ lastImp' = IF inflight.doc.ep >= lastImp THEN 0 ELSE lastImp  \* GHOST: told
    /\ UNCHANGED <<ref, ui, loading, canPersist, dirty, gen, hyd, disk, waiting, nchg,
                   epoch, disk0, sessVars, effVars, dateVars, remVars, lbVars,
                   clock>>

\* FAULT: the setItem promise never settles (there is no timeout, :633).
HangWrite ==
    /\ TurnFree
    /\ inflight.on /\ ~inflight.hung
    /\ inflight' = [inflight EXCEPT !.hung = TRUE]
    /\ UNCHANGED <<provVars, disk, waiting, chgVars, sessVars, effVars, dateVars,
                   remVars, lbVars, clock>>

-----------------------------------------------------------------------------
(* Hydration: ProgressProvider.tsx:132-151, loadProgress(): 563-602 *)

NewHydration == [st |-> "reading", doc |-> EmptyDoc, can |-> FALSE, err |-> "none"]

\* The mount effect starts one load; StrictMode runs the effect twice and both
\* loads find mountedRef true (:133-138).
MountHydrations == IF StrictMode THEN <<NewHydration, NewHydration>>
                   ELSE <<NewHydration>>

LoadResult(dk) ==
    CASE dk.kind = "absent"  ->                    \* progressStorage.ts:578-584
           [st |-> "read", doc |-> EmptyDoc, can |-> TRUE, err |-> "none"]
      [] dk.kind = "ok"      ->                    \* :586-593
           [st |-> "read", doc |-> dk.doc, can |-> TRUE, err |-> "none"]
      [] dk.kind = "partial" ->                    \* :586-593 with recovered = true
           [st |-> "read", doc |-> dk.doc, can |-> TRUE, err |-> "partial"]
      [] dk.kind = "bad"     ->                    \* :457-462,591 or :594-601
           [st |-> "read", doc |-> EmptyDoc, can |-> FALSE, err |-> "unreadable"]

\* getItem answers with what is stored at that moment; it does not look at the
\* module-level write queue (:568).
HydrateRead(k) ==
    /\ TurnFree
    /\ k \in 1..Len(hyd)
    /\ hyd[k].st = "reading"
    /\ hyd' = [hyd EXCEPT ![k] = LoadResult(disk)]
    /\ UNCHANGED <<ref, ui, loading, canPersist, err, dirty, gen, queueVars, chgVars,
                   sessVars, effVars, dateVars, remVars, lbVars, clock>>

\* FAULT: getItem rejects (:569-576).
HydrateReadFail(k) ==
    /\ TurnFree
    /\ k \in 1..Len(hyd)
    /\ hyd[k].st = "reading"
    /\ hyd' = [hyd EXCEPT ![k] = [st |-> "read", doc |-> EmptyDoc, can |-> FALSE,
                                  err |-> "unavailable"]]
    /\ UNCHANGED <<ref, ui, loading, canPersist, err, dirty, gen, queueVars, chgVars,
                   sessVars, effVars, dateVars, remVars, lbVars, clock>>

\* hydrateProgress after the await (:136-143).  progressRef is replaced
\* whatever it holds.
HydrateApply(k) ==
    /\ TurnFree
    /\ k \in 1..Len(hyd)
    /\ hyd[k].st = "read"
    /\ ref' = hyd[k].doc                          \* :139-140
    /\ canPersist' = hyd[k].can                   \* :141
    /\ err' = hyd[k].err                          \* :142
    /\ loading' = FALSE                           \* :143
    /\ dirty' = TRUE
    /\ hyd' = SubSeq(hyd, 1, k - 1) \o SubSeq(hyd, k + 1, Len(hyd))
       \* GHOST: the drafts now come from the disk, not from a mounted session.
    /\ stack' = [i \in DOMAIN stack |-> [stack[i] EXCEPT !.own = FALSE]]
    /\ UNCHANGED <<ui, gen, queueVars, chgVars, usedFree, spent, viol, effVars, dateVars,
                   remVars, lbVars, clock>>

-----------------------------------------------------------------------------
(* React render and passive effects *)

\* The context value of the provider changed (ProgressProvider.tsx:586: memo
\* on progress, isLoading and storageError; every commit makes a new document
\* object).
ContextChanged == dirty \/ err /= ui.err
RenderPending == ContextChanged \/ ui.rday /= remToday

\* The provider (and with it every context consumer), or DailyReminderSync alone
\* when only its own `today` changed, renders again.  React flushes pending
\* passive effects before it renders (effq = <<>>).  Effects are queued in tree
\* order (App.tsx:21-26): DailyReminderSync, LeaderboardSync, then one "init" per
\* mounted game that is not initialized yet (AppNavigation; see InitSession).
Render ==
    /\ TurnFree
    /\ effq = <<>>
    /\ RenderPending
    /\ LET ctx    == ContextChanged
           day    == IF ctx THEN now ELSE ui.day       \* LeaderboardSync.tsx:38
           docChg == dirty                             \* deps [document, isLoading]
           rem    == ~loading /\ RemPlan(ref, remToday) /= remDeps
                                                       \* DailyReminderSync.tsx:34-45
           pid    == docChg /\ ~loading /\ ref.pid = 0 \* LeaderboardSync.tsx:23-29
           tday   == docChg /\ ~loading /\ ref.tday.date /= now        \* :30-33
           key    == SubmissionKey(ref, loading, day) /= lbKey         \* :44-60
           inits  == IF loading THEN 0                                 \* useGame.ts:105
                     ELSE Cardinality({i \in DOMAIN stack :
                                          stack[i].kind = "game" /\ ~stack[i].ready})
       IN  /\ ui' = [doc |-> ref, loading |-> loading, err |-> err, day |-> day,
                     rday |-> remToday]
           /\ effq' = (IF rem  THEN <<"reminder">>  ELSE <<>>)
                   \o (IF pid  THEN <<"playerId">>  ELSE <<>>)
                   \o (IF tday THEN <<"ticketDay">> ELSE <<>>)
                   \o (IF key  THEN <<"submit">>    ELSE <<>>)
                   \o [i \in 1..inits |-> "init"]
              \* DailyArchiveScreen.tsx:182 reads the date while it renders.
           /\ stack' = IF ctx
                       THEN [i \in DOMAIN stack |->
                               IF stack[i].kind = "hub"
                               THEN [stack[i] EXCEPT !.seen = now] ELSE stack[i]]
                       ELSE stack
    /\ dirty' = FALSE
    /\ UNCHANGED <<ref, loading, canPersist, err, gen, hyd, queueVars, chgVars,
                   usedFree, spent, viol, flushing, dateVars, remVars, lbVars, clock>>

RunEffect(name) ==
    /\ effq /= <<>>
    /\ Head(effq) = name
    /\ effq' = Tail(effq)
    /\ flushing' = (Tail(effq) /= <<>>)

\* DailyReminderSync.tsx:34-45: starts a sync without waiting for the last one.
\* reminders.ts:75: `now` is read when the call starts.
EffReminder ==
    /\ RunEffect("reminder")
    /\ LET p     == RemPlan(ui.doc, ui.rday)
           dates == IF p.on /\ NotifGranted
                    THEN ReminderDates(now, p.hour, p.done, late) ELSE {}
       IN  /\ remDeps' = p
           /\ IF RemindersSupported               \* reminders.ts:76-78
              THEN /\ runs' = Append(runs, [plan |-> p, day |-> now, late |-> late,
                                            st |-> "cancel"])
                   /\ expect' = AddAll(EmptyBag, dates)                \* GHOST
              ELSE UNCHANGED <<runs, expect>>
    /\ UNCHANGED <<provVars, queueVars, chgVars, sessVars, dateVars, remToday,
                   scheduled, lbVars, clock>>

\* LeaderboardSync.tsx:27-29 and setPlayerId (ProgressProvider.tsx:525-534):
\* the effect looks at the rendered document, the setter at progressRef.
\* newPlayerId() is random; the provider instance number stands for it, since an
\* instance creates at most one.
EffPlayerId ==
    /\ RunEffect("playerId")
    /\ IF ref.pid /= 0                            \* ProgressProvider.tsx:528-530
       THEN NoCommit
       ELSE Commit([ref EXCEPT !.pid = gen])      \* :531
    /\ UNCHANGED <<ui, loading, canPersist, err, gen, hyd, disk, inflight, epoch,
                   lastImp, disk0, sessVars, dateVars, remVars, lbVars, clock>>

\* LeaderboardSync.tsx:30-33 and setTicketDay (ProgressProvider.tsx:505-514):
\* the start of the day is what the RENDERED document has earned.
EffTicketDay ==
    /\ RunEffect("ticketDay")
    /\ IF ui.doc.tday.date = now                  \* LeaderboardSync.tsx:31
          \/ ref.tday.date = now                  \* ProgressProvider.tsx:508-510
       THEN NoCommit /\ UNCHANGED viol
       ELSE /\ Commit([ref EXCEPT !.tday =        \* :511
                         [date |-> now, start |-> Earned(ui.doc)]])
            /\ viol' = viol \cup If(ui.doc.ep < ref.ep, "mixEffect")   \* GHOST
    /\ UNCHANGED <<ui, loading, canPersist, err, gen, hyd, disk, inflight, epoch,
                   lastImp, disk0, stack, usedFree, spent, dateVars, remVars, lbVars,
                   clock>>

\* LeaderboardSync.tsx:46-60: the key changed.  The cleanup of the previous
\* effect clears its timer (:59), then a new 2 s timer may start.
EffSubmit ==
    /\ RunEffect("submit")
    /\ LET key == SubmissionKey(ui.doc, ui.loading, ui.day)
       IN  /\ lbKey' = key
           /\ timer' = IF key = NoKey \/ key = lastSent                \* :47-49
                       THEN NoTimer
                       ELSE [on |-> TRUE, key |-> key]                 \* :50,58
    /\ UNCHANGED <<provVars, queueVars, chgVars, sessVars, dateVars, remVars,
                   lastSent, reqs, server, lbClean, clock>>

-----------------------------------------------------------------------------
(* Process kill and provider remount *)

\* What a new provider instance and a fresh component tree start with.
FreshTree ==
    /\ ref' = EmptyDoc                            \* ProgressProvider.tsx:125-129
    /\ ui' = [doc |-> EmptyDoc, loading |-> TRUE, err |-> "none", day |-> now,
              rday |-> now]
    /\ loading' = TRUE
    /\ canPersist' = FALSE
    /\ err' = "none"
    /\ dirty' = FALSE
    /\ gen' = gen + 1
    /\ hyd' = MountHydrations
    /\ stack' = <<Hub(now)>>
    /\ effq' = <<>>
    /\ flushing' = FALSE
    /\ remToday' = now                            \* DailyReminderSync.tsx:16
    /\ remDeps' = NoPlan
    /\ lbKey' = NoKey
    /\ timer' = NoTimer                           \* LeaderboardSync.tsx:59
    /\ lastSent' = NoKey                          \* LeaderboardSync.tsx:19

\* A request whose sender is gone can still reach the server.
Orphans == SelectSeq(reqs, LAMBDA r : r.srv = "todo")

\* FAULT: the process is killed and the game is launched again.  A setItem call
\* under way may or may not have been carried out; it is never cut in half.
Crash(applied) ==
    /\ TurnFree
    /\ applied => (inflight.on /\ ~inflight.hung)
    /\ disk' = IF applied THEN [kind |-> "ok", doc |-> inflight.doc] ELSE disk
    /\ FreshTree
    /\ waiting' = NoEntry
    /\ inflight' = NoEntry
    /\ res' = [c \in DOMAIN res |->
                 [res[c] EXCEPT !.st = IF @ = "pending" THEN "dead" ELSE @,
                                !.live = FALSE, !.mnt = FALSE]]
    /\ lastImp' = 0
    /\ app' = "active"
    /\ runs' = <<>>
       \* GHOST: a killed sync leaves whatever it had reached.
    /\ expect' = IF runs /= <<>> THEN scheduled ELSE expect
    /\ reqs' = [i \in DOMAIN Orphans |-> [Orphans[i] EXCEPT !.cli = "gone", !.cur = FALSE]]
    /\ lbClean' = (Orphans = <<>>)
    /\ UNCHANGED <<nchg, epoch, disk0, usedFree, spent, viol, now, late, scheduled,
                   server, clock>>

\* FAULT: the provider is mounted again in the same JavaScript runtime.  The
\* module-level queue (progressStorage.ts:610-619), running syncs and requests
\* go on; everything held by components is lost.
Remount ==
    /\ TurnFree
    /\ FreshTree
    /\ waiting'  = [waiting EXCEPT !.cur = FALSE]
    /\ inflight' = [inflight EXCEPT !.cur = FALSE]
    /\ res' = [c \in DOMAIN res |-> [res[c] EXCEPT !.mnt = FALSE]]
    /\ reqs' = [i \in DOMAIN reqs |-> [reqs[i] EXCEPT !.cur = FALSE]]
    /\ lbClean' = (reqs = <<>>)
    /\ UNCHANGED <<disk, nchg, epoch, lastImp, disk0, usedFree, spent, viol, dateVars,
                   runs, scheduled, expect, server, clock>>

-----------------------------------------------------------------------------
(* Settings, shop and import.  None of these buttons is disabled while the   *)
(* document is loading (HomeScreen.tsx:371-406).                              *)

\* The settings dialog, with the save import in it, opens from the menus
\* (HomeScreen.tsx:417, LeaderboardScreen.tsx:229) and from a game that is ready
\* (GameScreen.tsx:447,611), not from the daily summary.
SettingsReachable ==
    Player /\ (Top.kind = "hub" \/ (IsGame(Top) /\ Top.ready))

SettingUnchanged ==
    UNCHANGED <<ui, loading, canPersist, err, gen, hyd, disk, inflight, epoch, lastImp,
                disk0, sessVars, effVars, dateVars, remVars, lbVars, clock>>

\* setSoundEnabled and its siblings (ProgressProvider.tsx:444-503,536-563).
SetPreference ==
    /\ SettingsReachable
    /\ Commit([ref EXCEPT !.pref = 1 - @])
    /\ SettingUnchanged

\* A commit that changes only fields left out of the model: markTerrainSeen,
\* markTutorialSeen, markAchievementsSeen, equipCosmetic
\* (ProgressProvider.tsx:420-442,565-582).
CommitOther ==
    /\ TurnFree
    /\ Commit(ref)
    /\ SettingUnchanged

\* setPlayerName (ProgressProvider.tsx:493-503)
SetPlayerName(n) ==
    /\ SettingsReachable
    /\ ref.name /= n                              \* :497-499 returns true
    /\ Commit([ref EXCEPT !.name = n])            \* :500
    /\ SettingUnchanged

\* setReminder (ProgressProvider.tsx:365-383)
SetReminder(on, hour) ==
    /\ SettingsReachable
    /\ ref.remOn /= on \/ ref.remHour /= hour     \* :369-374
    /\ Commit([ref EXCEPT !.remOn = on, !.remHour = hour])             \* :380
    /\ SettingUnchanged

\* buyCosmetic (ProgressProvider.tsx:402-418), called by the shop only
\* (ShopScreen.tsx:236).
BuyCosmetic ==
    /\ Player /\ Top.kind = "hub"
    /\ Balance(ref) >= CosmeticPrice              \* :409
    /\ Commit([ref EXCEPT !.shop = @ + 1])        \* :413-415
    /\ SettingUnchanged

\* GHOST: the ticket day of an imported save as a map of days.
EarnOf(doc) == [d \in Days |-> DayTickets(doc, d)]

\* The player confirmed "Replace" (SaveTransfer.tsx:78-91): replaceProgress
\* (ProgressProvider.tsx:516-523).  Mounted sessions are not touched.
Import(d) ==
    /\ SettingsReachable
    /\ EnterCommit([d EXCEPT !.pid = IF d.pid /= 0 THEN d.pid ELSE ref.pid,  \* :520
                             !.ep = epoch + 1, !.chg = {}, !.earn = EarnOf(d)])
    /\ epoch' = epoch + 1
    /\ lastImp' = epoch + 1
       \* GHOST: slot order is judged from the import on; ImportIsolation judges
       \* what sessions opened before it still write.
    /\ stack' = [i \in DOMAIN stack |->
                   [stack[i] EXCEPT !.own = FALSE, !.stale = FALSE, !.over = FALSE]]
    /\ spent' = [s \in Slots |-> [board |-> 0, t |-> 0]]
    /\ UNCHANGED <<ui, loading, canPersist, err, gen, hyd, disk, inflight, disk0,
                   usedFree, viol, effVars, dateVars, remVars, lbVars, clock>>

-----------------------------------------------------------------------------
(* Navigation: React Navigation 7 stack.  navigate() pushes unless the target *)
(* is the current screen (StackRouter), so older screens stay mounted.        *)

NavUnchanged ==
    UNCHANGED <<provVars, queueVars, chgVars, spent, viol, effVars, dateVars, remVars,
                lbVars, clock>>

\* A navigation change is a render: pending effects run before it.
Navigates == Player /\ effq = <<>>

OnHub == Top.kind = "hub"
Push(e) == stack' = Append(stack, e)
ReplaceTop(e) == stack' = [stack EXCEPT ![Len(stack)] = e]

\* HomeScreen.tsx:250-265 (the date comes from a midnight timer, :39-79, so it
\* is the current one) or DailyArchiveScreen.tsx:193-202 (the date read at the
\* last render).
OpenDaily(d) ==
    /\ Navigates /\ OnHub /\ "daily" \in Modes
    /\ \/ d = now /\ ~ui.loading                  \* HomeScreen.tsx:246
       \/ d = Top.seen                            \* DailyArchiveScreen.tsx:195
    /\ IF DailySolved(ui.doc, d)
       THEN Push(Summary(d, now))                 \* HomeScreen.tsx:251-258
       ELSE Push(Game("daily", d, now))           \* :260-264
    /\ UNCHANGED usedFree
    /\ NavUnchanged

\* DailyArchiveScreen.tsx:204
OpenArchive(d) ==
    /\ Navigates /\ OnHub /\ "archive" \in Modes
    /\ d \in 1..(Top.seen - 1)
    /\ Push(Game("archive", d, now))
    /\ UNCHANGED usedFree
    /\ NavUnchanged

\* HomeScreen.tsx:126-127,284-295
OpenWeekly ==
    /\ Navigates /\ OnHub /\ "weekly" \in Modes
    /\ ~ui.loading
    /\ Push(Game("weekly", WeekOf(now), now))
    /\ UNCHANGED usedFree
    /\ NavUnchanged

\* HomeScreen.tsx:148,357-363
OpenHell ==
    /\ Navigates /\ OnHub /\ "hell" \in Modes
    /\ ~ui.loading
    /\ Push(Game("hell", ui.doc.hell + 1, now))
    /\ UNCHANGED usedFree
    /\ NavUnchanged

\* FreePlayScreen.tsx:192-194
ResumeFree ==
    /\ Navigates /\ OnHub /\ "free" \in Modes
    /\ ~ui.loading
    /\ ui.doc.draft["free"].board /= 0
    /\ Push(Game("free", ui.doc.draft["free"].board, now))
    /\ UNCHANGED usedFree
    /\ NavUnchanged

\* newFreePuzzleId() draws a random seed; ids never repeat in the model.
NewFreeId == CHOOSE n \in 1..(Cardinality(usedFree) + 1) : n \notin usedFree

\* FreePlayScreen.tsx:248-250
OpenFree ==
    /\ Navigates /\ OnHub /\ "free" \in Modes
    /\ ~ui.loading
    /\ Push(Game("free", NewFreeId, now))
    /\ usedFree' = usedFree \cup {NewFreeId}
    /\ NavUnchanged

\* CampaignScreen.tsx:347 (zone locks are left out)
OpenCampaign(l) ==
    /\ Navigates /\ OnHub /\ "campaign" \in Modes
    /\ ~ui.loading
    /\ l \in Levels
    /\ Push(Game("campaign", l, now))
    /\ UNCHANGED usedFree
    /\ NavUnchanged

\* goBack(): GameScreen.tsx:473, DailyArchiveScreen.tsx:213, system back.
Back ==
    /\ Navigates
    /\ Len(stack) > 1
    /\ stack' = SubSeq(stack, 1, Len(stack) - 1)
    /\ UNCHANGED usedFree
    /\ NavUnchanged

\* The archive screen is opened from another menu: its first render reads the
\* date (DailyArchiveScreen.tsx:182).  Menus on top of each other are one entry.
ReopenMenu ==
    /\ Navigates /\ OnHub
    /\ ReplaceTop([Top EXCEPT !.seen = now])
    /\ UNCHANGED usedFree
    /\ NavUnchanged

\* A menu is pushed above a game or summary that stays mounted:
\* GameScreen.tsx:417-436 (result dialog), :604-607 with TutorialScreen.tsx:178
\* (help), DailySummaryScreen.tsx:466,558.
OpenMenu ==
    /\ Navigates
    /\ Top.kind \in {"game", "summary"}
    /\ Push(Hub(now))
    /\ UNCHANGED usedFree
    /\ NavUnchanged

\* GameScreen.tsx:211-235: the train arrived on a solved daily board.
ShowSummary ==
    /\ Navigates
    /\ IsGame(Top) /\ Top.ready /\ Top.mode = "daily"
    /\ Top.grid = GridMax                         \* :212
    /\ Top.latched                                \* :223 completionDurationMs set
    /\ ReplaceTop(Summary(Top.board, now))        \* :229
    /\ UNCHANGED usedFree
    /\ NavUnchanged

\* DailySummaryScreen.tsx:550
ReplayDaily ==
    /\ Navigates
    /\ Top.kind = "summary"
    /\ ReplaceTop(Game("daily", Top.board, now))
    /\ UNCHANGED usedFree
    /\ NavUnchanged

\* Result dialog, primary button: GameScreen.tsx:377-414.
NextBoard ==
    /\ Navigates
    /\ IsGame(Top) /\ Top.ready /\ Top.grid = GridMax /\ Top.latched
    /\ \/ /\ Top.mode = "campaign" /\ Top.board + 1 \in Levels          \* :378-385
          /\ ReplaceTop(Game("campaign", Top.board + 1, now))
          /\ UNCHANGED usedFree
       \/ /\ Top.mode = "free"                                          \* :396-402
          /\ ReplaceTop(Game("free", NewFreeId, now))
          /\ usedFree' = usedFree \cup {NewFreeId}
       \/ /\ Top.mode = "hell"                                          \* :403-413
          /\ ReplaceTop(Game("hell", Top.board + 1, now))
          /\ UNCHANGED usedFree
    /\ NavUnchanged

-----------------------------------------------------------------------------
(* useGame sessions *)

\* useGame.ts:156-159
Elapsed(s) == Max(0, clock - s.start)

SessionUnchanged ==
    UNCHANGED <<ui, loading, canPersist, err, gen, hyd, disk, inflight, epoch, lastImp,
                disk0, usedFree, effVars, dateVars, remVars, lbVars, clock>>

\* Initialization effect: useGame.ts:104-154.  It reads the RENDERED document;
\* prepareDailySession (ProgressProvider.tsx:213-225) then looks at progressRef.
\* It runs in the flush of the provider's render (a game mounted while the save
\* was loading, or together with other updates), or in the flush of the screen's own
\* first render, which includes all pending provider updates (BatchedRender).
InitSession(i) ==
    /\ IF effq = <<>>
       THEN (BatchedRender => ~ContextChanged) /\ UNCHANGED effVars
       ELSE RunEffect("init")
    /\ i \in DOMAIN stack
    /\ IsGame(stack[i]) /\ ~stack[i].ready        \* useGame.ts:105
    /\ ~ui.loading
    /\ LET s     == stack[i]
           sl    == SlotOf(s.mode, s.board)
           d     == ui.doc.draft[sl]              \* :113-138 get*Draft
           has   == d.board = s.board
           wall  == s.mode \in WallModes
           start == IF ~has THEN clock
                    ELSE IF wall THEN d.clk       \* :137
                    ELSE clock - d.clk            \* :116,122,126,130
           cur   == ref.draft[sl]
           drops == s.mode = "daily" /\ cur /= NoDraft /\ cur.board /= s.board
           s2    == [s EXCEPT !.ready = TRUE,                          \* :148
                        !.grid = IF has THEN d.grid ELSE 0,            \* :139-141
                        !.start = start,                               \* :142
                        !.hint = has /\ d.hint,                        \* :117,145
                        !.latched = FALSE,                             \* :149
                        !.ep = ui.doc.ep, !.hep = ui.doc.ep, !.rec = 0,
                        !.own = FALSE, !.over = FALSE,
                        !.stale = (ui.doc.draft[sl] /= ref.draft[sl])]
       IN  /\ stack' = [j \in DOMAIN stack |->
                          IF j = i THEN s2
                          ELSE IF drops /\ InSlot(stack[j], sl)
                          THEN [stack[j] EXCEPT !.own = FALSE] ELSE stack[j]]
              \* :151-153, ProgressProvider.tsx:216-222
           /\ IF drops THEN Commit([ref EXCEPT !.draft[sl] = NoDraft]) ELSE NoCommit
           /\ viol' = viol \cup If(drops /\ cur.board > s.board, "openDropsNewer")
              \* GHOST: an attempt goes on when its board is opened again.
           /\ spent' = IF spent[sl].board = s.board THEN spent
                       ELSE [spent EXCEPT ![sl] =
                               [board |-> s.board, t |-> Max(0, clock - start)]]
    /\ UNCHANGED <<ui, loading, canPersist, err, gen, hyd, disk, inflight, epoch, lastImp,
                   disk0, usedFree, dateVars, remVars, lbVars, clock>>

DraftOf(s) ==
    [board |-> s.board, grid |-> s.grid,
     clk |-> IF s.mode \in WallModes THEN s.start ELSE Elapsed(s),
     hint |-> s.mode = "campaign" /\ s.hint]

\* saveDraft (useGame.ts:161-181) and the six save*Draft functions
\* (ProgressProvider.tsx:179-192,227-237,260-269,287-296,318-324,345-351): the
\* slot is written without looking at what it holds.
SaveDraft(i, s2) ==
    LET sl  == SlotOf(s2.mode, s2.board)
        cur == ref.draft[sl]
    IN  /\ Commit([ref EXCEPT !.draft[sl] = DraftOf(s2)])
        /\ stack' = [j \in DOMAIN stack |->
                       IF j = i THEN [s2 EXCEPT !.own = TRUE, !.stale = FALSE]
                       ELSE IF InSlot(stack[j], sl)
                       THEN [stack[j] EXCEPT !.own = FALSE, !.stale = TRUE]
                       ELSE stack[j]]
        /\ viol' = viol
             \cup If(s2.stale /\ cur /= NoDraft, "olderMove")
             \cup If(s2.over /\ s2.rec = 0 /\ cur.board /= s2.board, "revived")
             \cup If(s2.ep < ref.ep \/ (s2.mode = "campaign" /\ s2.hint /\ s2.hep < ref.ep),
                     "mixDraft")

\* The document after each complete* function.  dur = elapsedNow().
CompleteCampaign(doc, b, dur, hint) ==            \* ProgressProvider.tsx:194-211
    [doc EXCEPT !.draft[CampSlot(b)] = NoDraft,                       \* :197-198
                !.stars[b] = Max(@, StarsFor(dur, hint))]              \* :201-206
CompleteDaily(doc, b, dur) ==                     \* :239-258
    [doc EXCEPT !.draft["daily"] = NoDraft,                            \* :244
                !.best["daily"][b] = IF @ = -1 THEN dur ELSE Min(@, dur)]
CompleteArchive(doc, b, dur) ==                   \* :271-285
    [doc EXCEPT !.draft["archive"] = IF @.board = b THEN NoDraft ELSE @,    \* :274-277
                !.best["archive"][b] = IF @ = -1 THEN dur ELSE Min(@, dur)]
CompleteWeekly(doc, b, dur) ==                    \* :298-316
    [doc EXCEPT !.draft["weekly"] = IF @.board = b THEN NoDraft ELSE @,     \* :301-304
                !.best["weekly"][b] = IF @ = -1 THEN dur ELSE Min(@, dur)]  \* :311
CompleteFree(doc, b) ==                           \* :326-343
    LET d == [doc EXCEPT !.draft["free"] = IF @.board = b THEN NoDraft ELSE @]
    IN  IF doc.freeLast = b THEN d                                     \* :331-333
        ELSE [d EXCEPT !.freeN = @ + 1, !.freeLast = b,                \* :335-340
                       !.freeIds = @ \cup {b}]
CompleteHell(doc, b) ==                           \* :353-363
    [doc EXCEPT !.draft["hell"] = IF @.board = b THEN NoDraft ELSE @,  \* :356
                !.hell = IF b = @ + 1 THEN b ELSE @]                   \* :358-359

Completed(doc, s, dur) ==
    CASE s.mode = "campaign" -> CompleteCampaign(doc, s.board, dur, s.hint)
      [] s.mode = "daily"    -> CompleteDaily(doc, s.board, dur)
      [] s.mode = "archive"  -> CompleteArchive(doc, s.board, dur)
      [] s.mode = "weekly"   -> CompleteWeekly(doc, s.board, dur)
      [] s.mode = "free"     -> CompleteFree(doc, s.board)
      [] s.mode = "hell"     -> CompleteHell(doc, s.board)

\* recordCompletion past the latch (useGame.ts:187-208).
RecordCompletion(i, s2) ==
    LET sl    == SlotOf(s2.mode, s2.board)
        dur   == Elapsed(s2)                      \* :191
        next  == Completed(ref, s2, dur)
        cur   == ref.draft[sl]
        \* GHOST: what the player really spent on this attempt.
        true_ == IF spent[sl].board = s2.board THEN spent[sl].t ELSE dur
    IN  /\ Commit(next)
        /\ stack' = [j \in DOMAIN stack |->
                       IF j = i THEN [s2 EXCEPT !.latched = TRUE,      \* :187
                                                !.rec = @ + 1, !.own = FALSE]
                       ELSE IF InSlot(stack[j], sl)
                       THEN [stack[j] EXCEPT
                               !.own = @ /\ next.draft[sl] /= NoDraft,
                               !.over = @ \/ stack[j].board = s2.board]
                       ELSE stack[j]]
        /\ spent' = [spent EXCEPT ![sl] = [board |-> 0, t |-> 0]]
        /\ viol' = viol
             \cup If(s2.mode = "daily" /\ s2.stale /\ cur /= NoDraft
                       /\ cur.board /= s2.board, "completeDropsOther")
             \cup If(s2.mode = "daily" /\ s2.opened /= s2.board
                       /\ ref.best["daily"][s2.board] = -1, "streakWrongDay")
             \cup If(s2.ep < ref.ep, "mixDone")
             \cup If(s2.mode \in RecordedModes /\ dur > true_, "timeLong")
             \cup If(s2.mode \in RecordedModes /\ dur < true_, "timeShort")

\* dispatch after the reducer changed the grid (useGame.ts:274-285).
ApplyGrid(i, s2) ==
    IF s2.grid = GridMax                          \* :281
    THEN IF s2.latched                            \* :184-186 returns early
         THEN /\ stack' = [stack EXCEPT ![i] = s2]
              /\ NoCommit
              /\ UNCHANGED <<spent, viol>>
         ELSE RecordCompletion(i, s2)             \* :282
    ELSE /\ SaveDraft(i, s2)                      \* :284
         /\ UNCHANGED spent

\* Only the screen on top receives gestures.
Playing == Player /\ IsGame(Top) /\ Top.ready     \* useGame.ts:222-224

\* paintCell, drawPath, setCell, fillLine: reducer.ts:352-374.  One stroke can
\* change any number of cells.
\* The board takes no input while the train runs over a solved grid
\* (GameScreen.tsx:536,554; PuzzleBoard.tsx:737,785; TrainRun.tsx:230-237;
\* Board3D.tsx:655-656), and a hint does nothing on it (hints.ts:960-968).  When the
\* train has arrived, a daily leaves for its summary at once (GameScreen.tsx:221-234);
\* the other modes show a dialog that can be closed, and the board is live again.
BoardTakesInput == ~(Top.mode = "daily" /\ Top.grid = GridMax)
Move(g) ==
    /\ Playing /\ BoardTakesInput
    /\ g \in 0..GridMax /\ g /= Top.grid          \* useGame.ts:241-243
    /\ ApplyGrid(Len(stack), [Top EXCEPT !.grid = g, !.past = Append(@, Top.grid),
                                         !.fut = <<>>])
    /\ SessionUnchanged

\* reducer.ts:375-386
Undo ==
    /\ Playing
    /\ Top.past /= <<>>
    /\ ApplyGrid(Len(stack), [Top EXCEPT !.grid = Top.past[Len(Top.past)],
                                         !.past = SubSeq(@, 1, Len(@) - 1),
                                         !.fut = <<Top.grid>> \o @])
    /\ SessionUnchanged

\* reducer.ts:387-398
Redo ==
    /\ Playing
    /\ Top.fut /= <<>>
    /\ ApplyGrid(Len(stack), [Top EXCEPT !.grid = Head(Top.fut),
                                         !.past = Append(@, Top.grid),
                                         !.fut = Tail(@)])
    /\ SessionUnchanged

\* Reset (GameScreen.tsx:307-320) and Replay (:629): reducer.ts:399-406 and
\* useGame.ts:263-272.  hintUsedRef is kept (:299).
Restart ==
    /\ Playing
    /\ LET sl == SlotOf(Top.mode, Top.board)
           s2 == [Top EXCEPT !.grid = 0, !.past = <<>>, !.fut = <<>>,
                             !.latched = FALSE,                        \* :264
                             !.start = clock,                          \* :266-267
                             !.ep = ref.ep, !.rec = 0, !.over = FALSE] \* GHOST
       IN  /\ SaveDraft(Len(stack), s2)                                \* :284
           /\ spent' = [spent EXCEPT ![sl] = [board |-> Top.board, t |-> 0]]
    /\ SessionUnchanged

\* markHintUsed (useGame.ts:300-312).  The cell set by the hint is a Move.
MarkHintUsed ==
    /\ Playing
    /\ Top.mode = "campaign" /\ ~Top.hint /\ ~Top.latched              \* :302-305
    /\ SaveDraft(Len(stack), [Top EXCEPT !.hint = TRUE, !.hep = ref.ep])    \* :309-311
    /\ UNCHANGED spent
    /\ SessionUnchanged

\* Second effect (useGame.ts:322-331): a grid that is solved without a gesture,
\* for example one loaded solved.
SolvedEffect(i) ==
    /\ TurnFree /\ effq = <<>>
    /\ i \in DOMAIN stack
    /\ IsGame(stack[i]) /\ stack[i].ready
    /\ stack[i].grid = GridMax /\ ~stack[i].latched
    /\ RecordCompletion(i, stack[i])
    /\ SessionUnchanged

-----------------------------------------------------------------------------
(* Local date, app state and wall clock *)

DateUnchanged ==
    UNCHANGED <<provVars, queueVars, chgVars, sessVars, effVars, lbVars, clock>>

StillAhead(bag, d) == KeepIf(bag, {x \in DOMAIN bag : x[1] >= d})

\* The local date moves on.  With the app in the foreground only HomeScreen
\* notices (HomeScreen.tsx:48-59); OpenDaily uses `now` for that reason.
\* The date does not change between a render and its effects (effq = <<>>).
Midnight ==
    /\ TurnFree /\ effq = <<>>
    /\ now < MaxDay
    /\ now' = now + 1
    /\ late' = FALSE
    /\ scheduled' = StillAhead(scheduled, now + 1)   \* yesterday's reminder rang
    /\ expect' = StillAhead(expect, now + 1)
    /\ UNCHANGED <<app, remToday, remDeps, runs>>
    /\ DateUnchanged

\* Clock or time zone change back over midnight.
DateStepBack ==
    /\ TurnFree /\ effq = <<>>
    /\ now > 1
    /\ now' = now - 1
    /\ late' = TRUE
    /\ UNCHANGED <<app, remVars>>
    /\ DateUnchanged

\* The reminder hour of today goes by and today's reminder rings.
ReminderHourPasses ==
    /\ TurnFree /\ effq = <<>>
    /\ ~late
    /\ late' = TRUE
    /\ scheduled' = KeepIf(scheduled, {x \in DOMAIN scheduled : x[1] > now})
    /\ expect' = KeepIf(expect, {x \in DOMAIN expect : x[1] > now})
    /\ UNCHANGED <<now, app, remToday, remDeps, runs>>
    /\ DateUnchanged

GoAway ==
    /\ TurnFree
    /\ app = "active"
    /\ app' = "away"
    /\ UNCHANGED <<now, late, remVars>>
    /\ DateUnchanged

\* AppState "active": DailyReminderSync.tsx:25-32 (and HomeScreen.tsx:60-65).
Resume ==
    /\ TurnFree
    /\ app = "away"
    /\ app' = "active"
    /\ remToday' = now                            \* DailyReminderSync.tsx:28
    /\ UNCHANGED <<now, late, remDeps, runs, scheduled, expect>>
    /\ DateUnchanged

\* One unit of wall time.  GHOST spent: daily and archive boards run from their
\* start whatever the player does (the draft keeps startedAtMs); the others
\* should count only time on the board (comment at useGame.ts:119).
Tick ==
    /\ TurnFree
    /\ clock' = clock + 1
    /\ spent' = [sl \in Slots |->
         IF /\ spent[sl].board /= 0
            /\ \/ sl \in WallModes
               \/ /\ app = "active"
                  /\ InSlot(Top, sl) /\ Top.ready
                  /\ Top.board = spent[sl].board /\ Top.grid < GridMax
         THEN [spent[sl] EXCEPT !.t = @ + 1] ELSE spent[sl]]
    /\ UNCHANGED <<provVars, queueVars, chgVars, stack, usedFree, viol, effVars,
                   dateVars, remVars, lbVars>>

-----------------------------------------------------------------------------
(* Reminder sync runs: syncDailyReminders, reminders.ts:75-113 *)

RemoveAt(q, i) == SubSeq(q, 1, i - 1) \o SubSeq(q, i + 1, Len(q))

RunUnchanged ==
    UNCHANGED <<provVars, queueVars, chgVars, sessVars, effVars, dateVars, remToday,
                remDeps, expect, lbVars, clock>>

\* :81 cancelAllScheduledNotificationsAsync settles.  Calls to the native module
\* are carried out in the order they were made, so an older sync cancels first.
CancelDone(i) ==
    /\ TurnFree
    /\ i \in DOMAIN runs /\ runs[i].st = "cancel"
    /\ \A j \in 1..(i - 1) : runs[j].st /= "cancel"
    /\ scheduled' = EmptyBag
    /\ runs' = IF runs[i].plan.on /\ NotifGranted                      \* :82-84
               THEN [runs EXCEPT ![i].st = "gap"]
               ELSE RemoveAt(runs, i)
    /\ RunUnchanged

\* :85-109 permission and channel answered, all reminders scheduled.  The dates
\* come from the start of the call (:75,91).
ScheduleDone(i) ==
    /\ TurnFree
    /\ i \in DOMAIN runs /\ runs[i].st = "gap"
    /\ scheduled' = AddAll(scheduled,
          {x \in ReminderDates(runs[i].day, runs[i].plan.hour, runs[i].plan.done,
                               runs[i].late) : x[1] > now \/ (x[1] = now /\ ~late)})
    /\ runs' = RemoveAt(runs, i)
    /\ RunUnchanged

-----------------------------------------------------------------------------
(* Leaderboard submissions: LeaderboardSync.tsx:46-60, api.ts:54-139 *)

LbUnchanged ==
    UNCHANGED <<provVars, queueVars, chgVars, sessVars, effVars, dateVars, remVars,
                lbKey, clock>>

\* LeaderboardSync.tsx:50-57.  Timers do not run in the background.
TimerFires ==
    /\ TurnFree /\ app = "active"
    /\ timer.on
    /\ lastSent' = timer.key                      \* :51
    /\ timer' = NoTimer
    /\ reqs' = Append(reqs, [key |-> timer.key, st |-> "patch", srv |-> "todo",
                             cli |-> "wait", cur |-> TRUE])            \* api.ts:127
    /\ lbClean' = (lbClean /\ reqs = <<>>)
    /\ UNCHANGED server
    /\ LbUnchanged

\* The submission promise rejects: LeaderboardSync.tsx:52-57.
Rejected(r) == IF r.cur /\ lastSent = r.key THEN NoKey ELSE lastSent

\* The server carries out request i.  PocketBase answers 404 to a PATCH of a
\* missing record and 400 to a POST with an existing id.
ServerHandles(i) ==
    /\ i \in DOMAIN reqs /\ reqs[i].srv = "todo"
    /\ LET r     == reqs[i]
           known == r.key.pid \in DOMAIN server
           okay  == IF r.st = "patch" THEN known ELSE ~known
           ans   == IF okay THEN "ok" ELSE IF r.st = "patch" THEN "404" ELSE "400"
       IN  /\ server' = IF okay THEN (r.key.pid :> r.key) @@ server ELSE server
           /\ reqs' = IF r.cli = "gone" THEN RemoveAt(reqs, i)
                      ELSE [reqs EXCEPT ![i].srv = ans]
    /\ UNCHANGED <<timer, lastSent, lbClean>>
    /\ LbUnchanged

\* The client reads the answer.
ClientSees(i) ==
    /\ TurnFree
    /\ i \in DOMAIN reqs /\ reqs[i].cli = "wait"
    /\ LET r == reqs[i] IN
       \/ /\ r.srv = "ok"                         \* api.ts:127 or :133 resolves
          /\ reqs' = RemoveAt(reqs, i)
          /\ UNCHANGED lastSent
       \/ /\ r.srv = "404"                        \* api.ts:128-137 create instead
          /\ reqs' = [reqs EXCEPT ![i].st = "post", ![i].srv = "todo"]
          /\ UNCHANGED lastSent
       \/ /\ r.srv = "400"                        \* the POST is refused: no fallback
          /\ reqs' = RemoveAt(reqs, i)
          /\ lastSent' = Rejected(r)
    /\ UNCHANGED <<timer, server, lbClean>>
    /\ LbUnchanged

\* FAULT: 10 s abort (api.ts:47,60).  A request the server already received may
\* still be carried out later.
ClientTimeout(i) ==
    /\ TurnFree
    /\ i \in DOMAIN reqs /\ reqs[i].cli = "wait"
    /\ reqs' = IF reqs[i].srv = "todo" THEN [reqs EXCEPT ![i].cli = "gone"]
               ELSE RemoveAt(reqs, i)
    /\ lastSent' = Rejected(reqs[i])
    /\ lbClean' = FALSE
    /\ UNCHANGED <<timer, server>>
    /\ LbUnchanged

\* FAULT: offline, connection lost, or a 5xx answer: nothing is applied.
NetworkFails(i) ==
    /\ TurnFree
    /\ i \in DOMAIN reqs /\ reqs[i].cli = "wait" /\ reqs[i].srv = "todo"
    /\ reqs' = RemoveAt(reqs, i)
    /\ lastSent' = Rejected(reqs[i])
    /\ lbClean' = FALSE
    /\ UNCHANGED <<timer, server>>
    /\ LbUnchanged

-----------------------------------------------------------------------------
(* Init and Next *)

\* First launch on day d.
InitAt(d) ==
    /\ disk \in InitialDisks
    /\ disk0 = disk.kind
    /\ now = d /\ late = FALSE /\ app = "active" /\ clock = 0
    /\ ref = EmptyDoc
    /\ ui = [doc |-> EmptyDoc, loading |-> TRUE, err |-> "none", day |-> d, rday |-> d]
    /\ loading = TRUE /\ canPersist = FALSE /\ err = "none" /\ dirty = FALSE
    /\ gen = 1
    /\ hyd = MountHydrations
    /\ waiting = NoEntry /\ inflight = NoEntry
    /\ nchg = 0 /\ epoch = 0 /\ lastImp = 0
    /\ res = [c \in 1..MaxChange |->
                [st |-> "new", ep |-> 0, live |-> FALSE, mnt |-> FALSE]]
    /\ stack = <<Hub(d)>>
    /\ usedFree = {disk.doc.freeLast} \ {0}
    /\ spent = [s \in Slots |-> [board |-> 0, t |-> 0]]
    /\ viol = {}
    /\ effq = <<>> /\ flushing = FALSE
    /\ remToday = d /\ remDeps = NoPlan
    /\ runs = <<>> /\ scheduled = EmptyBag /\ expect = EmptyBag
    /\ lbKey = NoKey /\ timer = NoTimer /\ lastSent = NoKey
    /\ reqs = <<>> /\ lbClean = TRUE
       \* A player with a name has a record, or has never been sent yet.
    /\ LET k == SubmissionKey(disk.doc, FALSE, d)
       IN  server \in {EmptyBag} \cup (IF k = NoKey THEN {} ELSE {k.pid :> k})

Init == InitAt(1)

Next ==
    \/ StartWrite \/ FinishWrite \/ FailWrite \/ HangWrite
    \/ \E k \in DOMAIN hyd : HydrateRead(k) \/ HydrateReadFail(k) \/ HydrateApply(k)
    \/ Render \/ EffReminder \/ EffPlayerId \/ EffTicketDay \/ EffSubmit
    \/ \E a \in BOOLEAN : Crash(a)
    \/ Remount
    \/ SetPreference \/ CommitOther \/ BuyCosmetic
    \/ \E n \in Names : SetPlayerName(n)
    \/ \E on \in BOOLEAN, h \in Hours : SetReminder(on, h)
    \/ \E d \in ImportDocs : Import(d)
    \/ \E d \in Days : OpenDaily(d) \/ OpenArchive(d)
    \/ OpenWeekly \/ OpenHell \/ OpenFree \/ ResumeFree
    \/ \E l \in Levels : OpenCampaign(l)
    \/ Back \/ ReopenMenu \/ OpenMenu \/ ShowSummary \/ ReplayDaily \/ NextBoard
    \/ \E i \in DOMAIN stack : InitSession(i) \/ SolvedEffect(i)
    \/ \E g \in 0..GridMax : Move(g)
    \/ Undo \/ Redo \/ Restart \/ MarkHintUsed
    \/ Midnight \/ DateStepBack \/ ReminderHourPasses \/ GoAway \/ Resume \/ Tick
    \/ \E i \in DOMAIN runs : CancelDone(i) \/ ScheduleDone(i)
    \/ TimerFires
    \/ \E i \in DOMAIN reqs : \/ ServerHandles(i) \/ ClientSees(i)
                              \/ ClientTimeout(i) \/ NetworkFails(i)

Spec == Init /\ [][Next]_vars

-----------------------------------------------------------------------------
(* Properties.  Names follow the modeling brief, section 5. *)

\* Rendered, and no effect or session initialization pending.
ReactIdle ==
    /\ ~RenderPending /\ effq = <<>>
    /\ \A i \in DOMAIN stack : IsGame(stack[i]) => stack[i].ready

\* "Idle" of the brief: no write, hydration or effect under way.
Idle ==
    /\ ~loading /\ hyd = <<>>
    /\ ~waiting.on /\ ~inflight.on
    /\ ReactIdle

\* --- Baseline (expected to hold in the shipped configuration) ---

\* Priority Question 1.
StoredNewestOrTold ==
    (Idle /\ canPersist) => (disk.doc = ref \/ err /= "none")

NotWorse(a, b) ==
    /\ \A l \in Levels : b.stars[l] >= a.stars[l]
    /\ \A m \in TimedModes, d \in Days :
          a.best[m][d] /= -1 => (b.best[m][d] /= -1 /\ b.best[m][d] <= a.best[m][d])
    /\ b.hell >= a.hell /\ b.freeN >= a.freeN /\ b.shop >= a.shop

\* Priority Question 1: a write contains every change that is already stored,
\* unless it carries a later import.
DiskNeverOlder ==
    [][ \/ disk'.doc.ep > disk.doc.ep
        \/ /\ disk'.doc.ep = disk.doc.ep
           /\ disk.doc.chg \subseteq disk'.doc.chg
           /\ NotWorse(disk.doc, disk'.doc) ]_disk

\* A change whose caller got `true` stays stored until an import replaces it.
AcknowledgedIsKept ==
    \A c \in DOMAIN res :
        (res[c].st = "ok" /\ res[c].ep >= disk.doc.ep) => c \in disk.doc.chg

\* Priority Question 2: the save found at first launch is never replaced by a
\* document that does not come from it, except by a confirmed import.
FailedLoadNeverOverwrites ==
    disk.doc.ep = 0 =>
        /\ disk0 = "bad" => disk.kind = "bad"
        /\ disk0 \in {"ok", "partial"} => 0 \in disk.doc.chg

\* ... and a provider whose load failed never enters the queue.
NoWriteWithoutPermission ==
    ~canPersist => (~waiting.cur /\ ~inflight.cur)

\* Priority Question 3.
SuccessIsMonotone ==
    [][ (gen' = gen /\ ~loading /\ ref'.ep = ref.ep) => NotWorse(ref, ref') ]_<<ref, gen, loading>>

SolveRecordedOnce ==
    \A i \in DOMAIN stack :
        (IsGame(stack[i]) /\ stack[i].ready) =>
            /\ stack[i].rec <= 1
            /\ stack[i].latched <=> (stack[i].rec = 1)
               \* A grid solved by a gesture is recorded in that same step; one
               \* that was loaded solved (past = <<>>) waits for SolvedEffect.
            /\ (stack[i].grid = GridMax /\ stack[i].past /= <<>>) => stack[i].rec = 1

\* Priority Question 4: a recorded daily is stored under its own date.
DailyKeepsOpeningDate ==
    \A i \in DOMAIN stack :
        (/\ IsGame(stack[i]) /\ stack[i].mode = "daily" /\ stack[i].rec > 0
         /\ stack[i].ep = ref.ep)
            => DailySolved(ref, stack[i].board)

\* Without an overlap or a failure in this process, a quiet leaderboard sync
\* leaves the current submission on the server; a restart is such a process.
SubmitIdle == ReactIdle /\ ~loading /\ ~timer.on /\ reqs = <<>>
OnServer(k) == k.pid \in DOMAIN server /\ server[k.pid] = k
SerialSubmissionsAreCurrent ==
    (SubmitIdle /\ lbClean /\ lbKey /= NoKey) => OnServer(lbKey)

\* --- Scenario 1 ---
NoDraftForSolvedBoard ==
    \A i \in DOMAIN stack :
        (IsGame(stack[i]) /\ stack[i].grid = GridMax /\ stack[i].rec > 0) => ~stack[i].own

FreeBoardCountedOnce == ref.freeN = Cardinality(ref.freeIds)

\* --- Scenario 2 ---
SlotKeepsNewestGame ==
    viol \cap {"olderMove", "openDropsNewer", "completeDropsOther"} = {}
\* Its three parts, so that a run can look past the shallowest one.
NoOlderMoveReplacesDraft    == "olderMove" \notin viol
NoOpeningDropsNewerDraft    == "openDropsNewer" \notin viol
NoCompletionDropsOtherDraft == "completeDropsOther" \notin viol
CompletedDraftStaysRemoved  == "revived" \notin viol

\* --- Scenario 3 ---
ImportIsolation == viol \cap {"mixDraft", "mixDone", "mixEffect"} = {}
NoOldGridInImportedSave == "mixDraft" \notin viol
NoOldSolveInImportedSave == "mixDone" \notin viol
NoOldEffectInImportedSave == "mixEffect" \notin viol

\* --- Scenario 4 ---
ConfirmedImportCanBeStored ==
    (Idle /\ lastImp > 0) => disk.doc.ep >= lastImp

\* The provider tells the player when it has no permission to save.
LoadWarned == err \in {"unavailable", "unreadable"}

HydrationKeepsCommits ==
    (~loading /\ ~LoadWarned) =>
        \A c \in DOMAIN res :
            (/\ res[c].live /\ res[c].st \in {"pending", "ok", "silent"}
             /\ res[c].ep >= ref.ep) => c \in ref.chg

\* Liveness: every commit is stored, or the player is told that THIS change was
\* not saved.  "warned" (only the launch message is on screen) and "silent" do
\* not count.
SaveSettlesOrTold ==
    \A c \in 1..MaxChange : (nchg >= c) ~> (res[c].st \in {"ok", "told", "dead"})

\* --- Scenario 5 ---
StreakOnlyFromTheDay == "streakWrongDay" \notin viol

DayTicketsExact ==
    (ReactIdle /\ ~loading) => DayTickets(ref, now) = ref.earn[now]

RemindersQuiet ==
    /\ RemindersSupported /\ ReactIdle /\ ~loading /\ app = "active"
    /\ runs = <<>> /\ ref.remOn /\ NotifGranted
NoReminderForSolvedDay ==
    (RemindersQuiet /\ DailySolved(ref, now)) => \A x \in DOMAIN scheduled : x[1] /= now
NoReminderMissing ==
    (RemindersQuiet /\ ~DailySolved(ref, now) /\ ~late)
        => <<now, ref.remHour>> \in DOMAIN scheduled
ReminderDayAgrees == NoReminderForSolvedDay /\ NoReminderMissing

\* --- Scenario 6 ---
BelievedCurrentIsCurrent ==
    (SubmitIdle /\ lastSent /= NoKey /\ lastSent = lbKey) => OnServer(lbKey)

NoNameNoRecord ==
    (SubmitIdle /\ ref.pid /= 0 /\ ref.name = "" /\ ref.pid \in DOMAIN server)
        => server[ref.pid].name = ""

RecordConverges == <>[](lbKey /= NoKey => OnServer(lbKey))

\* --- Scenario 7 ---
ScheduledMatchesPlan ==
    (RemindersSupported /\ ReactIdle /\ ~loading /\ runs = <<>>) => scheduled = expect

\* --- Scenario 8 ---
RecordedTimeIsPlayTime == viol \cap {"timeLong", "timeShort"} = {}
NoTimeTooLong == "timeLong" \notin viol
NoTimeTooShort == "timeShort" \notin viol

-----------------------------------------------------------------------------
(* Structural invariants *)

IsDraft(d) ==
    /\ DOMAIN d = {"board", "grid", "clk", "hint"}
    /\ d.board \in Nat /\ d.grid \in 0..GridMax /\ d.clk \in Nat /\ d.hint \in BOOLEAN

IsDoc(d) ==
    /\ DOMAIN d = DOMAIN EmptyDoc
    /\ DOMAIN d.draft = Slots /\ \A s \in Slots : IsDraft(d.draft[s])
    /\ DOMAIN d.best = TimedModes
    /\ \A m \in TimedModes, x \in Days : d.best[m][x] >= -1
    /\ \A l \in Levels : d.stars[l] \in 0..3
    /\ d.hell \in Nat /\ d.freeN \in Nat /\ d.shop \in Nat /\ d.pref \in {0, 1}
    /\ d.tday.date \in 0..MaxDay /\ d.pid \in Nat
    /\ d.chg \subseteq 0..MaxChange /\ d.ep \in 0..epoch

TypeOK ==
    /\ IsDoc(ref) /\ IsDoc(ui.doc) /\ IsDoc(disk.doc)
    /\ disk.kind \in {"absent", "ok", "partial", "bad"}
    /\ IsDoc(waiting.doc) /\ IsDoc(inflight.doc)
    /\ loading \in BOOLEAN /\ canPersist \in BOOLEAN /\ dirty \in BOOLEAN
    /\ err \in {"none", "unavailable", "unreadable", "partial", "notSaved"}
    /\ now \in Days /\ late \in BOOLEAN /\ app \in {"active", "away"}
    /\ viol \subseteq ViolKinds
    /\ \A i \in DOMAIN stack :
          /\ stack[i].kind \in {"hub", "game", "summary"}
          /\ stack[i].grid \in 0..GridMax
          /\ IsGame(stack[i]) => stack[i].mode \in Modes
    /\ \A i \in DOMAIN effq : effq[i] \in {"reminder", "playerId", "ticketDay", "submit", "init"}
    /\ \A i \in DOMAIN runs : runs[i].st \in {"cancel", "gap"}
    /\ \A i \in DOMAIN reqs : /\ reqs[i].st \in {"patch", "post"}
                              /\ reqs[i].srv \in {"todo", "ok", "404", "400"}
                              /\ reqs[i].cli \in {"wait", "gone"}

BottomIsHub == stack /= <<>> /\ stack[1].kind = "hub"
FlushHasEffects == flushing => effq /= <<>>
\* The game never saves a finished grid as a draft (useGame.ts:281-285,300-311).  A
\* draft that is already solved can only come with a loaded or imported save, which
\* nothing rejects (progressStorage.ts:211-225); it stays as it is until a session
\* records it (SolvedEffect, useGame.ts:322-331).
NoSolvedDraftSaved ==
    [][ (gen' = gen /\ hyd' = hyd /\ ref'.ep = ref.ep) =>
          \A s \in Slots :
             ref'.draft[s].grid = GridMax => ref'.draft[s] = ref.draft[s] ]_<<ref, gen, hyd>>
\* At most one session is the last writer of a slot, and the slot holds its board.
OwnerIsUnique ==
    \A i, j \in DOMAIN stack :
        stack[i].own =>
            /\ ref.draft[SlotOf(stack[i].mode, stack[i].board)].board = stack[i].board
            /\ (j /= i /\ stack[j].own) =>
                 SlotOf(stack[j].mode, stack[j].board) /= SlotOf(stack[i].mode, stack[i].board)
GoneIsPending == \A i \in DOMAIN reqs : reqs[i].cli = "gone" => reqs[i].srv = "todo"
PersistOnlyWhenLoaded == canPersist => ~loading

=============================================================================
