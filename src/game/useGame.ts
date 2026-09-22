import { useCallback, useEffect, useReducer, useRef } from 'react';

import { useProgress } from '../state/ProgressProvider';
import { analyzeGrid } from './rules';
import { createGameState, gameReducer } from './reducer';
import { GameAction, GameState, PuzzleDefinition } from './types';

export type GameMode = 'campaign' | 'daily';

export type UseGameOptions = {
  mode: GameMode;
  puzzle: PuzzleDefinition;
  date?: string;
};

function changesGrid(action: GameAction): boolean {
  return (
    action.type === 'paintCell' ||
    action.type === 'setCell' ||
    action.type === 'undo' ||
    action.type === 'redo' ||
    action.type === 'restart'
  );
}

export function useGame({ mode, puzzle, date }: UseGameOptions) {
  const progress = useProgress();
  const sessionKey = `${mode}:${mode === 'daily' ? date ?? '' : puzzle.id}`;
  const initialStateRef = useRef<GameState>(createGameState(puzzle));
  const [state, rawDispatch] = useReducer(
    (current: GameState, action: GameAction) =>
      gameReducer(current, action, puzzle),
    initialStateRef.current,
  );
  const stateRef = useRef(state);
  const initializedSessionRef = useRef<string | null>(null);
  const completionRequestedRef = useRef(false);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    if (progress.isLoading || initializedSessionRef.current === sessionKey) {
      return;
    }

    const savedDraft =
      mode === 'campaign'
        ? progress.getCampaignDraft(puzzle.id)
        : date
          ? progress.getDailyDraft(date, puzzle.id)
          : undefined;
    const hydrated = createGameState(puzzle, savedDraft?.grid);
    stateRef.current = hydrated;
    rawDispatch({ type: 'hydrate', grid: hydrated.grid });
    initializedSessionRef.current = sessionKey;
    completionRequestedRef.current = false;

    if (mode === 'daily' && date) {
      void progress.prepareDailySession(date, puzzle.id);
    }
  }, [date, mode, progress, puzzle, rawDispatch, sessionKey]);

  const dispatch = useCallback(
    (action: GameAction) => {
      if (initializedSessionRef.current !== sessionKey) {
        return;
      }

      const current = stateRef.current;
      const next = gameReducer(current, action, puzzle);
      if (next === current) {
        return;
      }

      stateRef.current = next;
      rawDispatch(action);

      if (!changesGrid(action)) {
        return;
      }

      const analysis = analyzeGrid(puzzle, next.grid);
      if (analysis.isSolved) {
        if (!completionRequestedRef.current) {
          completionRequestedRef.current = true;
          if (mode === 'campaign') {
            void progress.completeCampaign(puzzle.id);
          } else if (date) {
            void progress.completeDaily(date, puzzle.id);
          }
        }
      } else if (mode === 'campaign') {
        void progress.saveCampaignDraft(puzzle.id, next.grid);
      } else if (date) {
        void progress.saveDailyDraft(date, puzzle.id, next.grid);
      }
    },
    [date, mode, progress, puzzle, rawDispatch, sessionKey],
  );

  useEffect(() => {
    if (
      initializedSessionRef.current !== sessionKey ||
      completionRequestedRef.current
    ) {
      return;
    }
    if (!analyzeGrid(puzzle, state.grid).isSolved) {
      return;
    }

    completionRequestedRef.current = true;
    if (mode === 'campaign') {
      void progress.completeCampaign(puzzle.id);
    } else if (date) {
      void progress.completeDaily(date, puzzle.id);
    }
  }, [date, mode, progress, puzzle, sessionKey, state]);

  const analysis = analyzeGrid(puzzle, state.grid);
  return {
    state,
    analysis,
    dispatch,
    isReady: !progress.isLoading && initializedSessionRef.current === sessionKey,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    hasStorageError: progress.storageError,
  };
}
