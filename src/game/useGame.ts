import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { isFreeBoardSolved } from '../content/freePlay';
import { parseHellPuzzleId } from '../content/hell';
import { useProgress } from '../state/ProgressProvider';
import type { ProgressDocument, SavedDraft } from '../storage/progressStorage';
import { monotonicNow } from './clock';
import { DEBUG_DRAG } from './debug';
import { playLightHaptic } from './haptics';
import { analyzeGrid } from './rules';
import { createGameState, gameReducer, gridsEqual, isUntouchedGrid } from './reducer';
import { SoundEffect, playSound } from './sounds';
import { CampaignStarResult, computeCampaignStars } from './stars';
import { CellState, GameAction, GameState, PuzzleDefinition } from './types';

/**
 * Archive games replay a past daily puzzle without touching the streak.
 * Weekly games are keyed by ISO week, passed as `date`, and time play like the campaign.
 * Free play boards are rebuilt from their id; one of them is kept as a draft.
 * Tutorial boards are played like the others but never saved or recorded.
 */
export type GameMode =
  | 'campaign'
  | 'daily'
  | 'archive'
  | 'weekly'
  | 'free'
  | 'hell'
  | 'tutorial';

export type UseGameOptions = {
  mode: GameMode;
  puzzle: PuzzleDefinition;
  date?: string;
};

function changesGrid(action: GameAction): boolean {
  return (
    action.type === 'paintCell' ||
    action.type === 'drawPath' ||
    action.type === 'setCell' ||
    action.type === 'fillLine' ||
    action.type === 'undo' ||
    action.type === 'redo' ||
    action.type === 'restart'
  );
}

function soundForCell(cell: CellState | undefined): SoundEffect {
  if (cell?.kind === 'rail' || cell?.kind === 'placeholder') {
    return 'place';
  }
  if (cell?.kind === 'empty' || cell?.kind === 'uncertain') {
    return 'mark';
  }
  return 'erase';
}

/** Rail drags already click cell by cell on the board, so they stay silent here. */
function soundForAction(action: GameAction, next: GameState): SoundEffect | null {
  switch (action.type) {
    case 'paintCell':
      return soundForCell(next.grid[action.index]);
    case 'fillLine':
      return 'mark';
    case 'selectTool':
    case 'undo':
    case 'redo':
      return 'tap';
    case 'restart':
      return 'erase';
    default:
      return null;
  }
}

/** True once the game was won before, so that winning it again is a replay. */
function isAlreadyWon(
  document: ProgressDocument,
  mode: GameMode,
  puzzleId: string,
  date = '',
): boolean {
  switch (mode) {
    case 'campaign':
      return document.completedCampaignIds.includes(puzzleId);
    case 'daily':
      return Boolean(document.completedDaily[date]);
    case 'archive':
      return document.archiveBestTimes[date] !== undefined || Boolean(document.completedDaily[date]);
    case 'weekly':
      return document.weeklyBestTimes[date] !== undefined;
    case 'free':
      return isFreeBoardSolved(document, puzzleId);
    case 'hell':
      return (parseHellPuzzleId(puzzleId) ?? Infinity) <= document.hellCleared;
    case 'tutorial':
      return false;
  }
}

export function useGame({ mode, puzzle, date }: UseGameOptions) {
  const progress = useProgress();
  const isDateMode = mode === 'daily' || mode === 'archive' || mode === 'weekly';
  const isTimed = mode !== 'tutorial';
  // Daily and archive games run from their first opening, even while the player
  // is away. The others count the time spent on the board.
  const runsWhileAway = mode === 'daily' || mode === 'archive';
  // An imported save starts the open game again, from what that save holds.
  const sessionKey = `${progress.importCount}:${mode}:${isDateMode ? date ?? '' : puzzle.id}`;
  const [state, setState] = useState<GameState>(() => createGameState(puzzle));
  const [sessionId, setSessionId] = useState(0);
  const [returnCount, setReturnCount] = useState(0);
  const [completionDurationMs, setCompletionDurationMs] = useState<number | null>(null);
  const [hintUsed, setHintUsed] = useState(false);
  const [campaignResult, setCampaignResult] = useState<CampaignStarResult | null>(null);
  const stateRef = useRef(state);
  /** When the player first opened the board, for games that run while they are away. */
  const startedAtRef = useRef<number | null>(null);
  /** Time played up to the last pause, then the moment the clock started again. */
  const playedMsRef = useRef(0);
  const runningSinceRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  /** False while another screen covers the game or the app is in the background. */
  const activeRef = useRef(true);
  const checkedReturnRef = useRef(0);
  /** The draft as this session last read or saved it. */
  const lastDraftRef = useRef<Pick<SavedDraft, 'grid' | 'elapsedMs'> | null>(null);
  const wonRef = useRef(false);
  const saveOnLeaveRef = useRef<() => void>(() => undefined);
  const hintUsedRef = useRef(false);
  const analysisCacheRef = useRef<{
    puzzle: PuzzleDefinition;
    grid: GameState['grid'];
    analysis: ReturnType<typeof analyzeGrid>;
  } | null>(null);
  const initializedSessionRef = useRef<string | null>(null);
  const completionRequestedRef = useRef(false);

  const analyzeAndCache = useCallback(
    (grid: GameState['grid']) => {
      const analysis = analyzeGrid(puzzle, grid);
      analysisCacheRef.current = { puzzle, grid, analysis };
      return analysis;
    },
    [puzzle],
  );

  const elapsedNow = useCallback(() => {
    const running =
      runningSinceRef.current === null ? 0 : monotonicNow() - runningSinceRef.current;
    const played = playedMsRef.current + running;
    // The phone's clock can be set back during a game: the time already played stands.
    const sinceStart = startedAtRef.current === null ? 0 : Date.now() - startedAtRef.current;
    return Math.max(0, Math.round(Math.max(played, sinceStart)));
  }, []);

  /** Sets the clock to `playedMs`, running unless the player is away. */
  const setClock = useCallback((playedMs: number, startedAtMs: number | null) => {
    startedAtRef.current = startedAtMs;
    playedMsRef.current = playedMs;
    runningSinceRef.current = activeRef.current ? monotonicNow() : null;
  }, []);

  const saveDraft = useCallback(
    (grid: GameState['grid']) => {
      const elapsedMs = elapsedNow();
      const untouched = isUntouchedGrid(puzzle, grid);
      const meta = { elapsedMs, ...(untouched ? { untouched } : {}) };
      lastDraftRef.current = { grid, elapsedMs };
      if (mode === 'campaign') {
        void progress.saveCampaignDraft(puzzle.id, grid, {
          ...meta,
          ...(hintUsedRef.current ? { hintUsed: true } : {}),
        });
      } else if (date && mode === 'daily') {
        const startedAtMs = startedAtRef.current ?? Date.now();
        void progress.saveDailyDraft(date, puzzle.id, grid, startedAtMs, meta);
      } else if (date && mode === 'archive') {
        const startedAtMs = startedAtRef.current ?? Date.now();
        void progress.saveArchiveDraft(date, puzzle.id, grid, startedAtMs, meta);
      } else if (date && mode === 'weekly') {
        void progress.saveWeeklyDraft(date, puzzle.id, grid, elapsedMs, untouched);
      } else if (mode === 'free') {
        void progress.saveFreeDraft(puzzle.id, grid, elapsedMs);
      } else if (mode === 'hell') {
        void progress.saveHellDraft(puzzle.id, grid, elapsedMs, untouched);
      }
    },
    [date, elapsedNow, mode, progress, puzzle],
  );

  useEffect(() => {
    if (progress.isLoading) {
      return;
    }

    const saved: (SavedDraft & { startedAtMs?: number }) | undefined =
      mode === 'campaign'
        ? progress.getCampaignDraft(puzzle.id)
        : mode === 'weekly' && date
          ? progress.getWeeklyDraft(date, puzzle.id)
          : mode === 'free'
            ? progress.getFreeDraft(puzzle.id)
            : mode === 'hell'
              ? progress.getHellDraft(puzzle.id)
              : mode === 'daily' && date
                ? progress.getDailyDraft(date, puzzle.id)
                : mode === 'archive' && date
                  ? progress.getArchiveDraft(date, puzzle.id)
                  : undefined;
    const alreadyWon = isAlreadyWon(progress.progress, mode, puzzle.id, date);
    // A replay that was only reset has not begun: its clock must not have run since then.
    const draft = runsWhileAway && alreadyWon && saved?.untouched ? undefined : saved;

    if (initializedSessionRef.current === sessionKey) {
      const returned = checkedReturnRef.current !== returnCount;
      checkedReturnRef.current = returnCount;
      if (!returned || completionRequestedRef.current) {
        return;
      }
      // Back on this screen: the same board may have been played on another one
      // meanwhile. This session must not write its older grid over it.
      const last = lastDraftRef.current;
      const playedElsewhere = draft
        ? !last || draft.elapsedMs !== last.elapsedMs || !gridsEqual(draft.grid, last.grid)
        : alreadyWon && !wonRef.current;
      if (!playedElsewhere) {
        return;
      }
    }

    const now = Date.now();
    const savedHintUsed = mode === 'campaign' && draft?.hintUsed === true;
    const hydrated = createGameState(puzzle, draft?.grid);
    stateRef.current = hydrated;
    setState(hydrated);
    setClock(draft?.elapsedMs ?? 0, runsWhileAway ? draft?.startedAtMs ?? now : null);
    setCompletionDurationMs(null);
    hintUsedRef.current = savedHintUsed;
    setHintUsed(savedHintUsed);
    setCampaignResult(null);
    setSessionId((id) => id + 1);
    initializedSessionRef.current = sessionKey;
    checkedReturnRef.current = returnCount;
    completionRequestedRef.current = false;
    wonRef.current = alreadyWon;
    lastDraftRef.current = draft ? { grid: draft.grid, elapsedMs: draft.elapsedMs } : null;

    if (runsWhileAway && !draft && !alreadyWon) {
      // Its time runs from now on, even if the player leaves before the first move.
      saveDraft(hydrated.grid);
    }
  }, [date, mode, progress, puzzle, returnCount, runsWhileAway, saveDraft, sessionKey, setClock]);

  // Leaving keeps the time spent since the last move.
  useEffect(() => {
    saveOnLeaveRef.current = () => {
      if (
        !isTimed ||
        runsWhileAway ||
        initializedSessionRef.current !== sessionKey ||
        completionRequestedRef.current
      ) {
        return;
      }
      const { grid } = stateRef.current;
      // Just looking at a new free board, or at a board already beaten, leaves no trace.
      if ((mode === 'free' || wonRef.current) && isUntouchedGrid(puzzle, grid)) {
        return;
      }
      saveDraft(grid);
    };
  }, [isTimed, mode, puzzle, runsWhileAway, saveDraft, sessionKey]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      if (activeRef.current) {
        saveOnLeaveRef.current();
      }
      mountedRef.current = false;
    };
  }, []);

  /** Told by the screen when the player leaves the board or comes back to it. */
  const setActive = useCallback((active: boolean) => {
    if (activeRef.current === active) {
      return;
    }
    if (active) {
      runningSinceRef.current = monotonicNow();
      setReturnCount((count) => count + 1);
    } else {
      saveOnLeaveRef.current();
      if (runningSinceRef.current !== null) {
        playedMsRef.current += monotonicNow() - runningSinceRef.current;
        runningSinceRef.current = null;
      }
    }
    activeRef.current = active;
  }, []);

  const recordCompletion = useCallback(() => {
    if (completionRequestedRef.current) {
      return;
    }
    completionRequestedRef.current = true;
    wonRef.current = true;
    if (!isTimed) {
      return;
    }
    const durationMs = elapsedNow();
    setCompletionDurationMs(durationMs);
    if (mode === 'campaign') {
      const result = computeCampaignStars(puzzle, durationMs, hintUsedRef.current);
      setCampaignResult(result);
      void progress.completeCampaign(puzzle.id, result.stars);
    } else if (date && mode === 'daily') {
      void progress.completeDaily(date, puzzle.id, durationMs);
    } else if (date && mode === 'archive') {
      void progress.completeArchive(date, puzzle.id, durationMs);
    } else if (date && mode === 'weekly') {
      void progress.completeWeekly(date, puzzle.id, durationMs);
    } else if (mode === 'free') {
      void progress.completeFree(puzzle.id);
    } else if (mode === 'hell') {
      void progress.completeHell(puzzle.id);
    }
  }, [date, elapsedNow, isTimed, mode, progress, puzzle]);

  const dispatch = useCallback(
    (action: GameAction) => {
      if (action.type === 'drawPath' && DEBUG_DRAG) {
        console.log(
          `[${new Date().toISOString()}] [TrainTrack drag] action reçue`,
          {
            ready: initializedSessionRef.current === sessionKey,
            selectedTool: stateRef.current.selectedTool,
            indices: action.indices,
          },
        );
      }
      // A closed screen can still be called, by a question it had left open.
      if (!mountedRef.current || initializedSessionRef.current !== sessionKey) {
        return;
      }

      const current = stateRef.current;
      const next = gameReducer(current, action, puzzle);
      if (action.type === 'drawPath' && DEBUG_DRAG) {
        console.log(
          `[${new Date().toISOString()}] [TrainTrack drag] résultat reducer`,
          {
            changed: next !== current,
            cells: action.indices.map((index) => ({
              index,
              before: current.grid[index],
              after: next.grid[index],
            })),
          },
        );
      }
      if (next === current) {
        return;
      }

      // Feedback goes out before the grid analysis so the click lands with the
      // haptic instead of trailing it.
      const { soundEnabled, vibrationEnabled } = progress.progress.settings;
      if (action.type === 'paintCell' || action.type === 'fillLine') {
        playLightHaptic(vibrationEnabled);
      }
      const effect = soundForAction(action, next);
      if (effect) {
        playSound(effect, soundEnabled);
      }

      const analysis = changesGrid(action)
        ? analyzeAndCache(next.grid)
        : undefined;
      if (analysis?.isSolved && !completionRequestedRef.current) {
        playSound('win', soundEnabled);
      }

      if (action.type === 'restart') {
        if (completionRequestedRef.current) {
          // The hint belongs to the game it was used in: that game was won, this is a new one.
          hintUsedRef.current = false;
          setHintUsed(false);
        }
        completionRequestedRef.current = false;
        if (isTimed) {
          setClock(0, runsWhileAway ? Date.now() : null);
          setCompletionDurationMs(null);
          setCampaignResult(null);
        }
      }

      stateRef.current = next;
      setState(next);

      if (!analysis) {
        return;
      }

      if (analysis.isSolved) {
        recordCompletion();
      } else if (!completionRequestedRef.current) {
        // Moves on a board already won, such as an undo, are not a game under way.
        saveDraft(next.grid);
      }
    },
    [
      analyzeAndCache,
      isTimed,
      progress,
      puzzle,
      recordCompletion,
      runsWhileAway,
      saveDraft,
      sessionKey,
      setClock,
      setState,
    ],
  );

  /**
   * A hint costs the campaign's no-hint star, even if the level is restarted
   * before it is won. Once it is won, a restart begins a new game.
   */
  const markHintUsed = useCallback(() => {
    if (
      mode !== 'campaign' ||
      hintUsedRef.current ||
      initializedSessionRef.current !== sessionKey ||
      completionRequestedRef.current
    ) {
      return;
    }
    hintUsedRef.current = true;
    setHintUsed(true);
    saveDraft(stateRef.current.grid);
  }, [mode, saveDraft, sessionKey]);

  const analysis = useMemo(() => {
    const cached = analysisCacheRef.current;
    if (cached?.puzzle === puzzle && cached.grid === state.grid) {
      return cached.analysis;
    }
    return analyzeGrid(puzzle, state.grid);
  }, [puzzle, state.grid]);

  useEffect(() => {
    if (
      initializedSessionRef.current !== sessionKey ||
      completionRequestedRef.current ||
      !analysis.isSolved
    ) {
      return;
    }
    recordCompletion();
  }, [analysis, recordCompletion, sessionKey]);

  return {
    state,
    analysis,
    dispatch,
    setActive,
    /** Changes each time a board is loaded, as opposed to restarted. */
    sessionId,
    /** Time counted so far, in milliseconds. */
    getElapsedMs: elapsedNow,
    completionDurationMs,
    hintUsed,
    markHintUsed,
    campaignResult,
    isReady: !progress.isLoading && initializedSessionRef.current === sessionKey,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    hasStorageError: progress.storageError,
  };
}
