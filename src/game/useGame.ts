import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useProgress } from '../state/ProgressProvider';
import { DEBUG_DRAG } from './debug';
import { playLightHaptic } from './haptics';
import { analyzeGrid } from './rules';
import { createGameState, gameReducer } from './reducer';
import { SoundEffect, playSound } from './sounds';
import { CellState, GameAction, GameState, PuzzleDefinition } from './types';

/** Tutorial boards are played like the others but never saved or recorded. */
export type GameMode = 'campaign' | 'daily' | 'tutorial';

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

function getCompletionDurationMs(startedAtMs: number | null): number {
  const completedAtMs = Date.now();
  return Math.max(0, completedAtMs - (startedAtMs ?? completedAtMs));
}

export function useGame({ mode, puzzle, date }: UseGameOptions) {
  const progress = useProgress();
  const sessionKey = `${mode}:${mode === 'daily' ? date ?? '' : puzzle.id}`;
  const [state, setState] = useState<GameState>(() => createGameState(puzzle));
  const [dailyStartedAtMs, setDailyStartedAtMs] = useState<number | null>(null);
  const [dailyCompletionDurationMs, setDailyCompletionDurationMs] =
    useState<number | null>(null);
  const stateRef = useRef(state);
  const dailyStartedAtRef = useRef<number | null>(null);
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

    const dailyDraft =
      mode === 'daily' && date
        ? progress.getDailyDraft(date, puzzle.id)
        : undefined;
    const savedDraft =
      mode === 'campaign'
        ? progress.getCampaignDraft(puzzle.id)
        : dailyDraft;
    const startedAtMs =
      mode === 'daily' ? dailyDraft?.startedAtMs ?? Date.now() : null;
    const hydrated = createGameState(puzzle, savedDraft?.grid);
    stateRef.current = hydrated;
    setState(hydrated);
    dailyStartedAtRef.current = startedAtMs;
    setDailyStartedAtMs(startedAtMs);
    setDailyCompletionDurationMs(null);
    initializedSessionRef.current = sessionKey;
    completionRequestedRef.current = false;

    if (mode === 'daily' && date) {
      void progress.prepareDailySession(date, puzzle.id);
    }
  }, [date, mode, progress, puzzle, sessionKey, setState]);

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
      if (action.type === 'paintCell') {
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
        if (mode === 'daily') {
          const restartedAtMs = Date.now();
          dailyStartedAtRef.current = restartedAtMs;
          setDailyStartedAtMs(restartedAtMs);
          setDailyCompletionDurationMs(null);
        }
      }

      stateRef.current = next;
      setState(next);

      if (!analysis) {
        return;
      }

      if (analysis.isSolved) {
        if (!completionRequestedRef.current) {
          completionRequestedRef.current = true;
          if (mode === 'campaign') {
            void progress.completeCampaign(puzzle.id);
          } else if (date) {
            const durationMs = getCompletionDurationMs(
              dailyStartedAtRef.current,
            );
            setDailyCompletionDurationMs(durationMs);
            void progress.completeDaily(
              date,
              puzzle.id,
              durationMs,
            );
          }
        }
      } else if (mode === 'campaign') {
        void progress.saveCampaignDraft(puzzle.id, next.grid);
      } else if (date) {
        void progress.saveDailyDraft(
          date,
          puzzle.id,
          next.grid,
          dailyStartedAtRef.current ?? Date.now(),
        );
      }
    },
    [
      analyzeAndCache,
      date,
      mode,
      progress,
      puzzle,
      sessionKey,
      setDailyCompletionDurationMs,
      setDailyStartedAtMs,
      setState,
    ],
  );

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
      completionRequestedRef.current
    ) {
      return;
    }
    if (!analysis.isSolved) {
      return;
    }

    completionRequestedRef.current = true;
    if (mode === 'campaign') {
      void progress.completeCampaign(puzzle.id);
    } else if (date) {
      const durationMs = getCompletionDurationMs(dailyStartedAtRef.current);
      setDailyCompletionDurationMs(durationMs);
      void progress.completeDaily(
        date,
        puzzle.id,
        durationMs,
      );
    }
  }, [
    analysis,
    date,
    mode,
    progress,
    puzzle,
    sessionKey,
    setDailyCompletionDurationMs,
  ]);

  return {
    state,
    analysis,
    dispatch,
    dailyStartedAtMs,
    dailyCompletionDurationMs,
    isReady: !progress.isLoading && initializedSessionRef.current === sessionKey,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    hasStorageError: progress.storageError,
  };
}
