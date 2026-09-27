import {
  countRewardedFreeSolves,
  freePlayScenery,
  generateFreePuzzleWithRoute,
  getFreePuzzleId,
  newFreePlaySeed,
  newFreePuzzleId,
  parseFreePuzzleId,
} from '../../src/content/freePlay';
import { getPuzzleById } from '../../src/content/puzzles';
import { analyzeGrid, validatePuzzleDefinition } from '../../src/game/rules';
import { Terrain } from '../../src/game/types';
import { solutionGrid } from '../routeSolution';

describe('free play ids', () => {
  it('writes the settings and seed into the id and reads them back', () => {
    const id = getFreePuzzleId({ size: 6, terrains: ['ice', 'obstacle'] }, 'k3f9a2');

    expect(id).toBe('free-6x6-ti-k3f9a2');
    expect(parseFreePuzzleId(id)).toEqual({
      size: 6,
      terrains: ['obstacle', 'ice'],
      seed: 'k3f9a2',
    });
    expect(getFreePuzzleId({ size: 4, terrains: [] }, 'abc')).toBe('free-4x4-n-abc');
    expect(parseFreePuzzleId('free-4x4-n-abc')).toEqual({ size: 4, terrains: [], seed: 'abc' });
  });

  it('never puts a bridge on a board too small for one', () => {
    expect(getFreePuzzleId({ size: 4, terrains: ['bridge'] }, 'abc')).toBe('free-4x4-n-abc');
    expect(parseFreePuzzleId('free-4x4-b-abc')).toBeUndefined();
    expect(parseFreePuzzleId('free-5x5-b-abc')?.terrains).toEqual(['bridge']);
  });

  it('rejects ids it would not write', () => {
    for (const id of [
      'free-3x3-n-abc',
      'free-10x10-n-abc',
      'free-6x7-n-abc',
      'free-6x6-st-abc',
      'free-6x6-tt-abc',
      'free-6x6-x-abc',
      'free-6x6-nt-abc',
      'free-6x6-t-',
      'free-6x6-t-ABC',
    ]) {
      expect(parseFreePuzzleId(id)).toBeUndefined();
      expect(getPuzzleById(id)).toBeUndefined();
    }
    expect(parseFreePuzzleId('daily-2026-09-27')).toBeUndefined();
    expect(parseFreePuzzleId('weekly-2026-W39')).toBeUndefined();
  });

  it('draws short lowercase seeds', () => {
    expect(newFreePlaySeed(() => 0)).toBe('000000');
    expect(newFreePlaySeed(() => 0.999999999)).toMatch(/^[a-z0-9]{6}$/);
    const ids = new Set(Array.from({ length: 20 }, () => newFreePuzzleId({ size: 5, terrains: [] })));
    expect(ids.size).toBeGreaterThan(1);
  });
});

describe('free play boards', () => {
  const groundSets: Terrain[][] = [
    [],
    ['obstacle'],
    ['station'],
    ['ice'],
    ['bridge'],
    ['obstacle', 'station', 'ice', 'bridge'],
  ];

  it('rebuilds the same board from the same id', () => {
    const id = 'free-7x7-tsi-seed01';
    const first = generateFreePuzzleWithRoute(id)!.puzzle;

    expect(generateFreePuzzleWithRoute(id)!.puzzle).toEqual(first);
    expect(getPuzzleById(id)).toEqual(first);
    expect(generateFreePuzzleWithRoute('free-7x7-tsi-seed02')!.puzzle).not.toEqual(first);
  });

  it('generates valid, solvable boards of every size with the grounds asked for', () => {
    for (let size = 4; size <= 9; size += 1) {
      for (const terrains of groundSets) {
        const id = getFreePuzzleId({ size, terrains }, `s${size}${terrains.length}`);
        const parsed = parseFreePuzzleId(id)!;
        const { puzzle, route } = generateFreePuzzleWithRoute(id)!;

        expect([puzzle.rows, puzzle.columns]).toEqual([size, size]);
        expect(validatePuzzleDefinition(puzzle).errors).toEqual([]);
        expect(analyzeGrid(puzzle, solutionGrid(puzzle, route)).isSolved).toBe(true);
        expect(Boolean(puzzle.obstacles?.length)).toBe(parsed.terrains.includes('obstacle'));
        expect(Boolean(puzzle.stations?.length)).toBe(parsed.terrains.includes('station'));
        expect(Boolean(puzzle.ice?.length)).toBe(parsed.terrains.includes('ice'));
        expect(Boolean(puzzle.bridges?.length)).toBe(parsed.terrains.includes('bridge'));
      }
    }
  });

  it('dresses a board in the scenery of one of its grounds', () => {
    expect(freePlayScenery({ size: 6, terrains: [], seed: 'abc' })).toBeNull();
    expect(freePlayScenery({ size: 6, terrains: ['ice'], seed: 'abc' })).toBe('ice');
    expect(['obstacle', 'bridge']).toContain(
      freePlayScenery({ size: 6, terrains: ['obstacle', 'bridge'], seed: 'xyz' }),
    );
  });

  it('pays tickets only for boards of 6×6 and larger', () => {
    expect(countRewardedFreeSolves({ '4x4': 10, '5x5': 3, '6x6': 2, '9x9': 1 })).toBe(3);
    expect(countRewardedFreeSolves({})).toBe(0);
  });
});
