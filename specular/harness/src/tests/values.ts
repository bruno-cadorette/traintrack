/** Turns real values into the numbers of instrumentation-spec.md, section 1.2 and 1.3. */
import { CAMPAIGN_PUZZLE_IDS } from '../../src/content/campaign';
import { countRewardedFreeSolves } from '../../src/content/freePlay';
import { parseHellPuzzleId } from '../../src/content/hell';
import { getPuzzleById } from '../../src/content/puzzles';
import { getAchievementRewards } from '../../src/game/achievements';
import { calendarDayNumber } from '../../src/game/daily';
import { analyzeGrid, isFixedCell, sameCell } from '../../src/game/rules';
import { Grid, PuzzleDefinition } from '../../src/game/types';
import { getEarnedTickets } from '../../src/game/wallet';
import { getWeekMonday } from '../../src/game/weekly';
import type { ProgressDocument, SavedDraft } from '../../src/storage/progressStorage';
import { solutionGrid } from '../routeSolution';

export type Mode = 'campaign' | 'daily' | 'archive' | 'weekly' | 'free' | 'hell';

export type ScenarioConfig = {
  modes: Mode[];
  levels: number;
  maxDay: number;
  day: number;
  gridMax: number;
  tickMs: number;
  cosmeticPrice: number;
};

/** Tables that give a real value its number; saved when the process is killed. */
export type Tables = {
  /** Local date that is day 1; a Monday. */
  baseDate: string;
  /** Time of the first launch: zero of the play clock. */
  t0: number;
  freeIds: Record<string, number>;
  playerIds: Record<string, number>;
  /** `date:startTickets` -> model tickets of the document the count started from. */
  dayStarts: Record<string, number>;
  /** `date:tickets` of the ticket history -> model tickets earned on that day. */
  histories: Record<string, number>;
  /** Fields of a submission -> its key record. */
  submissions: Record<string, KeyRecord>;
};

export type KeyRecord = { pid: number; name: string; day: number; total: number; dayT: number; rm: boolean };
export const NULL_KEY: KeyRecord = { pid: 0, name: '', day: 0, total: 0, dayT: 0, rm: false };
export type ServerRecord = { name: string; day: number; total: number; dayT: number; rev: number };
export const NO_RECORD: ServerRecord = { name: '', day: 0, total: 0, dayT: 0, rev: -1 };

type DraftRecord = { board: number; grid: number; clk: number; el: number; hint: boolean; u: boolean };
const NO_DRAFT: DraftRecord = { board: 0, grid: 0, clk: 0, el: 0, hint: false, u: false };

function fail(message: string): never {
  throw new Error(`specular: ${message}`);
}

export class Values {
  constructor(
    readonly config: ScenarioConfig,
    readonly tables: Tables,
  ) {}

  private has(mode: Mode): boolean {
    return this.config.modes.includes(mode);
  }

  /** Day number without the scenario's bounds: reminders are queued a week ahead. */
  anyDay(date: string): number {
    return 1 + calendarDayNumber(date) - calendarDayNumber(this.tables.baseDate);
  }

  day(date: string): number {
    const day = this.anyDay(date);
    return day >= 1 && day <= this.config.maxDay ? day : fail(`date ${date} is outside the scenario`);
  }

  week(week: string): number {
    const monday = getWeekMonday(week) ?? fail(`unknown week ${week}`);
    return 1 + (calendarDayNumber(monday) - calendarDayNumber(this.tables.baseDate)) / 7;
  }

  level(puzzleId: string): number {
    const level = CAMPAIGN_PUZZLE_IDS.indexOf(puzzleId) + 1;
    return level >= 1 && level <= this.config.levels ? level : fail(`level ${puzzleId} is outside the scenario`);
  }

  free(puzzleId: string): number {
    return this.tables.freeIds[puzzleId] ?? fail(`free board ${puzzleId} was never registered`);
  }

  board(mode: string, puzzleId: string, date?: string): number {
    switch (mode as Mode) {
      case 'campaign':
        return this.level(puzzleId);
      case 'daily':
      case 'archive':
        return this.day(date ?? '');
      case 'weekly':
        return this.week(date ?? '');
      case 'free':
        return this.free(puzzleId);
      case 'hell':
        return parseHellPuzzleId(puzzleId) ?? fail(`unknown hell board ${puzzleId}`);
    }
  }

  duration(ms: number): number {
    // Scenarios act right after a clock unit, so the nearest unit is the one meant.
    return Math.round(ms / this.config.tickMs);
  }

  instant(ms: number): number {
    return this.duration(ms - this.tables.t0);
  }

  /** Right cells among those the player fills, scaled to 0..gridMax; checked against the game's own verdict. */
  grid(puzzle: PuzzleDefinition, grid: Grid): number {
    const { right, total } = countRight(puzzle, grid);
    const value = Math.floor((this.config.gridMax * right) / total);
    if ((value === this.config.gridMax) !== analyzeGrid(puzzle, grid).isSolved) {
      fail(`grid of ${puzzle.id}: ${right}/${total} right cells disagree with isSolved`);
    }
    return value;
  }

  private draft(mode: Mode, draft: (SavedDraft & { date?: string; week?: string; startedAtMs?: number }) | null | undefined): DraftRecord {
    if (!draft) {
      return NO_DRAFT;
    }
    const puzzle = getPuzzleById(draft.puzzleId) ?? fail(`unknown board ${draft.puzzleId}`);
    return {
      board: this.board(mode, draft.puzzleId, draft.date ?? draft.week),
      grid: this.grid(puzzle, draft.grid),
      clk:
        mode === 'daily' || mode === 'archive'
          ? this.instant(draft.startedAtMs ?? fail('dated draft without a start'))
          : this.duration(draft.elapsedMs ?? 0),
      el: this.duration(draft.elapsedMs ?? 0),
      hint: draft.hintUsed === true,
      u: draft.untouched === true,
    };
  }

  modelTickets(document: ProgressDocument): number {
    return (
      getEarnedTickets(document) -
      getAchievementRewards(document) +
      (document.ownedCosmetics.length > 0 ? 20 : 0)
    );
  }

  /** startTicketDay began a day: its start, and the count of the day it replaced. */
  registerNewDay(from: ProgressDocument, to: ProgressDocument): void {
    const earned = this.modelTickets(from);
    const { date, startTickets } = to.ticketDay!;
    const before = from.ticketHistory[date];
    this.registerDayStart(date, startTickets, Math.max(0, earned - (before === undefined ? 0 : this.history(date, before))));
    const previous = from.ticketDay;
    if (previous) {
      this.tables.histories[`${previous.date}:${to.ticketHistory[previous.date]}`] = Math.max(0, earned - this.dayStart(previous));
    }
  }

  private history(date: string, tickets: number): number {
    return tickets === 0 ? 0 : (this.tables.histories[`${date}:${tickets}`] ?? fail(`tickets of ${date} were never registered`));
  }

  registerDayStart(date: string, startTickets: number, value: number): void {
    const entry = `${date}:${startTickets}`;
    if ((this.tables.dayStarts[entry] ?? value) !== value) {
      fail(`two different ticket day starts for ${entry}`);
    }
    this.tables.dayStarts[entry] = value;
  }

  private dayStart(ticketDay: NonNullable<ProgressDocument['ticketDay']>): number {
    const entry = `${ticketDay.date}:${ticketDay.startTickets}`;
    return this.tables.dayStarts[entry] ?? fail(`ticket day ${entry} was never registered`);
  }

  playerId(id: string | null): number {
    return id === null ? 0 : (this.tables.playerIds[id] ?? fail(`player id ${id} was never registered`));
  }

  /** Section 1.3. Content the scenario did not announce is an error, never dropped silently. */
  document(document: ProgressDocument) {
    const { config } = this;
    const draft: Record<string, DraftRecord> = {};
    const put = (mode: Mode, slot: string, saved: Parameters<Values['draft']>[1]) => {
      if (this.has(mode)) {
        draft[slot] = this.draft(mode, saved);
      } else if (saved) {
        fail(`a ${mode} draft in a scenario without that mode`);
      }
    };
    put('daily', 'daily', document.dailyDraft);
    put('archive', 'archive', document.archiveDraft);
    put('weekly', 'weekly', document.weeklyDraft);
    put('free', 'free', document.freeDraft);
    put('hell', 'hell', document.hellDraft);
    if (this.has('campaign')) {
      Object.keys(document.campaignDrafts).forEach((id) => this.level(id));
      for (let level = 1; level <= config.levels; level += 1) {
        draft[`camp${level}`] = this.draft('campaign', document.campaignDrafts[CAMPAIGN_PUZZLE_IDS[level - 1]!]);
      }
    } else if (Object.keys(document.campaignDrafts).length > 0) {
      fail('a campaign draft in a scenario without that mode');
    }

    const best: Record<string, number[]> = {};
    const putTimes = (mode: Mode, times: Record<string, number>, indexOf: (key: string) => number) => {
      if (!this.has(mode)) {
        if (Object.keys(times).length > 0) {
          fail(`a ${mode} time in a scenario without that mode`);
        }
        return;
      }
      const list = Array.from({ length: config.maxDay }, () => -1);
      for (const [key, durationMs] of Object.entries(times)) {
        list[indexOf(key) - 1] = this.duration(durationMs);
      }
      best[mode] = list;
    };
    putTimes(
      'daily',
      Object.fromEntries(Object.entries(document.dailyBestTimes).filter(([date]) => document.completedDaily[date])),
      (date) => this.day(date),
    );
    putTimes('archive', document.archiveBestTimes, (date) => this.day(date));
    putTimes('weekly', document.weeklyBestTimes, (week) => this.week(week));

    document.completedCampaignIds.forEach((id) => this.level(id));
    const freeN = Object.values(document.freeSolves).reduce((sum, count) => sum + count, 0);
    if (freeN !== countRewardedFreeSolves(document.freeSolves)) {
      fail('a small free board was counted');
    }
    return {
      draft,
      best,
      stars: Array.from({ length: config.levels }, (_, index) => {
        const id = CAMPAIGN_PUZZLE_IDS[index]!;
        return document.completedCampaignIds.includes(id) ? (document.campaignStars[id] ?? 1) : 0;
      }),
      hell: document.hellCleared,
      freeN,
      freeLast: document.freeLastSolvedId === null ? 0 : this.free(document.freeLastSolvedId),
      freeSet: document.freeSolvedIds.map((id) => this.free(id)),
      shop: document.ownedCosmetics.length,
      pref: document.settings.soundEnabled ? 0 : 1,
      name: document.settings.playerName,
      remOn: document.settings.reminderEnabled,
      remHour: document.settings.reminderHour,
      tday: document.ticketDay
        ? { date: this.day(document.ticketDay.date), start: this.dayStart(document.ticketDay) }
        : { date: 0, start: 0 },
      hist: Object.entries(document.ticketHistory).reduce(
        (list, [date, tickets]) => {
          list[this.day(date) - 1] = this.history(date, tickets);
          return list;
        },
        Array.from({ length: config.maxDay }, () => 0),
      ),
      pid: this.playerId(document.playerId),
      rmv: document.leaderboardRemoval,
    };
  }

  /** The key string LeaderboardSync built, in model tickets; `document` is the one it was built from. */
  registerSubmission(key: string, document: ProgressDocument): KeyRecord {
    const message = JSON.parse(key) as Message;
    if ('removedPlayerId' in message) {
      return { ...NULL_KEY, pid: this.playerId(message.removedPlayerId), rm: true };
    }
    const submission = message.score;
    const rewards = getAchievementRewards(document) - (document.ownedCosmetics.length > 0 ? 20 : 0);
    const total = submission.tickets - rewards;
    const started = document.ticketDay?.date === submission.day ? document.ticketDay : null;
    const expected = started ? Math.max(0, submission.tickets - started.startTickets) : 0;
    if (submission.dayTickets !== expected) {
      fail(`dayTickets ${submission.dayTickets} does not follow from ticketDay (${expected})`);
    }
    const record: KeyRecord = {
      pid: this.playerId(submission.playerId),
      name: submission.name,
      day: this.day(submission.day),
      total,
      dayT: started ? Math.max(0, total - this.dayStart(started)) : 0,
      rm: false,
    };
    this.tables.submissions[submissionFields(submission.playerId.slice(0, 15), submission)] = record;
    return record;
  }

  submission(recordId: string, fields: Omit<Submission, 'playerId'>): KeyRecord {
    const entry = submissionFields(recordId, fields);
    return this.tables.submissions[entry] ?? fail(`unknown submission ${entry}`);
  }

  key(key: string | null): KeyRecord {
    if (key === null) {
      return NULL_KEY;
    }
    const message = JSON.parse(key) as Message;
    if ('removedPlayerId' in message) {
      return { ...NULL_KEY, pid: this.playerId(message.removedPlayerId), rm: true };
    }
    return this.submission(message.score.playerId.slice(0, 15), message.score);
  }

  /** A record as the server holds it, or a request body with its revision. */
  record(recordId: string, fields: (Omit<Submission, 'playerId'> & { rev?: number }) | null): ServerRecord {
    if (!fields) {
      return NO_RECORD;
    }
    const rev = fields.rev ?? 0;
    if (fields.name === '-') {
      // An emptied record keeps its day; a request that empties one does not name it.
      return { name: '-', day: fields.day === undefined ? 0 : this.day(fields.day), total: 0, dayT: 0, rev };
    }
    const { name, day, total, dayT } = this.submission(recordId, fields);
    return { name, day, total, dayT, rev };
  }

  /** The number of a player from the id of its record. */
  recordOwner(recordId: string): number {
    const id = Object.keys(this.tables.playerIds).find((playerId) => playerId.startsWith(recordId));
    return this.playerId(id ?? fail(`record ${recordId} belongs to nobody`));
  }
}

export type Message = { score: Submission } | { removedPlayerId: string };
export type Submission = {
  playerId: string;
  name: string;
  day: string;
  stars: number;
  levels: number;
  tickets: number;
  dayTickets: number;
};

function submissionFields(recordId: string, fields: Omit<Submission, 'playerId'>): string {
  const { name, day, stars, levels, tickets, dayTickets } = fields;
  return JSON.stringify([recordId, name, day, stars, levels, tickets, dayTickets]);
}

/** Cells the player fills on the reference route, in route order. */
export function routeCells(puzzle: PuzzleDefinition): number[] {
  const cells = (puzzle.solution ?? fail(`${puzzle.id} has no route`)).map(
    ({ row, column }) => row * puzzle.columns + column,
  );
  return cells.filter((cell) => !isFixedCell(puzzle, cell));
}

export function countRight(puzzle: PuzzleDefinition, grid: Grid): { right: number; total: number } {
  const solution = solutionGrid(puzzle, puzzle.solution!);
  const cells = routeCells(puzzle);
  return { right: cells.filter((cell) => sameCell(grid[cell]!, solution[cell]!)).length, total: cells.length };
}
