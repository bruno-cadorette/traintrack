import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useProgress } from '../state/ProgressProvider';
import { DEBUG_DRAG } from './debug';
import { playLightHaptic } from './haptics';
import { analyzeGrid } from './rules';
import { createGameState, gameReducer } from './reducer';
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
    case 'cycleRailShape':
    case 'undo':
    case 'redo':
      return 'tap';
    case 'restart':
      return 'erase';
    default:
      return null;
  }
}

export function useGame({ mode, puzzle, date }: UseGameOptions) {
  const progress = useProgress();
  const isDateMode = mode === 'daily' || mode === 'archive' || mode === 'weekly';
  const isTimed = mode !== 'tutorial';
  const sessionKey = `${mode}:${isDateMode ? date ?? '' : puzzle.id}`;
  const [state, setState] = useState<GameState>(() => createGameState(puzzle));
  const [startedAtMs, setStartedAtMs] = useState<number | null>(null);
  const [completionDurationMs, setCompletionDurationMs] = useState<number | null>(null);
  const [hintUsed, setHintUsed] = useState(false);
  const [campaignResult, setCampaignResult] = useState<CampaignStarResult | null>(null);
  const stateRef = useRef(state);
  // For the campaign this is a virtual start: now minus the play time already saved.
  const startedAtRef = useRef<number | null>(null);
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

  useEffect(() => {
    if (progress.isLoading || initializedSessionRef.current === sessionKey) {
      return;
    }

    const now = Date.now();
    let savedGrid: GameState['grid'] | undefined;
    let sessionStartedAtMs: number | null = null;
    let savedHintUsed = false;
    if (mode === 'campaign') {
      const draft = progress.getCampaignDraft(puzzle.id);
      savedGrid = draft?.grid;
      sessionStartedAtMs = now - (draft?.elapsedMs ?? 0);
      savedHintUsed = draft?.hintUsed === true;
    } else if (mode === 'weekly' && date) {
      // Left for days, a weekly board counts only the time actually spent on it.
      const draft = progress.getWeeklyDraft(date, puzzle.id);
      savedGrid = draft?.grid;
      sessionStartedAtMs = now - (draft?.elapsedMs ?? 0);
    } else if (mode === 'free') {
      const draft = progress.getFreeDraft(puzzle.id);
      savedGrid = draft?.grid;
      sessionStartedAtMs = now - (draft?.elapsedMs ?? 0);
    } else if (mode === 'hell') {
      const draft = progress.getHellDraft(puzzle.id);
      savedGrid = draft?.grid;
      sessionStartedAtMs = now - (draft?.elapsedMs ?? 0);
    } else if (isDateMode && date) {
      const draft =
        mode === 'daily'
          ? progress.getDailyDraft(date, puzzle.id)
          : progress.getArchiveDraft(date, puzzle.id);
      savedGrid = draft?.grid;
      sessionStartedAtMs = draft?.startedAtMs ?? now;
    }
    const hydrated = createGameState(puzzle, savedGrid);
    stateRef.current = hydrated;
    setState(hydrated);
    startedAtRef.current = sessionStartedAtMs;
    setStartedAtMs(sessionStartedAtMs);
    setCompletionDurationMs(null);
    hintUsedRef.current = savedHintUsed;
    setHintUsed(savedHintUsed);
    setCampaignResult(null);
    initializedSessionRef.current = sessionKey;
    completionRequestedRef.current = false;

    if (mode === 'daily' && date) {
      void progress.prepareDailySession(date, puzzle.id);
    }
  }, [date, isDateMode, mode, progress, puzzle, sessionKey, setState]);

  const elapsedNow = useCallback(() => {
    const now = Date.now();
    return Math.max(0, now - (startedAtRef.current ?? now));
  }, []);

  const saveDraft = useCallback(
    (grid: GameState['grid']) => {
      if (mode === 'campaign') {
        void progress.saveCampaignDraft(puzzle.id, grid, {
          elapsedMs: elapsedNow(),
          ...(hintUsedRef.current ? { hintUsed: true } : {}),
        });
      } else if (date && mode === 'daily') {
        void progress.saveDailyDraft(date, puzzle.id, grid, startedAtRef.current ?? Date.now());
      } else if (date && mode === 'archive') {
        void progress.saveArchiveDraft(date, puzzle.id, grid, startedAtRef.current ?? Date.now());
      } else if (date && mode === 'weekly') {
        void progress.saveWeeklyDraft(date, puzzle.id, grid, elapsedNow());
      } else if (mode === 'free') {
        void progress.saveFreeDraft(puzzle.id, grid, elapsedNow());
      } else if (mode === 'hell') {
        void progress.saveHellDraft(puzzle.id, grid, elapsedNow());
      }
    },
    [date, elapsedNow, mode, progress, puzzle.id],
  );

  const recordCompletion = useCallback(() => {
    if (completionRequestedRef.current) {
      return;
    }
    completionRequestedRef.current = true;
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
      if (initializedSessionRef.current !== sessionKey) {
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
        completionRequestedRef.current = false;
        if (isTimed) {
          const restartedAtMs = Date.now();
          startedAtRef.current = restartedAtMs;
          setStartedAtMs(restartedAtMs);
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
      } else {
        saveDraft(next.grid);
      }
    },
    [
      analyzeAndCache,
      isTimed,
      progress,
      puzzle,
      recordCompletion,
      saveDraft,
      sessionKey,
      setState,
    ],
  );

  /** A hint costs the campaign's no-hint star, even if the level is restarted. */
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
    startedAtMs,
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
