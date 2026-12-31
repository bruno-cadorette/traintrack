-------------------------------- MODULE base --------------------------------
(***************************************************************************)
(* TrainTrack: local progress document, sessions and synchronizers.        *)
(* Source: bruno-cadorette/traintrack @ ed7b97c (paths below are relative  *)
(* to the repository root).  Category A.                                   *)
(*                                                                         *)
(* One JSON progress document is changed in memory (progressRef), rendered *)
(* by React (ui), and saved through a coalescing write queue (waiting,     *)
(* inflight, disk).  Every change is a function that can be applied again  *)
(* to another document (`unsaved`, Rebase).  Game sessions, the            *)
(* leaderboard sync, the reminder sync, the save import and the local date *)
(* all act on that document.                                               *)
(*                                                                         *)
(* GRANULARITY.  JavaScript is single-threaded.  Code between two `await`  *)
(* points, timers, effects or event handlers is one action.  Passive       *)
(* effects of one React render run back to back: they are separate actions *)
(* here (one per effect), but `flushing` stops anything else from running  *)
(* between them.  A session that is covered, uncovered or closed by an     *)
(* event reacts in the flush of that same event (LeaveSession,             *)
(* ReturnSession, LeaveClosed): no player or time event comes before it.   *)
(*                                                                         *)
(* GHOST STATE (no counterpart in the code) is marked GHOST.  Contract     *)
(* breaches that are visible only in the step where they happen are        *)
(* recorded in the ghost set `viol`, by kind (see ViolKinds).              *)
(*                                                                         *)
(* UPDATE-MAP comments point to the focus operator of Update.tla.          *)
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
    Hours,                 \* reminder hours (progressStorage.ts:43)
    DaysAhead,             \* REMINDER_DAYS_AHEAD (reminders.ts:9)
    MaxChange,             \* GHOST: number of commits tracked one by one (0 = none)
    RemindersSupported,    \* remindersSupported() (reminders.ts:11-13)
    NotifGranted,          \* notification permission granted by the system
    LeaderboardConfigured, \* isLeaderboardConfigured() (api.ts:75-77)
    StrictMode,            \* kept for the prior configurations; must be FALSE (see brief)
    BatchedRender,         \* a mounting screen renders all pending provider updates
    InitialDisks,          \* possible stored documents at first launch: set of [kind, doc]
    ImportDocs             \* documents a pasted save code may contain

VARIABLES
    \* --- ProgressProvider (ProgressProvider.tsx:209-355) ---
    ref,          \* progressRef.current
    ui,           \* last render: [doc, loading, err, day, can, imp]
    loading,      \* React state isLoading
    canPersist,   \* canPersistRef.current
    err,          \* storageError: none|unavailable|unreadable|partial|notSaved
    dirty,        \* the document or isLoading was set since the last render
    gen,          \* provider instance number (mountedRef belongs to one instance)
    hyd,          \* the read under way (readingRef), at most one
    retryable,    \* retryableRef.current: a failed read that is tried again
    rtimer,       \* the retry timer is set; a read that succeeds does not clear it
    unsaved,      \* unsavedRef.current, as long as a read can still come (see Tracked)
    lateW,        \* update() calls that go on with write() after `await read()`
    imp,          \* React state importCount
    impq,         \* a confirmed import that waits for its backup
    old,          \* the document and permission an unmounted provider still holds
    \* --- write queue, module level (progressStorage.ts:711-785) ---
    disk,         \* [kind, doc] under PROGRESS_STORAGE_KEY
    waiting,      \* waitingWrite
    inflight,     \* the setItem call under way
    bak,          \* kind of what is under PROGRESS_BACKUP_KEY
    \* --- commit bookkeeping (GHOST) ---
    nchg, res, epoch, lastImp, disk0,
    \* --- navigation stack and useGame sessions ---
    stack,
    closing,      \* games taken off the stack that still save when they unmount
    usedFree,
    spent, viol,  \* GHOST
    \* --- React passive effects ---
    effq, flushing,
    \* --- local date and app state ---
    now, late, app,
    refr,         \* useToday() asked for a render (midnight timer or resume)
    \* --- DailyReminderSync / reminders.ts ---
    remDeps,
    remForce,     \* `resumes` or the UTC offset changed since the last sync effect
    runs, scheduled,
    expect,       \* GHOST: result of the latest plan
    \* --- LeaderboardSync / api.ts / server ---
    lbKey,        \* the message the send effect last ran with
    job,          \* that effect's own state: timer, waiting for its turn, sending
    settled,      \* settledKeyRef.current
    snds,         \* deliveries under way (one per mounted LeaderboardSync)
    orph,         \* writes the client gave up on that may still reach the server
    server,
    lbClean,      \* GHOST: no failure in this process
    \* --- clock for play time (performance.now and Date.now, one unit) ---
    clock

provVars  == <<ref, ui, loading, canPersist, err, dirty, gen, hyd, retryable, rtimer,
               unsaved, lateW, imp, impq, old>>
queueVars == <<disk, waiting, inflight, bak>>
chgVars   == <<nchg, res, epoch, lastImp, disk0>>
sessVars  == <<stack, closing, usedFree, spent, viol>>
effVars   == <<effq, flushing>>
dateVars  == <<now, late, app, refr>>
remVars   == <<remDeps, remForce, runs, scheduled, expect>>
lbVars    == <<lbKey, job, settled, snds, orph, server, lbClean>>
vars == <<provVars, queueVars, chgVars, sessVars, effVars, dateVars, remVars,
          lbVars, clock>>

-----------------------------------------------------------------------------
(* Helpers *)

Max(a, b) == IF a >= b THEN a ELSE b
Min(a, b) == IF a <= b THEN a ELSE b

Days == 1..MaxDay

\* Modes with a best time per date or week (dailyBestTimes, archiveBestTimes,
\* weeklyBestTimes; progressStorage.ts:57,64,81).
TimedModes == Modes \cap {"daily", "archive", "weekly"}

\* `runsWhileAway` (useGame.ts:112): the time runs from the first opening, also
\* while the player is away.  The other modes count the time on the board.
WallModes == {"daily", "archive"}

\* Modes whose duration is stored (time or stars): useGame.ts:314-324.
RecordedModes == {"campaign", "daily", "archive", "weekly"}

CampSlot(l) == CASE l = 1 -> "camp1" [] l = 2 -> "camp2"
                 [] l = 3 -> "camp3" [] l = 4 -> "camp4"

\* One draft slot per mode, but one per level for the campaign
\* (progressStorage.ts:54-93).
SlotOf(m, b) == IF m = "campaign" THEN CampSlot(b) ELSE m
Slots == (Modes \ {"campaign"})
         \cup (IF "campaign" \in Modes THEN {CampSlot(l) : l \in Levels} ELSE {})

WeekOf(d) == ((d - 1) \div DaysPerWeek) + 1

\* A draft: board (date, week, level or free id; 0 = no draft), grid, clk
\* (startedAtMs in WallModes, elapsedMs elsewhere), el (elapsedMs), the campaign
\* hint flag, and u (`untouched`: opened, nothing drawn).
NoDraft == [board |-> 0, grid |-> 0, clk |-> 0, el |-> 0, hint |-> FALSE, u |-> FALSE]
\* isUnderWay (progressStorage.ts:37-39)
UnderWay(d) == d.board /= 0 /\ ~d.u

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
      freeSet  |-> {},                   \* freeSolvedIds; its limit of 50 is left out
      shop     |-> 0,
      pref     |-> 0,
      name     |-> "",
      remOn    |-> FALSE,
      remHour  |-> 18,                   \* progressStorage.ts:135
      tday     |-> NoTicketDay,
      hist     |-> [d \in Days |-> 0],   \* ticketHistory; absent reads as 0
      pid      |-> 0,
      rmv      |-> FALSE,                \* leaderboardRemoval
      chg      |-> {},
      ep       |-> 0,
      earn     |-> [d \in Days |-> 0],
      freeIds  |-> {} ]

\* Defaults used by base.cfg: a device without a save, and no import.
BaseInitialDisks == {[kind |-> "absent", doc |-> EmptyDoc]}
BaseImportDocs == {}

DailySolved(doc, d) ==
    "daily" \in Modes /\ d \in Days /\ doc.best["daily"][d] >= 0

\* wallet.ts:36-55.  Of the achievement rewards only "new-look" (first
\* purchase) is kept, because it makes a purchase earn.  A day already paid as
\* a daily puzzle pays nothing in the archive (archive.ts:40-46, CR-D-38).
Earned(doc) ==
    LET best(m)  == IF m \in TimedModes
                    THEN Cardinality({d \in Days : /\ doc.best[m][d] >= 0
                                                   /\ m = "archive" => ~DailySolved(doc, d)})
                    ELSE 0
        stars(k) == Cardinality({l \in Levels : doc.stars[l] >= k})
    IN  10 * (stars(1) + stars(2) + stars(3))
        + 25 * best("daily")
        + 10 * best("archive")
        + 100 * best("weekly")
        + 5 * doc.freeN
        + 50 * doc.hell
        + (IF doc.shop > 0 THEN 20 ELSE 0)

\* wallet.ts:82-92
Balance(doc) == Max(0, Earned(doc) - doc.shop * CosmeticPrice)

\* stats.ts:26-32
DayTickets(doc, day) ==
    IF doc.tday.date = day THEN Max(0, Earned(doc) - doc.tday.start) ELSE 0

\* dailyProgress.ts:97-102
Streak(doc, today) ==
    LET last == IF DailySolved(doc, today) THEN today ELSE today - 1
    IN  Cardinality({d \in 1..last : \A e \in d..last : DailySolved(doc, e)})

\* stars.ts:19-36
StarsFor(dur, hint) ==
    1 + (IF hint THEN 0 ELSE 1) + (IF dur <= TargetTime THEN 1 ELSE 0)

FreeSolved(doc, b) == b = doc.freeLast \/ b \in doc.freeSet     \* freePlay.ts:169-174

\* isAlreadyWon (useGame.ts:77-101)
AlreadyWon(doc, m, b) ==
    CASE m = "campaign" -> doc.stars[b] > 0
      [] m = "daily"    -> DailySolved(doc, b)
      [] m = "archive"  -> doc.best["archive"][b] >= 0 \/ DailySolved(doc, b)
      [] m = "weekly"   -> doc.best["weekly"][b] >= 0
      [] m = "free"     -> FreeSolved(doc, b)
      [] m = "hell"     -> b <= doc.hell

\* --- navigation stack entries ---
NoLast == [on |-> FALSE, grid |-> 0, el |-> 0]
Entry(k, m, b, d) ==
    [ kind |-> k, mode |-> m, board |-> b,
      key |-> -1,                  \* importCount in initializedSessionRef; -1 = none
      grid |-> 0, past |-> <<>>, fut |-> <<>>,   \* reducer state
      zu |-> TRUE,                 \* grid 0 is the board with nothing drawn on it
      latched |-> FALSE,           \* completionRequestedRef.current
      won |-> FALSE,               \* wonRef.current
      hint |-> FALSE,              \* hintUsedRef.current
      start |-> 0,                 \* startedAtRef.current (WallModes)
      played |-> 0,                \* playedMsRef.current
      since |-> 0,                 \* runningSinceRef.current, -1 = null
      act |-> TRUE,                \* activeRef.current
      ret |-> FALSE,               \* returnCount /= checkedReturnRef.current
      last |-> NoLast,             \* lastDraftRef.current
      drawn |-> FALSE,             \* loaded again, while state.grid of this render is
                                   \* still the solved board of the session before
      seen |-> d,                  \* menus: `today` of the last render
      \* GHOST
      opened |-> d,                \* local date when the screen was opened
      ep |-> 0,                    \* import the grid and clock belong to
      hep |-> 0,                   \* import the hint flag belongs to
      rec |-> 0,                   \* completions recorded for this attempt
      own |-> FALSE,               \* the draft now in the slot is this session's
      stale |-> FALSE,             \* another session moved in the slot since
      over |-> FALSE,              \* another session completed this board since
      blind |-> FALSE ]            \* opened after a failed read, and still open when the
                                   \* save was read: it does not know what the slot holds

\* `hub` stands for any chain of menus on top of the last game screen (Home,
\* Campaign, FreePlay, DailyArchive, Tutorial): they keep no session.
Hub(d)        == Entry("hub", "", 0, d)
Summary(b, d) == Entry("summary", "daily", b, d)
Game(m, b, d) == [Entry("game", m, b, d) EXCEPT !.since = clock]

Top == stack[Len(stack)]
IsGame(e) == e.kind = "game"
InSlot(e, sl) == IsGame(e) /\ SlotOf(e.mode, e.board) = sl

\* initializedSessionRef.current === sessionKey of the last render
\* (useGame.ts:114,473): an import changes the key (UPDATE-MAP Update!ImportFocus).
Ready(e) == IsGame(e) /\ e.key = ui.imp

\* isUntouchedGrid (reducer.ts:49-52)
Untouched(s) == s.grid = 0 /\ s.zu

\* elapsedNow (useGame.ts:149-156): time on the board, or since the start for
\* the games that run while the player is away.
\* UPDATE-MAP  code: src/game/useGame.ts:149-163  update: Update!ClockFocus
Elapsed(s) ==
    LET played == s.played + (IF s.since = -1 THEN 0 ELSE clock - s.since)
    IN  IF s.mode \in WallModes THEN Max(played, clock - s.start) ELSE played

\* --- write queue entries ---
NoEntry == [on |-> FALSE, doc |-> EmptyDoc, who |-> {}, cur |-> FALSE, hung |-> FALSE,
            slow |-> FALSE,                 \* all its 10 s timers have fired
            cov |-> 0]                      \* changes of `unsaved` it stores, from the first

\* --- leaderboard ---
\* What LeaderboardSync wants the server to know: a score, or a removal (rm).
NoKey == [pid |-> 0, name |-> "", day |-> 0, total |-> 0, dayT |-> 0, rm |-> FALSE]

\* LeaderboardSync.tsx:44,58-69.  UPDATE-MAP  update: Update!SubmitFocus
SubmissionKey(doc, isLoading, can, day) ==
    IF isLoading \/ ~can \/ doc.pid = 0 \/ ~LeaderboardConfigured THEN NoKey
    ELSE IF doc.name /= ""
    THEN [pid |-> doc.pid, name |-> doc.name, day |-> day,
          total |-> Earned(doc), dayT |-> DayTickets(doc, day), rm |-> FALSE]
    ELSE IF doc.rmv THEN [NoKey EXCEPT !.pid = doc.pid, !.rm = TRUE]
    ELSE NoKey

NoJob == [st |-> "none", key |-> NoKey]
RemovedName == "-"                          \* api.ts:261
NoRecord == [name |-> "", day |-> 0, total |-> 0, dayT |-> 0, rev |-> 0]
\* The server keeps the higher totals of two copies of a save (CR-D-9).
OnServer(k) ==
    IF k.rm THEN k.pid \in DOMAIN server => server[k.pid].name = RemovedName
    ELSE /\ k.pid \in DOMAIN server
         /\ server[k.pid].name = k.name /\ server[k.pid].day = k.day
         /\ server[k.pid].total >= k.total /\ server[k.pid].dayT >= k.dayT

\* --- reminders ---
\* DailyReminderSync.tsx:17-55: the values the sync effect depends on, besides
\* `resumes` and the UTC offset (remForce).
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
      "staleWin",           \* the same, by the flush that loads the game again (S3)
      "recoverLooked",      \* a board only looked at replaced the stored game of the
                            \* same slot once the save could be read: when the changes
                            \* were replayed, or by a game still open since then (S9)
      "recoverPlayed",      \* the same with a board that was played (S9)
      "lateDay",            \* tickets of an earlier day credited to the day the save
                            \* could be read again (S5)
      "streakWrongDay",     \* daily credited to a day it was not opened on (S5)
      "timeLong",           \* recorded time longer than the time played (S8)
      "timeShort",          \* recorded time shorter than the time played (S8)
      \* Marks of a known cause, not breaches by themselves: they let a run look for
      \* other causes of the same breach (Update.tla, PastKnown*).
      "staleSkip",          \* the last settled message was not sent again although
                            \* another one is under way, or on the server (S6)
      "createRefused",      \* a creation was refused for good (S6)
      "createLate" }        \* a creation nobody waited for was carried out (S6)

If(c, k) == IF c THEN {k} ELSE {}

-----------------------------------------------------------------------------
(* JavaScript turns *)

\* A game that was loaded again in place: the completion effect of the same flush
\* comes next, and it still sees the solved board drawn before (see StaleSolvedEffect).
SolvedEffectDue == \E i \in DOMAIN stack : stack[i].drawn
\* Nothing runs in the middle of an effect flush.
TurnFree == ~flushing /\ ~SolvedEffectDue

\* useScreenActivity.ts:12-36: a game is active while it is on top and the app
\* is in the foreground.
WantsActive(i) == i = Len(stack) /\ app = "active"
\* A session still has to react to the last navigation or app-state event.
ActivityPending ==
    \/ closing /= <<>>
    \/ SolvedEffectDue
    \/ \E i \in DOMAIN stack : IsGame(stack[i]) /\ stack[i].act /= WantsActive(i)

\* The player can act: the app is in the foreground.
Player == TurnFree /\ app = "active" /\ ~ActivityPending

-----------------------------------------------------------------------------
(* Changes: functions of the document (ProgressProvider.tsx:144-203,358-684) *)
(* UPDATE-MAP  code: src/state/ProgressProvider.tsx:149-164  update: Update!ProviderFocus *)

\* keepsDraft (ProgressProvider.tsx:179-181)
\* UPDATE-MAP  update: Update!SlotFocus
KeepsDraft(cur, next) == UnderWay(cur) /\ cur.board /= next.board /\ next.u

\* The guard of saveDailyDraft (:387-392) and keepsDraft in saveArchiveDraft
\* (:416), saveWeeklyDraft (:446) and saveHellDraft (:504).
DraftRefused(doc, s, d) ==
    \/ s = "daily" /\ doc.draft[s].board > d.board /\ doc.draft[s].board <= now
    \/ s \in {"archive", "weekly", "hell"} /\ KeepsDraft(doc.draft[s], d)

\* The document after each complete* function.
CompleteCampaign(doc, b, dur, hint) ==            \* ProgressProvider.tsx:367-383
    [doc EXCEPT !.draft[CampSlot(b)] = NoDraft,
                !.stars[b] = Max(@, StarsFor(dur, hint))]
CompleteTimed(doc, m, b, dur) ==                  \* :398-410, :423-434, :453-467
    [doc EXCEPT !.draft[m] = IF @.board = b THEN NoDraft ELSE @,
                !.best[m][b] = IF @ = -1 THEN dur ELSE Min(@, dur)]
CompleteFree(doc, b) ==                           \* :475-493
    LET d == [doc EXCEPT !.draft["free"] = IF @.board = b THEN NoDraft ELSE @]
    IN  IF FreeSolved(doc, b) THEN d
        ELSE [d EXCEPT !.freeN = @ + 1, !.freeLast = b, !.freeSet = @ \cup {b},
                       !.freeIds = @ \cup {b}]
CompleteHell(doc, b) ==                           \* :511-522
    [doc EXCEPT !.draft["hell"] = IF @.board = b THEN NoDraft ELSE @,
                !.hell = IF b = @ + 1 THEN b ELSE @]

CanBuy(doc) == Balance(doc) >= CosmeticPrice      \* :200-207

\* GHOST: tickets of each day as the document itself knows them.
EarnOf(doc) == [d \in Days |-> IF doc.tday.date = d THEN DayTickets(doc, d) ELSE doc.hist[d]]

\* replaceProgress (:653-667)
Imported(doc, d, e) ==
    LET pid    == IF d.pid /= 0 THEN d.pid ELSE doc.pid
        leaves == pid /= 0 /\ pid = doc.pid /\ (doc.name /= "" \/ doc.rmv)
    IN  [d EXCEPT !.pid = pid,
                  !.rmv = d.name = "" /\ (d.rmv \/ leaves),
                  !.ep = e, !.chg = {}, !.earn = EarnOf(d)]            \* GHOST

\* What the change itself does.
Do(doc, c) ==
    CASE c.k = "draft" -> IF DraftRefused(doc, c.s, c.d) THEN doc
                          ELSE [doc EXCEPT !.draft[c.s] = c.d]
      [] c.k = "done"  ->
           (CASE c.m = "campaign" -> CompleteCampaign(doc, c.b, c.dur, c.hint)
              [] c.m \in {"daily", "archive", "weekly"} -> CompleteTimed(doc, c.m, c.b, c.dur)
              [] c.m = "free"     -> CompleteFree(doc, c.b)
              [] c.m = "hell"     -> CompleteHell(doc, c.b))
      [] c.k = "pref"    -> [doc EXCEPT !.pref = c.v]
      [] c.k = "name"    -> IF doc.name = c.v THEN doc                 \* :604-615
                            ELSE [doc EXCEPT !.name = c.v,
                                             !.rmv = c.v = "" /\ doc.pid /= 0]
      [] c.k = "rem"     -> [doc EXCEPT !.remOn = c.on, !.remHour = c.hour]
         \* c.v is the item, numbered in the order of the purchases
      [] c.k = "buy"     -> IF CanBuy(doc) /\ doc.shop < c.v THEN [doc EXCEPT !.shop = @ + 1]
                            ELSE doc
      [] c.k = "pid"     -> IF doc.pid /= 0 THEN doc ELSE [doc EXCEPT !.pid = c.v]
      [] c.k = "removed" -> [doc EXCEPT !.rmv = FALSE]                 \* :629-635
      [] c.k = "import"  -> Imported(doc, c.d, c.e)
      [] c.k \in {"begin", "other"} -> doc

\* The change returns the very object it was given.
SameObject(doc, c) ==
    CASE c.k = "draft"   -> DraftRefused(doc, c.s, c.d)
      [] c.k = "done"    -> /\ c.m = "free" /\ FreeSolved(doc, c.b)
                            /\ doc.draft["free"].board /= c.b
      [] c.k = "pref"    -> doc.pref = c.v
      [] c.k = "name"    -> doc.name = c.v
      [] c.k = "rem"     -> doc.remOn = c.on /\ doc.remHour = c.hour
      [] c.k = "buy"     -> ~CanBuy(doc) \/ doc.shop >= c.v
      [] c.k = "pid"     -> doc.pid /= 0
      [] c.k = "removed" -> ~doc.rmv
      [] c.k = "begin"   -> TRUE
      [] c.k \in {"import", "other"} -> FALSE

\* startTicketDay (wallet.ts:57-80): the day it replaces is remembered.
\* UPDATE-MAP  code: src/game/wallet.ts:65-80  update: Update!DayFocus
StartDay(doc) ==
    IF doc.tday.date = now THEN doc
    ELSE LET e == Earned(doc)
         IN  [doc EXCEPT
                !.tday = [date |-> now, start |-> Max(0, e - doc.hist[now])],
                !.hist = [d \in Days |->
                            IF d = now THEN 0
                            ELSE IF d = doc.tday.date THEN Max(0, e - doc.tday.start)
                            ELSE doc.hist[d]]]

\* applyChange (ProgressProvider.tsx:159-164).  GHOST earn: tickets earned by
\* this change count for the local date it was made on, `day`; the code itself reads
\* the date when it applies the change.
ApplyMadeOn(doc, c, day) ==
    LET a == StartDay(doc)
        b == Do(a, c)
        g == IF c.k = "import" THEN b
             ELSE [b EXCEPT !.earn[day] = @ + Earned(b) - Earned(a)]
    IN  StartDay(g)
Apply(doc, c) == ApplyMadeOn(doc, c, now)

NoEffect(doc, c) == doc.tday.date = now /\ SameObject(doc, c)

\* rebase (ProgressProvider.tsx:233-237): this session's changes, oldest first,
\* on a document that was not made here.
RECURSIVE Rebase(_, _)
Rebase(doc, cs) ==
    IF cs = <<>> THEN doc
    ELSE LET d == ApplyMadeOn(doc, Head(cs).c, Head(cs).d)
             n == Head(cs).n
         IN  Rebase([d EXCEPT !.chg = IF n > 0 THEN @ \cup {n} ELSE @], Tail(cs))

-----------------------------------------------------------------------------
(* update(): ProgressProvider.tsx:331-356, write(): 239-259,                 *)
(* saveProgress(): progressStorage.ts:763-785                                *)

CommitVars == <<ref, dirty, waiting, nchg, res, unsaved, hyd, lateW>>

NoCommit == UNCHANGED CommitVars

\* progressStorage.ts:769-773 a waiting write takes the newer document and its
\* callers share the result; :775-783 otherwise a new entry waits for the queue.
\* A new caller brings a new 10 s timer (ProgressProvider.tsx:246).
Enqueue(doc, who, cur, cov) ==
    [on |-> TRUE, doc |-> doc, who |-> waiting.who \cup who, cur |-> cur \/ waiting.cur,
     hung |-> FALSE, slow |-> FALSE, cov |-> cov]

\* loadProgress (progressStorage.ts:646-653): a save that is still queued is the
\* newest one; otherwise the storage is asked.
Newest == IF waiting.on THEN waiting.doc ELSE inflight.doc
NewRead == [st |-> "reading", queued |-> waiting.on \/ inflight.on, doc |-> Newest,
            can |-> FALSE, err |-> "none"]

\* On a phone `unsaved` is used only when a read ends, so it is tracked only while a
\* read is under way, due, or can be asked for (the web's second tab is not modeled).
Tracked == hyd /= <<>> \/ retryable \/ rtimer

\* Everything update() does before its first await.  `can`: canPersistRef.
\* While the save cannot be written, the change is kept and a read is started or
\* joined (:346-352).
\* UPDATE-MAP  code: src/state/ProgressProvider.tsx:331-356  update: Update!ProviderFocus
CommitAs(c, can) ==
    IF NoEffect(ref, c) THEN NoCommit                                  \* :340-343
    ELSE LET n    == IF nchg < MaxChange THEN nchg + 1 ELSE 0          \* GHOST
             d    == [Apply(ref, c) EXCEPT !.chg = IF n > 0 THEN @ \cup {n} ELSE @]
             kept == ~can /\ (hyd /= <<>> \/ retryable)
             before == IF c.k = "import" THEN <<>> ELSE unsaved        \* :650
             after == IF Tracked /\ (c.k = "import" => canPersist)
                      THEN Append(before, [c |-> c, n |-> n, d |-> now]) ELSE before   \* n, d: GHOST
             res0 == IF c.k = "import"                                 \* GHOST
                     THEN [x \in DOMAIN res |->
                             [res[x] EXCEPT !.st = IF @ = "kept" THEN "warned" ELSE @]]
                     ELSE res
             r(st) == IF n = 0 THEN res0
                      ELSE [res0 EXCEPT ![n] =
                             [st |-> st, ep |-> d.ep, live |-> TRUE, mnt |-> TRUE]]
         IN  /\ ref' = d
             /\ dirty' = TRUE
             /\ nchg' = IF n > 0 THEN n ELSE nchg
             /\ waiting' = IF can THEN Enqueue(d, {n} \ {0}, TRUE, Len(after)) ELSE waiting
             /\ unsaved' = after
             /\ hyd' = IF kept /\ hyd = <<>> THEN <<NewRead>> ELSE hyd
             /\ lateW' = IF kept THEN lateW + 1 ELSE lateW
             /\ res' = r(IF can THEN "pending"
                         ELSE IF kept THEN "kept"
                         ELSE IF err = "none" THEN "silent" ELSE "warned")

Commit(c) == CommitAs(c, canPersist)

\* What no commit changes.
CommitRest == <<ui, loading, canPersist, err, gen, retryable, rtimer, imp, impq, old,
                disk, inflight, bak, epoch, lastImp, disk0>>

-----------------------------------------------------------------------------
(* Write queue: progressStorage.ts:711-785 *)

\* writeAfter() after the previous write settled: :732-745.
StartWrite ==
    /\ TurnFree
    /\ waiting.on
    /\ ~inflight.on                               \* :733 await previousWrite
    /\ inflight' = waiting                        \* :745 setItem(text)
    /\ waiting' = NoEntry                         \* :737-739 waitingWrite = null
    /\ UNCHANGED <<provVars, disk, bak, chgVars, sessVars, effVars, dateVars,
                   remVars, lbVars, clock>>

\* The storage works its calls off one at a time, in order (async-storage 2.2.0:
\* SerialExecutor.java:14-39, RNCAsyncStorage.mm:218; the web answers at once), and
\* what follows an answer runs before the next one.  A read is only asked for while
\* no write is queued, so no write settles before that read has been dealt with.
ReadFirst == hyd = <<>>

\* setItem resolves; its callers continue in write():248-252.
FinishWrite ==
    /\ TurnFree /\ ReadFirst
    /\ inflight.on /\ ~inflight.hung
    /\ disk' = [kind |-> "ok", doc |-> inflight.doc]
    /\ inflight' = NoEntry
    /\ res' = [c \in DOMAIN res |->
                 IF c \in inflight.who THEN [res[c] EXCEPT !.st = "ok"] ELSE res[c]]
       \* only a mounted provider clears the message (:241-245,251).
    /\ err' = IF inflight.cur THEN "none" ELSE err
       \* :249-250 the changes this write holds are saved.
    /\ LET k == IF inflight.cur THEN Min(inflight.cov, Len(unsaved)) ELSE 0
       IN  /\ unsaved' = IF Tracked THEN SubSeq(unsaved, k + 1, Len(unsaved)) ELSE <<>>
           /\ waiting' = [waiting EXCEPT !.cov = IF Tracked THEN Max(0, @ - k) ELSE 0]
    /\ UNCHANGED <<ref, ui, loading, canPersist, dirty, gen, hyd, retryable, rtimer, lateW,
                   imp, impq, old, bak, nchg, epoch, lastImp, disk0, sessVars,
                   effVars, dateVars, remVars, lbVars, clock>>

\* FAULT: setItem rejects; all merged callers get false (:253-255) and
\* keepQueueAlive (progressStorage.ts:755-761) lets the next entry start.
FailWrite ==
    /\ TurnFree /\ ReadFirst
    /\ inflight.on /\ ~inflight.hung
    /\ inflight' = NoEntry
    /\ res' = [c \in DOMAIN res |->
                 IF c \in inflight.who
                 THEN [res[c] EXCEPT !.st = IF res[c].mnt THEN "told" ELSE "silent"]
                 ELSE res[c]]
    /\ err' = IF inflight.cur THEN "notSaved" ELSE err
    /\ lastImp' = IF inflight.doc.ep >= lastImp THEN 0 ELSE lastImp  \* GHOST: told
    /\ UNCHANGED <<ref, ui, loading, canPersist, dirty, gen, hyd, retryable, rtimer, unsaved, lateW,
                   imp, impq, old, disk, waiting, bak, nchg, epoch, disk0, sessVars, effVars,
                   dateVars, remVars, lbVars, clock>>

\* FAULT: the setItem promise never settles.
HangWrite ==
    /\ TurnFree
    /\ inflight.on /\ ~inflight.hung
    /\ inflight' = [inflight EXCEPT !.hung = TRUE]
    /\ UNCHANGED <<provVars, disk, waiting, bak, chgVars, sessVars, effVars, dateVars,
                   remVars, lbVars, clock>>

\* The 10 s timers of the callers of a write (ProgressProvider.tsx:246): the
\* change is announced as not saved until it lands.  Timers stand still in the
\* background.  UPDATE-MAP  update: Update!ProviderFocus
SlowTold(e) ==
    /\ res' = [c \in DOMAIN res |->
                 IF c \in e.who /\ res[c].st = "pending" /\ res[c].mnt
                 THEN [res[c] EXCEPT !.st = "told"] ELSE res[c]]
    /\ err' = IF e.cur THEN "notSaved" ELSE err
SlowWrite ==
    /\ TurnFree /\ app = "active"
    /\ \/ /\ inflight.on /\ ~inflight.slow
          /\ inflight' = [inflight EXCEPT !.slow = TRUE]
          /\ SlowTold(inflight) /\ UNCHANGED waiting
          \* a write that waits was asked for later, so its timer fires later
       \/ /\ waiting.on /\ inflight.on /\ inflight.slow /\ ~waiting.slow
          /\ waiting' = [waiting EXCEPT !.slow = TRUE]
          /\ SlowTold(waiting) /\ UNCHANGED inflight
    /\ UNCHANGED <<ref, ui, loading, canPersist, dirty, gen, hyd, retryable, rtimer, unsaved, lateW,
                   imp, impq, old, disk, bak, nchg, epoch, lastImp, disk0, sessVars, effVars,
                   dateVars, remVars, lbVars, clock>>

-----------------------------------------------------------------------------
(* Reading the save: ProgressProvider.tsx:261-314, loadProgress():           *)
(* progressStorage.ts:646-693                                                *)
(* UPDATE-MAP  update: Update!ProviderFocus                                  *)

ReadUnchanged ==
    UNCHANGED <<ref, ui, loading, canPersist, err, dirty, gen, retryable, unsaved, lateW,
                imp, impq, old, queueVars, chgVars, sessVars, effVars, dateVars, remVars,
                lbVars, clock>>

LoadResult(dk) ==
    CASE dk.kind = "absent"  ->                    \* progressStorage.ts:669-675
           [doc |-> EmptyDoc, can |-> TRUE, err |-> "none"]
      [] dk.kind = "ok"      ->                    \* :677-684
           [doc |-> dk.doc, can |-> TRUE, err |-> "none"]
      [] dk.kind = "partial" ->                    \* :677-684 with recovered = true
           [doc |-> dk.doc, can |-> TRUE, err |-> "partial"]
      [] dk.kind = "bad"     ->                    \* :487-497,682 or :685-692
           [doc |-> EmptyDoc, can |-> FALSE, err |-> "unreadable"]

\* A queued save is answered at once, the storage when it can.
HydrateRead(k) ==
    /\ TurnFree
    /\ k \in 1..Len(hyd)
    /\ hyd[k].st = "reading"
    /\ LET r == IF hyd[k].queued THEN [doc |-> hyd[k].doc, can |-> TRUE, err |-> "none"]
                ELSE LoadResult(disk)
       IN  hyd' = [hyd EXCEPT ![k] = [st |-> "read", queued |-> FALSE, doc |-> r.doc,
                                      can |-> r.can, err |-> r.err]]
    /\ ReadUnchanged /\ UNCHANGED rtimer

\* FAULT: getItem rejects (:655-666).
HydrateReadFail(k) ==
    /\ TurnFree
    /\ k \in 1..Len(hyd)
    /\ hyd[k].st = "reading" /\ ~hyd[k].queued
    /\ hyd' = [hyd EXCEPT ![k] = [st |-> "read", queued |-> FALSE, doc |-> EmptyDoc,
                                  can |-> FALSE, err |-> "unavailable"]]
    /\ ReadUnchanged /\ UNCHANGED rtimer

\* GHOST: stored games that this session's changes replaced without having seen
\* them, by the grid they left there.
Dropped(from, to, looked) ==
    {s \in Slots : /\ UnderWay(from.draft[s]) /\ from.draft[s].grid > 0
                   /\ to.draft[s].board /= 0
                   /\ to.draft[s] /= from.draft[s]
                   /\ to.draft[s].u = looked}

\* attempt() after the await (ProgressProvider.tsx:270-292).  A loaded save takes
\* the changes made before it was there, and is then written with them.  After a
\* failed read the game goes on without saving.
HydrateApply(k) ==
    /\ TurnFree
    /\ k \in 1..Len(hyd)
    /\ hyd[k].st = "read"
    /\ LET h    == hyd[k]
           d    == Rebase(h.doc, unsaved)
           who  == {unsaved[i].n : i \in DOMAIN unsaved} \ {0}
           again == h.err = "unavailable"
           left == IF again \/ rtimer THEN unsaved ELSE <<>>
       IN  /\ ref' = IF h.can THEN d ELSE ref                          \* :280-281
           /\ canPersist' = h.can                                      \* :277-278
           /\ retryable' = again                                       \* :276
           /\ rtimer' = (rtimer \/ again)                              \* :287-291
           /\ err' = h.err                                             \* :279
           /\ dirty' = (dirty \/ h.can \/ loading)
           /\ waiting' = IF h.can /\ unsaved /= <<>>                   \* :282-284
                         THEN Enqueue(d, who, TRUE, Len(left)) ELSE waiting
           /\ unsaved' = left
              \* the callers that awaited this read: :348-352
           /\ lateW' = IF h.can THEN lateW ELSE 0
           /\ res' = [c \in DOMAIN res |->                             \* GHOST
                        IF res[c].st /= "kept" THEN res[c]
                        ELSE IF h.can /\ c \in who THEN [res[c] EXCEPT !.st = "pending"]
                        ELSE IF again THEN res[c]
                        ELSE [res[c] EXCEPT !.st = "warned"]]
           /\ viol' = viol                                             \* GHOST
                \cup If(h.can /\ Dropped(h.doc, d, TRUE) /= {}, "recoverLooked")
                \cup If(h.can /\ Dropped(h.doc, d, FALSE) /= {}, "recoverPlayed")
                \cup If(h.can /\ \E i \in DOMAIN unsaved : unsaved[i].d /= now
                              /\ d.earn[unsaved[i].d] /= h.doc.earn[unsaved[i].d], "lateDay")
    /\ loading' = FALSE                                                \* :286
    /\ hyd' = SubSeq(hyd, 1, k - 1) \o SubSeq(hyd, k + 1, Len(hyd))
       \* GHOST: the drafts now come from the disk, not from a mounted session.
    /\ stack' = [i \in DOMAIN stack |->
                   [stack[i] EXCEPT !.own = FALSE,
                                    !.blind = @ \/ (/\ hyd[k].can /\ ~canPersist /\ ~loading
                                                    /\ stack[i].key /= -1)]]
    /\ UNCHANGED <<ui, gen, imp, impq, old, disk, inflight, bak, nchg, epoch, lastImp,
                   disk0, closing, usedFree, spent, effVars, dateVars, remVars, lbVars, clock>>

\* update() goes on after `await read()` (:349-352): every waiting caller queues
\* the current document once more.
LateWrite ==
    /\ TurnFree
    /\ lateW > 0 /\ canPersist
    /\ lateW' = lateW - 1
    /\ waiting' = Enqueue(ref, {}, TRUE, Len(unsaved))
    /\ UNCHANGED <<ref, ui, loading, canPersist, err, dirty, gen, hyd, retryable, rtimer, unsaved,
                   imp, impq, old, disk, inflight, bak, chgVars, sessVars, effVars, dateVars,
                   remVars, lbVars, clock>>

\* The read is tried again after 2 s, 4 s, ... 60 s (:287-291), or when the app
\* comes back to the front (:300-304).  Changes also start one (see CommitAs); the
\* timer still fires after such a read, also when the save is loaded by then.
RetryRead ==
    /\ TurnFree /\ app = "active"
    /\ \/ /\ rtimer /\ rtimer' = FALSE
          /\ hyd' = IF hyd = <<>> THEN <<NewRead>> ELSE hyd
       \/ /\ retryable /\ hyd = <<>> /\ UNCHANGED rtimer
          /\ hyd' = <<NewRead>>
    /\ ReadUnchanged

-----------------------------------------------------------------------------
(* React render and passive effects *)

\* The context value of the provider changed (ProgressProvider.tsx:688).
ContextChanged ==
    dirty \/ err /= ui.err \/ canPersist /= ui.can \/ imp /= ui.imp
RenderPending == ContextChanged \/ refr

LbReady(isLoading, can) == ~isLoading /\ can      \* LeaderboardSync.tsx:44

\* The provider (and with it every context consumer), or the users of useToday()
\* alone, render again; each reads the date while it renders (useToday.ts:39).
\* React flushes pending passive effects before it renders (effq = <<>>).
\* Effects are queued in tree order (App.tsx:20-27): DailyReminderSync,
\* LeaderboardSync, then "init" for a game on top whose board has to be loaded
\* (AppNavigation; see InitSession).
\* UPDATE-MAP  code: src/app/useToday.ts:12-40  update: Update!DayFocus
Render ==
    /\ TurnFree
    /\ effq = <<>>
    /\ RenderPending
    /\ LET ready  == LbReady(loading, canPersist)
           \* deps [document, isReady, today] of the first effect (:46-56)
           deps   == dirty \/ now /= ui.day \/ ready /= LbReady(ui.loading, ui.can)
           rem    == ~loading /\ (RemPlan(ref, now) /= remDeps \/ remForce)
                                                       \* DailyReminderSync.tsx:34-55
           pid    == deps /\ ready /\ ref.pid = 0      \* LeaderboardSync.tsx:50-52
           tday   == deps /\ ready /\ ref.tday.date /= now             \* :53-55
           key    == SubmissionKey(ref, loading, canPersist, now) /= lbKey       \* :69-126
           init   == ~loading /\ IsGame(Top) /\ Top.key /= imp         \* useGame.ts:193
       IN  /\ ui' = [doc |-> ref, loading |-> loading, err |-> err, day |-> now,
                     can |-> canPersist, imp |-> imp]
           /\ effq' = (IF rem  THEN <<"reminder">>  ELSE <<>>)
                   \o (IF pid  THEN <<"playerId">>  ELSE <<>>)
                   \o (IF tday THEN <<"ticketDay">> ELSE <<>>)
                   \o (IF key  THEN <<"submit">>    ELSE <<>>)
                   \o (IF init THEN <<"init">>      ELSE <<>>)
           /\ stack' = [i \in DOMAIN stack |->                   \* DailyArchiveScreen.tsx:183
                          IF stack[i].kind = "hub"
                          THEN [stack[i] EXCEPT !.seen = now] ELSE stack[i]]
    /\ dirty' = FALSE
    /\ refr' = FALSE
    /\ UNCHANGED <<ref, loading, canPersist, err, gen, hyd, retryable, rtimer, unsaved, lateW, imp,
                   impq, old, queueVars, chgVars, closing, usedFree, spent, viol, flushing,
                   now, late, app, remVars, lbVars, clock>>

RunEffect(name) ==
    /\ effq /= <<>> /\ ~SolvedEffectDue
    /\ Head(effq) = name
    /\ effq' = Tail(effq)
    /\ flushing' = (Tail(effq) /= <<>>)

\* DailyReminderSync.tsx:34-55 and syncDailyReminders (reminders.ts:83-92): the
\* sync joins the queue; `now` is read when the call starts.
\* UPDATE-MAP  update: Update!ReminderFocus
EffReminder ==
    /\ RunEffect("reminder")
    /\ LET p     == RemPlan(ui.doc, ui.day)
           dates == IF p.on /\ NotifGranted
                    THEN ReminderDates(now, p.hour, p.done, late) ELSE {}
       IN  /\ remDeps' = p
           /\ remForce' = FALSE
           /\ IF RemindersSupported               \* reminders.ts:95-97
              THEN /\ runs' = Append(runs, [plan |-> p, day |-> now, late |-> late,
                                            st |-> "wait"])
                   /\ expect' = AddAll(EmptyBag, dates)                \* GHOST
              ELSE UNCHANGED <<runs, expect>>
    /\ UNCHANGED <<provVars, queueVars, chgVars, sessVars, dateVars, scheduled, lbVars,
                   clock>>

\* LeaderboardSync.tsx:50-52 and setPlayerId (ProgressProvider.tsx:623-627).
\* newPlayerId() is random; the provider instance number stands for it.
EffPlayerId ==
    /\ RunEffect("playerId")
    /\ Commit([k |-> "pid", v |-> gen])
    /\ UNCHANGED <<CommitRest, sessVars, dateVars, remVars, lbVars, clock>>

\* LeaderboardSync.tsx:53-55 and beginTicketDay (ProgressProvider.tsx:617-621):
\* a change that does nothing but start the day.
\* UPDATE-MAP  update: Update!DayFocus
EffTicketDay ==
    /\ RunEffect("ticketDay")
    /\ Commit([k |-> "begin"])
    /\ UNCHANGED <<CommitRest, sessVars, dateVars, remVars, lbVars, clock>>

\* LeaderboardSync.tsx:75-126: the message changed.  The cleanup of the previous
\* effect clears its timer and marks it as replaced (:122-125); then a new 2 s
\* timer starts, unless the last message the server took is this very one
\* (:76-78), whatever is still under way.
\* UPDATE-MAP  code: src/leaderboard/LeaderboardSync.tsx:75-126  update: Update!SubmitFocus
EffSubmit ==
    /\ RunEffect("submit")
    /\ LET key == SubmissionKey(ui.doc, ui.loading, ui.can, ui.day)
       IN  /\ lbKey' = key
           /\ job' = IF key = NoKey \/ key = settled THEN NoJob
                     ELSE [st |-> "delay", key |-> key]                \* :115
           /\ snds' = [i \in DOMAIN snds |-> [snds[i] EXCEPT !.cur = FALSE]]
           /\ viol' = viol \cup If(/\ key /= NoKey /\ key = settled             \* GHOST
                                    /\ (snds /= <<>> \/ orph /= <<>> \/ ~OnServer(key)),
                                   "staleSkip")
    /\ UNCHANGED <<provVars, queueVars, chgVars, stack, closing, usedFree, spent, dateVars,
                   remVars, settled, orph, server, lbClean, clock>>

-----------------------------------------------------------------------------
(* useGame sessions: what is saved (useGame.ts:165-191, 257-301) *)

DraftOf(s) ==
    [board |-> s.board, grid |-> s.grid,
     clk |-> IF s.mode \in WallModes THEN s.start ELSE Elapsed(s),
     el |-> Elapsed(s),
     hint |-> s.mode = "campaign" /\ s.hint,
     u |-> s.mode /= "free" /\ Untouched(s)]                 \* saveFreeDraft has no flag
DraftChange(s) == [k |-> "draft", s |-> SlotOf(s.mode, s.board), d |-> DraftOf(s)]
LastOf(s) == [on |-> TRUE, grid |-> s.grid, el |-> Elapsed(s)]

\* saveOnLeaveRef (useGame.ts:256-274): daily and archive games run anyway; a
\* board already won, and a free board nobody drew on, leave no trace.
\* UPDATE-MAP  code: src/game/useGame.ts:256-301  update: Update!ClockFocus
Leaves(s) ==
    /\ Ready(s) /\ s.mode \notin WallModes /\ ~s.latched
    /\ ~((s.mode = "free" \/ s.won) /\ Untouched(s))

\* setClock/setActive(false): the clock stands still.
Paused(s) == [s EXCEPT !.act = FALSE,
                       !.played = @ + (IF s.since = -1 THEN 0 ELSE clock - s.since),
                       !.since = -1]

\* GHOST bookkeeping of a saved draft: who owns the slot, who is behind it.
Accepted(s) == ~DraftRefused(ref, SlotOf(s.mode, s.board), DraftOf(s))
OthersAfterSave(stk, i, sl, ok) ==
    [j \in DOMAIN stk |->
        IF j /= i /\ ok /\ InSlot(stk[j], sl)
        THEN [stk[j] EXCEPT !.own = FALSE, !.stale = TRUE] ELSE stk[j]]
SaveViol(s) ==
    LET cur == ref.draft[SlotOf(s.mode, s.board)]
        ok  == Accepted(s)
    IN  If(ok /\ s.stale /\ cur /= NoDraft, "olderMove")
        \cup If(ok /\ s.over /\ s.rec = 0 /\ cur.board /= s.board, "revived")
        \cup If(ok /\ ~s.blind
                   /\ (s.ep < ref.ep \/ (s.mode = "campaign" /\ s.hint /\ s.hep < ref.ep)),
                "mixDraft")
        \cup (IF ok /\ s.blind /\ ~s.own /\ UnderWay(cur) /\ cur.grid > 0
              THEN {IF Untouched(s) THEN "recoverLooked" ELSE "recoverPlayed"} ELSE {})

\* saveDraft (useGame.ts:165-191) of the session at position i, now s2.
SaveDraft(i, s2) ==
    LET ok == Accepted(s2)
        s3 == [s2 EXCEPT !.last = LastOf(s2), !.own = ok, !.stale = @ /\ ~ok]
    IN  /\ Commit(DraftChange(s2))
        /\ stack' = [OthersAfterSave(stack, i, SlotOf(s2.mode, s2.board), ok) EXCEPT ![i] = s3]
        /\ viol' = viol \cup SaveViol(s2)

-----------------------------------------------------------------------------
(* Process kill and provider remount *)

NoOld == [on |-> FALSE, can |-> FALSE, doc |-> EmptyDoc]

\* What a new provider instance and a fresh component tree start with.  w and f
\* are the queue it finds.
FreshTree(w, f) ==
    /\ ref' = EmptyDoc                            \* ProgressProvider.tsx:210-224
    /\ ui' = [doc |-> EmptyDoc, loading |-> TRUE, err |-> "none", day |-> now,
              can |-> FALSE, imp |-> 0]
    /\ loading' = TRUE
    /\ canPersist' = FALSE
    /\ err' = "none"
    /\ dirty' = FALSE
    /\ gen' = gen + 1
    /\ hyd' = <<[st |-> "reading", queued |-> w.on \/ f.on,
                 doc |-> IF w.on THEN w.doc ELSE f.doc, can |-> FALSE, err |-> "none"]>>
    /\ retryable' = FALSE /\ rtimer' = FALSE /\ unsaved' = <<>> /\ lateW' = 0
    /\ imp' = 0 /\ impq' = <<>>
    /\ stack' = <<Hub(now)>>
    /\ closing' = <<>>
    /\ effq' = <<>>
    /\ flushing' = FALSE
    /\ refr' = FALSE
    /\ remDeps' = NoPlan
    /\ remForce' = FALSE
    /\ lbKey' = NoKey
    /\ job' = NoJob                               \* LeaderboardSync.tsx:122-125
    /\ settled' = NoKey                           \* LeaderboardSync.tsx:71

RemoveAt(q, i) == SubSeq(q, 1, i - 1) \o SubSeq(q, i + 1, Len(q))

\* A write whose sender is gone can still reach the server.
Travelling(r) == r.srv = "todo" /\ r.st \in {"patch", "post"}
Late(r) == [st |-> r.st, pid |-> r.key.pid, body |-> r.body]
RECURSIVE LateOf(_)
LateOf(q) == IF q = <<>> THEN <<>>
             ELSE (IF Travelling(Head(q)) THEN <<Late(Head(q))>> ELSE <<>>) \o LateOf(Tail(q))

\* FAULT: the process is killed and the game is launched again.  A setItem call
\* under way may or may not have been carried out; it is never cut in half.
Crash(applied) ==
    /\ TurnFree
    /\ applied => (inflight.on /\ ~inflight.hung)
    /\ disk' = IF applied THEN [kind |-> "ok", doc |-> inflight.doc] ELSE disk
    /\ FreshTree(NoEntry, NoEntry)
    /\ old' = NoOld
    /\ waiting' = NoEntry
    /\ inflight' = NoEntry
    /\ res' = [c \in DOMAIN res |->
                 [res[c] EXCEPT !.st = IF @ = "pending" THEN "dead"
                                       ELSE IF @ = "kept" THEN "warned" ELSE @,
                                !.live = FALSE, !.mnt = FALSE]]
    /\ lastImp' = 0
    /\ app' = "active"
    /\ runs' = <<>>
       \* GHOST: a killed sync leaves whatever it had reached.
    /\ expect' = IF runs /= <<>> THEN scheduled ELSE expect
    /\ snds' = <<>>
    /\ orph' = orph \o LateOf(snds)
    /\ lbClean' = TRUE
    /\ UNCHANGED <<bak, nchg, epoch, disk0, usedFree, spent, viol, now, late, scheduled,
                   server, clock>>

\* FAULT: the provider is mounted again in the same JavaScript runtime.  The
\* game on top saves while it unmounts (useGame.ts:276-284); the module-level
\* queue, running syncs and requests go on, and a request under way still holds
\* the setters of the provider that is gone (`old`).
\* UPDATE-MAP  update: Update!ProviderFocus
Remount ==
    /\ TurnFree /\ ~ActivityPending /\ impq = <<>>
    /\ LET c     == DraftChange(Top)
           saves == /\ IsGame(Top) /\ Top.act /\ Leaves(Top)
                    /\ ~NoEffect(ref, c)
           d     == IF saves THEN Apply(ref, c) ELSE ref
           w     == IF saves /\ canPersist THEN Enqueue(d, {}, TRUE, 0) ELSE waiting
       IN  /\ waiting' = [w EXCEPT !.cur = FALSE]
           /\ old' = [on |-> TRUE, can |-> canPersist, doc |-> d]
           /\ FreshTree(w, inflight)
    /\ inflight' = [inflight EXCEPT !.cur = FALSE]
    /\ res' = [c \in DOMAIN res |-> [res[c] EXCEPT !.st = IF @ = "kept" THEN "warned" ELSE @,
                                                   !.mnt = FALSE]]
    /\ snds' = [i \in DOMAIN snds |-> [snds[i] EXCEPT !.cur = FALSE, !.live = FALSE]]
    /\ lbClean' = (snds = <<>>)
    /\ UNCHANGED <<disk, bak, nchg, epoch, lastImp, disk0, usedFree, spent, viol, now, late, app,
                   runs, scheduled, expect, orph, server, clock>>

-----------------------------------------------------------------------------
(* Settings, shop and import.  None of these buttons is disabled while the   *)
(* document is loading (HomeScreen.tsx:329-366).                              *)

OnHub  == Top.kind = "hub"
OnHome == Len(stack) = 1       \* menus opened from Home, with no game below

\* The settings dialog, with the save import in it, opens from Home and the
\* leaderboard (HomeScreen.tsx:375, LeaderboardScreen.tsx:277) and from a game that
\* is ready (GameScreen.tsx:466,626).
SettingsReachable ==
    Player /\ (OnHome \/ Ready(Top)) /\ impq = <<>>

SettingUnchanged ==
    UNCHANGED <<CommitRest, sessVars, effVars, dateVars, remVars, lbVars, clock>>

\* setSoundEnabled and its siblings (ProgressProvider.tsx:574-602).
SetPreference ==
    /\ SettingsReachable
    /\ Commit([k |-> "pref", v |-> 1 - ref.pref])
    /\ SettingUnchanged

\* A change of fields left out of the model: markTerrainSeen, markTutorialSeen,
\* markAchievementsSeen, equipCosmetic (ProgressProvider.tsx:550-572,670-684).
CommitOther ==
    /\ TurnFree
    /\ Commit([k |-> "other"])
    /\ SettingUnchanged

\* setPlayerName (ProgressProvider.tsx:604-615): giving up the name asks for the
\* removal of the online record.  UPDATE-MAP  update: Update!SubmitFocus
SetPlayerName(n) ==
    /\ SettingsReachable
    /\ ref.name /= n
    /\ Commit([k |-> "name", v |-> n])
    /\ SettingUnchanged

\* setReminder (ProgressProvider.tsx:524-533)
SetReminder(on, hour) ==
    /\ SettingsReachable
    /\ ref.remOn /= on \/ ref.remHour /= hour
    /\ Commit([k |-> "rem", on |-> on, hour |-> hour])
    /\ SettingUnchanged

\* buyCosmetic (ProgressProvider.tsx:535-548), called by the shop only.
BuyCosmetic ==
    /\ Player /\ OnHome
    /\ CanBuy(ref)
    /\ Commit([k |-> "buy", v |-> ref.shop + 1])
    /\ SettingUnchanged

\* The player confirmed "Replace" (SaveTransfer.tsx:65-81): replaceProgress
\* (ProgressProvider.tsx:637-668).  An import confirmed during a read waits for
\* it (:639-641): that is an import made after the read.
\* UPDATE-MAP  code: src/state/ProgressProvider.tsx:637-668  update: Update!ImportFocus
ImportCommit(d) ==
    /\ CommitAs([k |-> "import", d |-> d, e |-> epoch + 1], TRUE)
    /\ epoch' = epoch + 1
    /\ lastImp' = epoch + 1
    /\ imp' = imp + 1                             \* :651
       \* GHOST: slot order is judged from the import on; ImportIsolation judges
       \* what sessions opened before it still write.
    /\ stack' = [i \in DOMAIN stack |->
                   [stack[i] EXCEPT !.own = FALSE, !.stale = FALSE, !.over = FALSE]]
    /\ spent' = [s \in Slots |-> [board |-> 0, t |-> 0]]
    /\ inflight' = [inflight EXCEPT !.cov = 0]                         \* :650
    /\ UNCHANGED <<ui, loading, err, gen, retryable, rtimer, old, disk, bak, disk0, closing,
                   usedFree, viol, effVars, dateVars, remVars, lbVars, clock>>

Import(d) ==
    /\ SettingsReachable /\ hyd = <<>>
    /\ canPersist
    /\ ImportCommit(d)
    /\ UNCHANGED <<canPersist, impq>>

\* The save could not be used: it is copied under another key first, if the
\* storage allows it (:642-647, progressStorage.ts:696-707).
ImportBackup(d) ==
    /\ SettingsReachable /\ hyd = <<>>
    /\ ~canPersist /\ ~loading
    /\ impq' = <<d>>
    /\ retryable' = FALSE /\ rtimer' = FALSE      \* :644-645
    /\ bak' \in {disk.kind, bak}
    /\ UNCHANGED <<ref, ui, loading, canPersist, err, dirty, gen, hyd, unsaved, lateW, imp,
                   old, disk, waiting, inflight, chgVars, sessVars, effVars, dateVars,
                   remVars, lbVars, clock>>
ImportStore ==
    /\ TurnFree
    /\ impq /= <<>>
    /\ canPersist' = TRUE                         \* :647-648
    /\ impq' = <<>>
    /\ ImportCommit(impq[1])

-----------------------------------------------------------------------------
(* Navigation: React Navigation 7 stack.  Going back to a menu closes the    *)
(* games above it (popTo, popToTop); only the tutorial, or the achievements  *)
(* opened from a banner, are pushed above a mounted game, and from there only *)
(* the campaign map can be reached (TutorialScreen.tsx:172-181).              *)
(* UPDATE-MAP  code: src/screens/GameScreen.tsx:431-453  update: Update!SlotFocus *)

NavUnchanged ==
    UNCHANGED <<provVars, queueVars, chgVars, spent, viol, effVars, dateVars, remVars,
                lbVars, clock>>

\* A navigation change is a render: pending effects run before it.
Navigates == Player /\ effq = <<>> /\ impq = <<>>

Push(e) == stack' = Append(stack, e) /\ UNCHANGED closing
\* Taken off the stack: the game that was on top still saves (LeaveClosed).
ClosingAfter(e) == IF IsGame(e) /\ e.act /\ Leaves(e) THEN Append(closing, e) ELSE closing
CloseTop == closing' = ClosingAfter(Top)
ReplaceTop(e) == stack' = [stack EXCEPT ![Len(stack)] = e] /\ CloseTop

\* The daily puzzle of today, from Home (HomeScreen.tsx:67,205-222) or from the
\* archive list, which asks for the date again at the tap (DailyArchiveScreen.tsx:197).
\* UPDATE-MAP  update: Update!DayFocus
OpenDaily(d) ==
    /\ Navigates /\ OnHome /\ "daily" \in Modes
    /\ d = now
    /\ \/ ~ui.loading /\ ui.day = now             \* Home shows the day of its last render
       \/ now <= Top.seen
    /\ IF DailySolved(ui.doc, d)
       THEN Push(Summary(d, now))
       ELSE Push(Game("daily", d, now))
    /\ UNCHANGED usedFree
    /\ NavUnchanged

\* DailyArchiveScreen.tsx:206
OpenArchive(d) ==
    /\ Navigates /\ OnHome /\ "archive" \in Modes
    /\ d \in (1..Top.seen) \ {now}
    /\ Push(Game("archive", d, now))
    /\ UNCHANGED usedFree
    /\ NavUnchanged

\* HomeScreen.tsx:85-86,247-253
OpenWeekly ==
    /\ Navigates /\ OnHome /\ "weekly" \in Modes
    /\ ~ui.loading
    /\ Push(Game("weekly", WeekOf(ui.day), now))
    /\ UNCHANGED usedFree
    /\ NavUnchanged

\* HomeScreen.tsx:106,316-321
OpenHell ==
    /\ Navigates /\ OnHome /\ "hell" \in Modes
    /\ ~ui.loading
    /\ Push(Game("hell", ui.doc.hell + 1, now))
    /\ UNCHANGED usedFree
    /\ NavUnchanged

\* FreePlayScreen.tsx:192-194
ResumeFree ==
    /\ Navigates /\ OnHome /\ "free" \in Modes
    /\ ~ui.loading
    /\ ui.doc.draft["free"].board /= 0
    /\ Push(Game("free", ui.doc.draft["free"].board, now))
    /\ UNCHANGED usedFree
    /\ NavUnchanged

\* newFreePuzzleId() draws a random seed; ids never repeat in the model.
NewFreeId == CHOOSE n \in 1..(Cardinality(usedFree) + 1) : n \notin usedFree

\* FreePlayScreen.tsx:248-250
OpenFree ==
    /\ Navigates /\ OnHome /\ "free" \in Modes
    /\ ~ui.loading
    /\ Push(Game("free", NewFreeId, now))
    /\ usedFree' = usedFree \cup {NewFreeId}
    /\ NavUnchanged

\* CampaignScreen.tsx:348 (zone locks are left out).  Above a game, the map is
\* only there if the game is not itself a campaign level (popTo finds that map).
OpenCampaign(l) ==
    /\ Navigates /\ "campaign" \in Modes
    /\ OnHub
    /\ IF OnHome THEN TRUE
       ELSE IsGame(stack[Len(stack) - 1]) /\ stack[Len(stack) - 1].mode /= "campaign"
    /\ ~ui.loading
    /\ l \in Levels
    /\ Push(Game("campaign", l, now))
    /\ UNCHANGED usedFree
    /\ NavUnchanged

\* goBack(), the system back button, and popTo the menu just below
\* (GameScreen.tsx:435,450,490).
Back ==
    /\ Navigates
    /\ Len(stack) > 1
    /\ stack' = SubSeq(stack, 1, Len(stack) - 1)
    /\ CloseTop
    /\ UNCHANGED usedFree
    /\ NavUnchanged

\* popToTop(): GameScreen.tsx:448, DailySummaryScreen.tsx:467,567,
\* TutorialScreen.tsx:178.  Everything above Home is closed.
BackToMenu ==
    /\ Navigates
    /\ Len(stack) > 1
    /\ \/ Top.kind \in {"summary", "hub"}
       \/ /\ Ready(Top) /\ Top.mode \in {"daily", "weekly", "hell"}
          /\ Top.grid = GridMax /\ Top.latched
    /\ stack' = <<stack[1]>>
    /\ CloseTop
    /\ UNCHANGED usedFree
    /\ NavUnchanged

\* popTo('Campaign') from the tutorial (TutorialScreen.tsx:174) when the game
\* below is a level: the map under it is found, the level is closed.
BackToMap ==
    /\ Navigates
    /\ OnHub /\ Len(stack) >= 3
    /\ stack[Len(stack) - 1].mode = "campaign"
    /\ stack' = SubSeq(stack, 1, Len(stack) - 2)
    /\ UNCHANGED <<closing, usedFree>>
    /\ NavUnchanged

\* The archive screen is opened from another menu: its first render reads the
\* date (DailyArchiveScreen.tsx:183).  Menus on top of each other are one entry.
ReopenMenu ==
    /\ Navigates /\ OnHome
    /\ stack' = [stack EXCEPT ![1].seen = now]
    /\ UNCHANGED <<closing, usedFree>>
    /\ NavUnchanged

\* A menu above a game or summary that stays mounted: the tutorial from the help
\* (GameScreen.tsx:619-622), the achievements from a banner.
OpenMenu ==
    /\ Navigates
    /\ Top.kind \in {"game", "summary"}
    /\ Push(Hub(now))
    /\ UNCHANGED usedFree
    /\ NavUnchanged

\* GameScreen.tsx:219-245: the train arrived on a solved daily board.
ShowSummary ==
    /\ Navigates
    /\ Ready(Top) /\ Top.mode = "daily"
    /\ Top.grid = GridMax
    /\ Top.latched                                \* :232 completionDurationMs set
    /\ ReplaceTop(Summary(Top.board, now))        \* :240
    /\ UNCHANGED usedFree
    /\ NavUnchanged

\* DailySummaryScreen.tsx:551-560: an earlier day is replayed from the archive.
\* UPDATE-MAP  update: Update!SlotFocus
ReplayDaily ==
    /\ Navigates
    /\ Top.kind = "summary"
    /\ LET m == IF Top.board = now THEN "daily" ELSE "archive"
       IN  m \in Modes /\ ReplaceTop(Game(m, Top.board, now))
    /\ UNCHANGED usedFree
    /\ NavUnchanged

\* Result dialog, primary button: GameScreen.tsx:389-427.
NextBoard ==
    /\ Navigates
    /\ Ready(Top) /\ Top.grid = GridMax /\ Top.latched
    /\ \/ /\ Top.mode = "campaign" /\ Top.board + 1 \in Levels
          /\ ReplaceTop(Game("campaign", Top.board + 1, now))
          /\ UNCHANGED usedFree
       \/ /\ Top.mode = "free"
          /\ ReplaceTop(Game("free", NewFreeId, now))
          /\ usedFree' = usedFree \cup {NewFreeId}
       \/ /\ Top.mode = "hell"
          /\ ReplaceTop(Game("hell", Top.board + 1, now))
          /\ UNCHANGED usedFree
    /\ NavUnchanged

-----------------------------------------------------------------------------
(* useGame sessions: loading, leaving, coming back *)

SessionUnchanged ==
    UNCHANGED <<CommitRest, closing, usedFree, effVars, dateVars, remVars, lbVars, clock>>

\* The stored game this session would go on with (useGame.ts:198-214).
StoredFor(s) ==
    LET d == ui.doc.draft[SlotOf(s.mode, s.board)]
    IN  IF \/ d.board /= s.board
           \/ s.mode \in WallModes /\ d.u /\ AlreadyWon(ui.doc, s.mode, s.board)
        THEN NoDraft ELSE d

\* `playedElsewhere` (useGame.ts:222-230).
PlayedElsewhere(s) ==
    LET d == StoredFor(s)
    IN  IF d /= NoDraft
        THEN ~s.last.on \/ d.el /= s.last.el \/ d.grid /= s.last.grid
        ELSE AlreadyWon(ui.doc, s.mode, s.board) /\ ~s.won

\* Initialization effect: useGame.ts:193-254.  It reads the RENDERED document.
\* It runs in the flush of the provider's render, or in the flush of the screen's
\* own render, which includes all pending provider updates (BatchedRender).  A game
\* is loaded when it opens, after an import (its key changed), and when the player
\* comes back to it and the same board was played on another screen.
\* UPDATE-MAP  code: src/game/useGame.ts:193-254  update: Update!SlotFocus
InitSession(i) ==
    /\ IF effq = <<>>
       THEN (BatchedRender => ~ContextChanged) /\ UNCHANGED effVars
       ELSE RunEffect("init") /\ i = Len(stack)
    /\ i \in DOMAIN stack
    /\ IsGame(stack[i]) /\ ~ui.loading
    /\ \/ ~Ready(stack[i])                                             \* :217
       \/ stack[i].ret /\ ~stack[i].latched /\ PlayedElsewhere(stack[i])
    /\ LET s     == stack[i]
           sl    == SlotOf(s.mode, s.board)
           d     == StoredFor(s)
           has   == d /= NoDraft
           wall  == s.mode \in WallModes
           won   == AlreadyWon(ui.doc, s.mode, s.board)
           s2    == [s EXCEPT !.key = ui.imp,                          \* :243
                        !.grid = d.grid, !.past = <<>>, !.fut = <<>>,  \* :235-237
                        !.zu = (has /\ d.grid = 0 /\ s.mode /= "free") => d.u,
                        !.start = IF ~wall THEN 0 ELSE IF has THEN d.clk ELSE clock,
                        !.played = d.el,                               \* :238
                        !.since = IF s.act THEN clock ELSE -1,
                        !.hint = d.hint,                               \* :234,240
                        !.latched = FALSE,                             \* :246
                        !.won = won,                                   \* :247
                        !.ret = FALSE,                                 \* :244
                        !.drawn = s.key /= -1 /\ s.grid = GridMax,     \* :446-452
                        !.last = IF has THEN [on |-> TRUE, grid |-> d.grid, el |-> d.el]
                                 ELSE NoLast,                          \* :248
                        !.ep = ui.doc.ep, !.hep = ui.doc.ep, !.rec = 0,
                        !.own = FALSE, !.over = FALSE, !.blind = FALSE,
                        !.stale = (ui.doc.draft[sl] /= ref.draft[sl])]
           begins == wall /\ ~has /\ ~won                              \* :250-253
           cur    == ref.draft[sl]
           drops  == begins /\ Accepted(s2) /\ cur /= NoDraft /\ cur.board /= s.board
           t0     == IF wall /\ has THEN Max(d.el, clock - d.clk) ELSE d.el
       IN  /\ IF begins
              THEN /\ Commit(DraftChange(s2))
                   /\ stack' = [OthersAfterSave(stack, i, sl, Accepted(s2)) EXCEPT
                                  ![i] = [s2 EXCEPT !.last = LastOf(s2), !.own = Accepted(s2),
                                                    !.stale = FALSE]]
              ELSE NoCommit /\ stack' = [stack EXCEPT ![i] = s2]
           /\ viol' = viol \cup If(drops /\ s.mode = "daily" /\ cur.board > s.board,
                                   "openDropsNewer")
              \* GHOST: an attempt goes on when its board is opened again, except a
              \* replay on which nothing was drawn: "a board already beaten leaves no
              \* trace" (useGame.ts:213,267-271); Reset clears its clock as well.
           /\ spent' = IF spent[sl].board = s.board /\ ~(won /\ (~has \/ d.u)) THEN spent
                       ELSE [spent EXCEPT ![sl] = [board |-> s.board, t |-> t0]]
    /\ UNCHANGED <<CommitRest, closing, usedFree, dateVars, remVars, lbVars, clock>>

\* The same effect when the board was not played elsewhere (:217-230).
ReturnKeeps(i) ==
    /\ TurnFree /\ effq = <<>> /\ (BatchedRender => ~ContextChanged)
    /\ i \in DOMAIN stack
    /\ Ready(stack[i]) /\ stack[i].ret /\ ~ui.loading
    /\ stack[i].latched \/ ~PlayedElsewhere(stack[i])
    /\ stack' = [stack EXCEPT ![i].ret = FALSE]
    /\ UNCHANGED <<provVars, queueVars, chgVars, closing, usedFree, spent, viol, effVars,
                   dateVars, remVars, lbVars, clock>>

\* setActive(false) (useGame.ts:287-300): the screen is covered or the app goes
\* to the background.  The game is saved, then its clock stands still.
LeaveSession(i) ==
    /\ TurnFree
    /\ i \in DOMAIN stack
    /\ IsGame(stack[i]) /\ stack[i].act /\ ~WantsActive(i)
    /\ LET s  == stack[i]
           ok == Accepted(s)
       IN  IF Leaves(s)
           THEN /\ Commit(DraftChange(s))
                /\ stack' = [OthersAfterSave(stack, i, SlotOf(s.mode, s.board), ok) EXCEPT
                              ![i] = [Paused(s) EXCEPT !.last = LastOf(s), !.own = ok,
                                                       !.stale = @ /\ ~ok]]
                /\ viol' = viol \cup SaveViol(s)
           ELSE /\ NoCommit
                /\ stack' = [stack EXCEPT ![i] = Paused(s)]
                /\ UNCHANGED viol
    /\ UNCHANGED spent
    /\ SessionUnchanged

\* setActive(true): :291-293.
ReturnSession(i) ==
    /\ TurnFree
    /\ i \in DOMAIN stack
    /\ IsGame(stack[i]) /\ ~stack[i].act /\ WantsActive(i)
    /\ stack' = [stack EXCEPT ![i].act = TRUE, ![i].since = clock, ![i].ret = TRUE]
    /\ UNCHANGED <<provVars, queueVars, chgVars, closing, usedFree, spent, viol, effVars,
                   dateVars, remVars, lbVars, clock>>

\* A game that was closed while it was on top: blur, or the cleanup of the
\* unmounted hook (:276-284), whichever comes first.
LeaveClosed ==
    /\ TurnFree
    /\ closing /= <<>>
    /\ LET s == Head(closing)
       IN  /\ Commit(DraftChange(s))
           /\ stack' = OthersAfterSave(stack, 0, SlotOf(s.mode, s.board), Accepted(s))
           /\ viol' = viol \cup SaveViol(s)
    /\ closing' = Tail(closing)
    /\ UNCHANGED <<CommitRest, usedFree, spent, effVars, dateVars, remVars, lbVars, clock>>

-----------------------------------------------------------------------------
(* useGame sessions: playing *)

\* recordCompletion past the latch (useGame.ts:304-330).
RecordCompletion(i, s2) ==
    LET sl    == SlotOf(s2.mode, s2.board)
        dur   == Elapsed(s2)                      \* :313
        c     == [k |-> "done", m |-> s2.mode, b |-> s2.board, dur |-> dur, hint |-> s2.hint]
        next  == Apply(ref, c)
        cur   == ref.draft[sl]
        \* GHOST: what the player really spent on this attempt.
        true_ == IF spent[sl].board = s2.board THEN spent[sl].t ELSE dur
    IN  /\ Commit(c)
        /\ stack' = [j \in DOMAIN stack |->
                       IF j = i THEN [s2 EXCEPT !.latched = TRUE, !.won = TRUE,   \* :308-309
                                                !.rec = @ + 1, !.own = FALSE, !.drawn = FALSE]
                       ELSE IF InSlot(stack[j], sl)
                       THEN [stack[j] EXCEPT
                               !.own = @ /\ next.draft[sl] /= NoDraft,
                               !.over = @ \/ stack[j].board = s2.board]
                       ELSE stack[j]]
        /\ spent' = [spent EXCEPT ![sl] = [board |-> 0, t |-> 0]]
        /\ viol' = viol
             \cup If(cur /= NoDraft /\ cur.board /= s2.board /\ next.draft[sl] /= cur,
                     "completeDropsOther")
             \cup If(s2.mode = "daily" /\ s2.opened /= s2.board
                       /\ ref.best["daily"][s2.board] = -1, "streakWrongDay")
             \cup If(s2.ep < ref.ep /\ ~s2.blind, "mixDone")
             \cup If(s2.drawn /\ s2.grid /= GridMax, "staleWin")
             \cup If(s2.mode \in RecordedModes /\ dur > true_, "timeLong")
             \cup If(s2.mode \in RecordedModes /\ dur < true_, "timeShort")

\* dispatch after the reducer changed the grid (useGame.ts:387-413).  A board
\* already won saves nothing more, whatever is done to it.
\* UPDATE-MAP  code: src/game/useGame.ts:408-412  update: Update!SlotFocus
ApplyGrid(i, s2) ==
    IF s2.latched
    THEN /\ stack' = [stack EXCEPT ![i] = s2]
         /\ NoCommit
         /\ UNCHANGED <<spent, viol>>
    ELSE IF s2.grid = GridMax
    THEN RecordCompletion(i, s2)
    ELSE SaveDraft(i, s2) /\ UNCHANGED spent

\* Only the screen on top receives gestures; a closed one ignores them
\* (useGame.ts:345).
Playing == Player /\ Ready(Top)

\* paintCell, drawPath, setCell, fillLine: reducer.ts:352-374.  One stroke can
\* change any number of cells.
\* The board takes no input while the train runs over a solved grid.  When the
\* train has arrived, a daily leaves for its summary at once; the other modes show
\* a dialog that can be closed, and the board is live again.
BoardTakesInput == ~(Top.mode = "daily" /\ Top.grid = GridMax)
Move(g) ==
    /\ Playing /\ BoardTakesInput
    /\ g \in 0..GridMax /\ g /= Top.grid
    /\ ApplyGrid(Len(stack), [Top EXCEPT !.grid = g, !.past = Append(@, Top.grid),
                                         !.fut = <<>>])
    /\ SessionUnchanged

Undo ==
    /\ Playing
    /\ Top.past /= <<>>
    /\ ApplyGrid(Len(stack), [Top EXCEPT !.grid = Top.past[Len(Top.past)],
                                         !.past = SubSeq(@, 1, Len(@) - 1),
                                         !.fut = <<Top.grid>> \o @])
    /\ SessionUnchanged

Redo ==
    /\ Playing
    /\ Top.fut /= <<>>
    /\ ApplyGrid(Len(stack), [Top EXCEPT !.grid = Head(Top.fut),
                                         !.past = Append(@, Top.grid),
                                         !.fut = Tail(@)])
    /\ SessionUnchanged

\* Reset (GameScreen.tsx:315-333) and Replay (:640): useGame.ts:386-399.  The
\* hint of a game that was won does not count for the next one (CR-D-40, intended).
\* UPDATE-MAP  update: Update!ClockFocus
Restart ==
    /\ Playing
    /\ LET sl == SlotOf(Top.mode, Top.board)
           s2 == [Top EXCEPT !.grid = 0, !.zu = TRUE, !.past = <<>>, !.fut = <<>>,
                             !.hint = @ /\ ~Top.latched,               \* :387-391
                             !.latched = FALSE,                        \* :392
                             !.start = IF Top.mode \in WallModes THEN clock ELSE 0,
                             !.played = 0, !.since = clock,            \* :394
                             !.ep = ref.ep, !.rec = 0, !.over = FALSE] \* GHOST
       IN  /\ SaveDraft(Len(stack), s2)                                \* :411
           /\ spent' = [spent EXCEPT ![sl] = [board |-> Top.board, t |-> 0]]
    /\ SessionUnchanged

\* markHintUsed (useGame.ts:432-444).  The cell set by the hint is a Move.
MarkHintUsed ==
    /\ Playing
    /\ Top.mode = "campaign" /\ ~Top.hint /\ ~Top.latched
    /\ SaveDraft(Len(stack), [Top EXCEPT !.hint = TRUE, !.hep = ref.ep])
    /\ UNCHANGED spent
    /\ SessionUnchanged

\* Second effect (useGame.ts:454-463): a grid that is solved without a gesture,
\* for example one loaded solved.
SolvedEffect(i) ==
    /\ TurnFree /\ effq = <<>>
    /\ i \in DOMAIN stack
    /\ Ready(stack[i])
    /\ stack[i].grid = GridMax /\ ~stack[i].latched
    /\ RecordCompletion(i, stack[i])
    /\ SessionUnchanged

\* The same effect in the flush that loads a game again after an import.  The first
\* effect has cleared completionRequestedRef (useGame.ts:246) and its setState is not
\* drawn yet, so `analysis` (:446-452) is that of the solved board of the session
\* before: the new session, with its new clock and hint flag, is recorded as won.
\* UPDATE-MAP  code: src/game/useGame.ts:446-463  update: Update!ImportFocus
StaleSolvedEffect(i) ==
    /\ i \in DOMAIN stack
    /\ stack[i].drawn
    /\ RecordCompletion(i, stack[i])
    /\ SessionUnchanged

-----------------------------------------------------------------------------
(* Local date, app state and clock *)

\* Sessions have reacted to the last event before anything else happens.
TimeCanPass == TurnFree /\ ~ActivityPending

DateUnchanged ==
    UNCHANGED <<ref, ui, loading, canPersist, err, dirty, gen, retryable, rtimer, unsaved, lateW,
                imp, impq, old, queueVars, chgVars, sessVars, effVars, lbVars, clock>>

StillAhead(bag, d) == KeepIf(bag, {x \in DOMAIN bag : x[1] >= d})

\* The local date moves on.  In the foreground the midnight timers of useToday()
\* ask for a render 50 ms later (useToday.ts:17-27).
\* UPDATE-MAP  update: Update!DayFocus
Midnight ==
    /\ TimeCanPass /\ effq = <<>>
    /\ now < MaxDay
    /\ now' = now + 1
    /\ late' = FALSE
    /\ refr' = (refr \/ app = "active")
    /\ scheduled' = StillAhead(scheduled, now + 1)   \* yesterday's reminder rang
    /\ expect' = StillAhead(expect, now + 1)
    /\ UNCHANGED <<app, hyd, remDeps, remForce, runs>>
    /\ DateUnchanged

\* Time zone change back over midnight: the UTC offset is another one at the next
\* render (DailyReminderSync.tsx:21).  Nothing asks for that render by itself.
DateStepBack ==
    /\ TimeCanPass /\ effq = <<>>
    /\ now > 1
    /\ now' = now - 1
    /\ late' = TRUE
    /\ remForce' = TRUE
    /\ UNCHANGED <<app, refr, hyd, remDeps, runs, scheduled, expect>>
    /\ DateUnchanged

\* The reminder hour of today goes by and today's reminder rings.
ReminderHourPasses ==
    /\ TimeCanPass /\ effq = <<>>
    /\ ~late
    /\ late' = TRUE
    /\ scheduled' = KeepIf(scheduled, {x \in DOMAIN scheduled : x[1] > now})
    /\ expect' = KeepIf(expect, {x \in DOMAIN expect : x[1] > now})
    /\ UNCHANGED <<now, app, refr, hyd, remDeps, remForce, runs>>
    /\ DateUnchanged

GoAway ==
    /\ TimeCanPass
    /\ app = "active"
    /\ app' = "away"
    /\ UNCHANGED <<now, late, refr, hyd, remVars>>
    /\ DateUnchanged

\* AppState "active": useToday.ts:28-33, DailyReminderSync.tsx:30-32 (every
\* return syncs the reminders again); a failed read is also tried again (RetryRead).
Resume ==
    /\ TimeCanPass
    /\ app = "away"
    /\ app' = "active"
    /\ refr' = TRUE
    /\ remForce' = TRUE
    /\ UNCHANGED <<now, late, hyd, remDeps, runs, scheduled, expect>>
    /\ DateUnchanged

\* One unit of time.  GHOST spent: daily and archive boards run from their start
\* whatever the player does; the others count only time on the board
\* (useGame.ts:110-112).
Tick ==
    /\ TimeCanPass
    /\ clock' = clock + 1
    /\ spent' = [sl \in Slots |->
         IF /\ spent[sl].board /= 0
            /\ \/ sl \in WallModes
               \/ /\ app = "active"
                  /\ InSlot(Top, sl) /\ Ready(Top)
                  /\ Top.board = spent[sl].board /\ Top.grid < GridMax
         THEN [spent[sl] EXCEPT !.t = @ + 1] ELSE spent[sl]]
    /\ UNCHANGED <<provVars, queueVars, chgVars, stack, closing, usedFree, viol, effVars,
                   dateVars, remVars, lbVars>>

-----------------------------------------------------------------------------
(* Reminder sync runs: reminders.ts:74-138.  One at a time, in order.        *)
(* UPDATE-MAP  code: src/app/reminders.ts:83-92  update: Update!ReminderFocus *)

RunUnchanged ==
    UNCHANGED <<provVars, queueVars, chgVars, sessVars, effVars, dateVars,
                remDeps, remForce, expect, lbVars, clock>>

\* :86-90 the turn of the oldest sync: skipped if a newer plan is waiting.
SyncTurn ==
    /\ TurnFree
    /\ runs /= <<>> /\ runs[1].st = "wait"
    /\ runs' = IF Len(runs) > 1 THEN Tail(runs) ELSE [runs EXCEPT ![1].st = "cancel"]
    /\ UNCHANGED scheduled
    /\ RunUnchanged

\* :100 cancelAllScheduledNotificationsAsync settles.
CancelDone(i) ==
    /\ TurnFree
    /\ i = 1 /\ runs /= <<>> /\ runs[1].st = "cancel"
    /\ scheduled' = EmptyBag
    /\ runs' = IF runs[1].plan.on /\ NotifGranted                      \* :101-103
               THEN [runs EXCEPT ![1].st = "gap"]
               ELSE Tail(runs)
    /\ RunUnchanged

\* :104-134 permission and channel answered, all reminders scheduled.  The dates
\* come from the start of the call.
ScheduleDone(i) ==
    /\ TurnFree
    /\ i = 1 /\ runs /= <<>> /\ runs[1].st = "gap"
    /\ scheduled' = AddAll(scheduled,
          {x \in ReminderDates(runs[1].day, runs[1].plan.hour, runs[1].plan.done,
                               runs[1].late) : x[1] > now \/ (x[1] = now /\ ~late)})
    /\ runs' = Tail(runs)
    /\ RunUnchanged

-----------------------------------------------------------------------------
(* Leaderboard deliveries: LeaderboardSync.tsx:85-126, api.ts:80-285         *)
(* UPDATE-MAP  code: src/leaderboard/api.ts:167-285  update: Update!SubmitFocus *)

LbUnchanged ==
    UNCHANGED <<chgVars, sessVars, effVars, dateVars, remVars, lbKey, clock>>
LbNoCommit == UNCHANGED <<provVars, queueVars>>

\* send(): the 2 s timer, a retry timer, or the return to the app while a retry
\* is due (LeaderboardSync.tsx:97-121).  Timers do not run in the background.
TimerFires ==
    /\ TurnFree /\ app = "active"
    /\ job.st \in {"delay", "retry"}
    /\ job' = [job EXCEPT !.st = "queued"]
    /\ UNCHANGED <<settled, snds, orph, server, lbClean>>
    /\ LbNoCommit /\ LbUnchanged

\* :107-112 after `await sendingRef.current`: the delivery starts with a GET
\* (api.ts:167-186), unless the message was settled meanwhile.
Busy == \E i \in DOMAIN snds : snds[i].live
SendStarts ==
    /\ TurnFree
    /\ job.st = "queued" /\ ~Busy
    /\ IF settled = job.key
       THEN job' = NoJob /\ UNCHANGED snds
       ELSE /\ job' = [job EXCEPT !.st = "sending"]
            /\ snds' = Append(snds, [key |-> job.key, cur |-> TRUE, live |-> TRUE,
                                     st |-> "get", srv |-> "todo", body |-> NoRecord])
    /\ UNCHANGED <<settled, orph, server, lbClean>>
    /\ LbNoCommit /\ LbUnchanged

\* What the client writes over the record it has read: the higher totals and the
\* next revision (api.ts:188-255), or an emptied record (:267-285).
PatchBody(key, r) ==
    IF key.rm THEN [name |-> RemovedName, day |-> r.day, total |-> 0, dayT |-> 0,
                    rev |-> r.rev + 1]
    ELSE [name |-> key.name, day |-> key.day, total |-> Max(r.total, key.total),
          dayT |-> IF r.day = key.day THEN Max(r.dayT, key.dayT) ELSE key.dayT,
          rev |-> r.rev + 1]
NewRecord(key) == [name |-> key.name, day |-> key.day, total |-> key.total,
                   dayT |-> key.dayT, rev |-> 0]

\* The server carries a write out.  It refuses a revision that is not above its
\* own (docs/leaderboard-api.md:36-40) with 404, and a second creation with 400.
Accepts(w, pid) ==
    IF w.st = "patch" THEN pid \in DOMAIN server /\ w.body.rev > server[pid].rev
    ELSE pid \notin DOMAIN server
Written(w, pid) == IF Accepts(w, pid) THEN (pid :> w.body) @@ server ELSE server

ServerHandles(i) ==
    /\ i \in DOMAIN snds /\ snds[i].srv = "todo"
    /\ LET r   == snds[i]
           pid == r.key.pid
       IN  IF r.st = "get"
           THEN /\ snds' = [snds EXCEPT ![i].srv = IF pid \in DOMAIN server THEN "ok" ELSE "404",
                                        ![i].body = IF pid \in DOMAIN server THEN server[pid]
                                                    ELSE NoRecord]
                /\ UNCHANGED server
           ELSE /\ server' = Written(r, pid)
                /\ snds' = [snds EXCEPT ![i].srv = IF Accepts(r, pid) THEN "ok"
                                                   ELSE IF r.st = "patch" THEN "404" ELSE "400"]
    /\ UNCHANGED <<job, settled, orph, lbClean>>
    /\ LbNoCommit /\ LbUnchanged

\* A write whose sender gave up, or is gone, arrives after all.
ServerHandlesLate(i) ==
    /\ i \in DOMAIN orph
    /\ server' = Written(orph[i], orph[i].pid)
    /\ orph' = RemoveAt(orph, i)
    /\ viol' = viol \cup If(orph[i].st = "post" /\ Accepts(orph[i], orph[i].pid),
                            "createLate")                                 \* GHOST
    /\ UNCHANGED <<job, settled, snds, lbClean>>
    /\ LbNoCommit
    /\ UNCHANGED <<chgVars, stack, closing, usedFree, spent, effVars, dateVars, remVars, lbKey,
                   clock>>

\* The delivery ends: settled for good (:93,95-96), or to be tried again (:97-101).
Settles(i) ==
    /\ snds' = RemoveAt(snds, i)
    /\ settled' = IF snds[i].live THEN snds[i].key ELSE settled
    /\ job' = IF snds[i].cur THEN NoJob ELSE job
TriedAgain(i) ==
    /\ snds' = RemoveAt(snds, i)
    /\ job' = IF snds[i].cur THEN [job EXCEPT !.st = "retry"] ELSE job
    /\ UNCHANGED settled

\* markLeaderboardRemoved() after a removal (:89-92): by the provider the
\* component was mounted under, which may be gone.
RemovedCommit(live) ==
    IF live
    THEN /\ Commit([k |-> "removed"])
         /\ UNCHANGED <<CommitRest>>
    ELSE /\ IF old.on /\ old.can /\ ~NoEffect(old.doc, [k |-> "removed"])
            THEN LET d == Apply(old.doc, [k |-> "removed"])
                 IN  /\ waiting' = Enqueue(d, {}, FALSE, 0)
                     /\ old' = [old EXCEPT !.doc = d]
            ELSE UNCHANGED <<waiting, old>>
         /\ UNCHANGED <<ref, ui, loading, canPersist, err, dirty, gen, hyd, retryable, rtimer, unsaved,
                        lateW, imp, impq, disk, inflight, bak, chgVars>>

\* The client reads the answer.
ClientSees(i) ==
    /\ TurnFree
    /\ i \in DOMAIN snds /\ snds[i].srv /= "todo"
    /\ LET r == snds[i] IN
       \/ /\ r.st = "get" /\ r.srv = "ok"         \* api.ts:240-255,279-284
          /\ snds' = [snds EXCEPT ![i].st = "patch", ![i].srv = "todo",
                                  ![i].body = PatchBody(r.key, r.body)]
          /\ UNCHANGED <<job, settled>>
          /\ LbNoCommit /\ UNCHANGED chgVars
       \/ /\ r.st = "get" /\ r.srv = "404" /\ ~r.key.rm                \* api.ts:231-238
          /\ snds' = [snds EXCEPT ![i].st = "post", ![i].srv = "todo",
                                  ![i].body = NewRecord(r.key)]
          /\ UNCHANGED <<job, settled>>
          /\ LbNoCommit /\ UNCHANGED chgVars
       \/ /\ r.st \in {"patch", "post"} /\ r.srv = "ok" /\ ~r.key.rm
          /\ Settles(i)
          /\ LbNoCommit /\ UNCHANGED chgVars
       \/ /\ r.key.rm                             \* nothing there (:275-277), or emptied
          /\ \/ r.st = "get" /\ r.srv = "404"
             \/ r.st = "patch" /\ r.srv = "ok"
          /\ Settles(i)
          /\ RemovedCommit(r.live)
       \/ /\ r.st = "patch" /\ r.srv = "404"      \* 'conflict' (:205-210)
          /\ TriedAgain(i)
          /\ LbNoCommit /\ UNCHANGED chgVars
       \/ /\ r.st = "post" /\ r.srv = "400"       \* not temporary (:57-67)
          /\ Settles(i)
          /\ LbNoCommit /\ UNCHANGED chgVars
    /\ viol' = viol \cup If(snds[i].srv = "400", "createRefused")         \* GHOST
    /\ UNCHANGED <<orph, server, lbClean>>
    /\ UNCHANGED <<stack, closing, usedFree, spent, effVars, dateVars, remVars, lbKey, clock>>

\* FAULT: 10 s limit of one request (api.ts:72,86-97).  A write the server
\* already received may still be carried out later.
ClientTimeout(i) ==
    /\ TurnFree
    /\ i \in DOMAIN snds
    /\ TriedAgain(i)
    /\ orph' = IF Travelling(snds[i]) THEN Append(orph, Late(snds[i])) ELSE orph
    /\ lbClean' = FALSE
    /\ UNCHANGED server
    /\ LbNoCommit /\ LbUnchanged

\* FAULT: offline, connection lost, or a 5xx answer: nothing is applied.
NetworkFails(i) ==
    /\ TurnFree
    /\ i \in DOMAIN snds /\ snds[i].srv = "todo"
    /\ TriedAgain(i)
    /\ lbClean' = FALSE
    /\ UNCHANGED <<orph, server>>
    /\ LbNoCommit /\ LbUnchanged

-----------------------------------------------------------------------------
(* Init and Next *)

\* First launch of this version on day d.
InitAt(d) ==
    /\ disk \in InitialDisks
    /\ disk0 = disk.kind
    /\ now = d /\ late = FALSE /\ app = "active" /\ refr = FALSE /\ clock = 0
    /\ ref = EmptyDoc
    /\ ui = [doc |-> EmptyDoc, loading |-> TRUE, err |-> "none", day |-> d, can |-> FALSE,
             imp |-> 0]
    /\ loading = TRUE /\ canPersist = FALSE /\ err = "none" /\ dirty = FALSE
    /\ gen = 1
    /\ hyd = <<[st |-> "reading", queued |-> FALSE, doc |-> EmptyDoc, can |-> FALSE,
                err |-> "none"]>>
    /\ retryable = FALSE /\ rtimer = FALSE /\ unsaved = <<>> /\ lateW = 0 /\ imp = 0 /\ impq = <<>>
    /\ old = NoOld
    /\ waiting = NoEntry /\ inflight = NoEntry /\ bak = "none"
    /\ nchg = 0 /\ epoch = 0 /\ lastImp = 0
    /\ res = [c \in 1..MaxChange |->
                [st |-> "new", ep |-> 0, live |-> FALSE, mnt |-> FALSE]]
    /\ stack = <<Hub(d)>> /\ closing = <<>>
    /\ usedFree = ({disk.doc.freeLast} \cup disk.doc.freeSet) \ {0}
    /\ spent = [s \in Slots |-> [board |-> 0, t |-> 0]]
    /\ viol = {}
    /\ effq = <<>> /\ flushing = FALSE
    /\ remDeps = NoPlan /\ remForce = FALSE
    /\ runs = <<>> /\ scheduled = EmptyBag /\ expect = EmptyBag
    /\ lbKey = NoKey /\ job = NoJob /\ settled = NoKey
    /\ snds = <<>> /\ orph = <<>> /\ lbClean = TRUE
       \* A player with a name has a record, or has never been sent yet.
    /\ LET k == SubmissionKey(disk.doc, FALSE, TRUE, d)
       IN  server \in {EmptyBag}
                      \cup (IF k = NoKey \/ k.rm THEN {} ELSE {k.pid :> NewRecord(k)})

Init == InitAt(1)

Next ==
    \/ StartWrite \/ FinishWrite \/ FailWrite \/ HangWrite \/ SlowWrite
    \/ \E k \in DOMAIN hyd : HydrateRead(k) \/ HydrateReadFail(k) \/ HydrateApply(k)
    \/ LateWrite \/ RetryRead
    \/ Render \/ EffReminder \/ EffPlayerId \/ EffTicketDay \/ EffSubmit
    \/ \E a \in BOOLEAN : Crash(a)
    \/ Remount
    \/ SetPreference \/ CommitOther \/ BuyCosmetic
    \/ \E n \in Names : SetPlayerName(n)
    \/ \E on \in BOOLEAN, h \in Hours : SetReminder(on, h)
    \/ \E d \in ImportDocs : Import(d) \/ ImportBackup(d)
    \/ ImportStore
    \/ \E d \in Days : OpenDaily(d) \/ OpenArchive(d)
    \/ OpenWeekly \/ OpenHell \/ OpenFree \/ ResumeFree
    \/ \E l \in Levels : OpenCampaign(l)
    \/ Back \/ BackToMenu \/ BackToMap \/ ReopenMenu \/ OpenMenu \/ ShowSummary
    \/ ReplayDaily \/ NextBoard
    \/ \E i \in DOMAIN stack : \/ InitSession(i) \/ ReturnKeeps(i) \/ SolvedEffect(i)
                               \/ StaleSolvedEffect(i)
                               \/ LeaveSession(i) \/ ReturnSession(i)
    \/ LeaveClosed
    \/ \E g \in 0..GridMax : Move(g)
    \/ Undo \/ Redo \/ Restart \/ MarkHintUsed
    \/ Midnight \/ DateStepBack \/ ReminderHourPasses \/ GoAway \/ Resume \/ Tick
    \/ SyncTurn
    \/ \E i \in DOMAIN runs : CancelDone(i) \/ ScheduleDone(i)
    \/ TimerFires \/ SendStarts
    \/ \E i \in DOMAIN snds : \/ ServerHandles(i) \/ ClientSees(i)
                              \/ ClientTimeout(i) \/ NetworkFails(i)
    \/ \E i \in DOMAIN orph : ServerHandlesLate(i)

Spec == Init /\ [][Next]_vars

-----------------------------------------------------------------------------
(* Properties.  Names follow the modeling brief, section 5.  Properties that *)
(* belong to the update are in Update.tla.                                    *)

\* Rendered, every session has reacted, and no effect is pending.
ReactIdle ==
    /\ ~RenderPending /\ effq = <<>> /\ ~ActivityPending
    /\ IsGame(Top) => Ready(Top) /\ ~Top.ret

\* "Idle" of the brief: no write, read, import or effect under way.
Idle ==
    /\ ~loading /\ hyd = <<>> /\ impq = <<>> /\ (canPersist => lateW = 0)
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

\* ... and while the save cannot be used nothing enters the queue, except by an
\* unmounted provider.
NoWriteWithoutPermission ==
    [][ (~canPersist /\ ~canPersist' /\ gen' = gen /\ ~old.on /\ waiting'.on)
            => (waiting.on /\ waiting'.doc = waiting.doc) ]_<<waiting, canPersist, gen, old>>

\* Priority Question 3.
SuccessIsMonotone ==
    [][ (gen' = gen /\ ~loading /\ ref'.ep = ref.ep) => NotWorse(ref, ref') ]_<<ref, gen, loading>>

SolveRecordedOnce ==
    \A i \in DOMAIN stack :
        Ready(stack[i]) =>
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

\* --- Leaderboard ---
SubmitIdle == ReactIdle /\ ~loading /\ job.st = "none" /\ snds = <<>> /\ orph = <<>>
\* --- Scenario 1 ---
NoDraftForSolvedBoard ==
    \A i \in DOMAIN stack : (IsGame(stack[i]) /\ stack[i].rec > 0) => ~stack[i].own

FreeBoardCountedOnce == ref.freeN = Cardinality(ref.freeIds)

\* --- Scenario 2 ---
SlotKeepsNewestGame ==
    viol \cap {"olderMove", "openDropsNewer", "completeDropsOther"} = {}
CompletedDraftStaysRemoved  == "revived" \notin viol
\* Structure behind it: two mounted games never share a slot.
OneSessionPerSlot ==
    \A i, j \in DOMAIN stack :
        (i /= j /\ IsGame(stack[i]) /\ IsGame(stack[j])) =>
            SlotOf(stack[i].mode, stack[i].board) /= SlotOf(stack[j].mode, stack[j].board)

\* --- Scenario 3 ---
ImportIsolation == viol \cap {"mixDraft", "mixDone", "staleWin"} = {}

\* --- Scenario 4 ---
ConfirmedImportCanBeStored ==
    (Idle /\ lastImp > 0) => disk.doc.ep >= lastImp

HydrationKeepsCommits ==
    (~loading /\ canPersist) =>
        \A c \in DOMAIN res :
            (/\ res[c].live /\ res[c].st \in {"pending", "ok", "silent", "kept"}
             /\ res[c].ep >= ref.ep) => c \in ref.chg

\* --- Scenario 5 ---
StreakOnlyFromTheDay == "streakWrongDay" \notin viol

\* For the day the app shows and sends (stats.ts:26-32 with useToday()): a time zone
\* change is noticed at the next render or return to the app, not at once.
DayTicketsExact ==
    (ReactIdle /\ ~loading /\ canPersist) => DayTickets(ref, ui.day) = ref.earn[ui.day]

RemindersQuiet ==
    /\ RemindersSupported /\ ReactIdle /\ ~loading /\ app = "active"
    /\ runs = <<>> /\ ref.remOn /\ NotifGranted
NoReminderForSolvedDay ==
    (RemindersQuiet /\ DailySolved(ref, now)) => \A x \in DOMAIN scheduled : x[1] /= now
NoReminderMissing ==
    (RemindersQuiet /\ ~DailySolved(ref, now) /\ ~late)
        => <<now, ref.remHour>> \in DOMAIN scheduled
ReminderDayAgrees == NoReminderForSolvedDay /\ NoReminderMissing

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
    /\ DOMAIN d = DOMAIN NoDraft
    /\ d.board \in Nat /\ d.grid \in 0..GridMax /\ d.clk \in Nat /\ d.el \in Nat
    /\ d.hint \in BOOLEAN /\ d.u \in BOOLEAN /\ (d.u => d.grid = 0)

IsDoc(d) ==
    /\ DOMAIN d = DOMAIN EmptyDoc
    /\ DOMAIN d.draft = Slots /\ \A s \in Slots : IsDraft(d.draft[s])
    /\ DOMAIN d.best = TimedModes
    /\ \A m \in TimedModes, x \in Days : d.best[m][x] >= -1
    /\ \A l \in Levels : d.stars[l] \in 0..3
    /\ d.hell \in Nat /\ d.freeN \in Nat /\ d.shop \in Nat /\ d.pref \in {0, 1}
    /\ d.tday.date \in 0..MaxDay /\ d.pid \in Nat /\ d.rmv \in BOOLEAN
    /\ \A x \in Days : d.hist[x] \in Nat
    /\ d.chg \subseteq 0..MaxChange /\ d.ep \in 0..epoch

TypeOK ==
    /\ ~StrictMode
    /\ IsDoc(ref) /\ IsDoc(ui.doc) /\ IsDoc(disk.doc)
    /\ disk.kind \in {"absent", "ok", "partial", "bad"}
    /\ bak \in {"none", "absent", "ok", "partial", "bad"}
    /\ IsDoc(waiting.doc) /\ IsDoc(inflight.doc)
    /\ loading \in BOOLEAN /\ canPersist \in BOOLEAN /\ dirty \in BOOLEAN
    /\ retryable \in BOOLEAN /\ rtimer \in BOOLEAN /\ refr \in BOOLEAN /\ lateW \in Nat /\ imp \in Nat
    /\ err \in {"none", "unavailable", "unreadable", "partial", "notSaved"}
    /\ now \in Days /\ late \in BOOLEAN /\ app \in {"active", "away"}
    /\ viol \subseteq ViolKinds
    /\ \A i \in DOMAIN stack :
          /\ stack[i].kind \in {"hub", "game", "summary"}
          /\ stack[i].grid \in 0..GridMax
          /\ IsGame(stack[i]) => stack[i].mode \in Modes
    /\ \A i \in DOMAIN effq : effq[i] \in {"reminder", "playerId", "ticketDay", "submit", "init"}
    /\ \A i \in DOMAIN runs : runs[i].st \in {"wait", "cancel", "gap"}
    /\ job.st \in {"none", "delay", "retry", "queued", "sending"}
    /\ \A i \in DOMAIN snds : /\ snds[i].st \in {"get", "patch", "post"}
                              /\ snds[i].srv \in {"todo", "ok", "404", "400"}

BottomIsHub == stack /= <<>> /\ stack[1].kind = "hub"
FlushHasEffects == flushing => effq /= <<>>
OneRead == Len(hyd) <= 1
\* One delivery at a time per mounted component, and only one sync past its turn.
OneDelivery ==
    /\ Cardinality({i \in DOMAIN snds : snds[i].live}) <= 1
    /\ (job.st = "sending") <=> \E i \in DOMAIN snds : snds[i].cur
    /\ \A i \in DOMAIN runs : i > 1 => runs[i].st = "wait"
\* The game never saves a finished grid as a draft (useGame.ts:408-412,432-444).  A
\* draft that is already solved can only come with a loaded or imported save; it
\* stays as it is until a session records it (SolvedEffect).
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
PersistOnlyWhenLoaded == canPersist => ~loading
UnsavedOnlyWhileRead ==
       \* or left over: an import is about to drop them (:650), or their write was rejected
    /\ unsaved /= <<>> => (Tracked \/ waiting.on \/ inflight.on \/ impq /= <<>>
                              \/ err = "notSaved")
    /\ lateW > 0 => (hyd /= <<>> \/ canPersist)
    /\ retryable => (rtimer \/ hyd /= <<>>)

=============================================================================
