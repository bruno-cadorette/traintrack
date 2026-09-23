import { getPuzzleById } from './puzzles';

export const CURRENTLY_GENERATED_CAMPAIGN_PUZZLE_IDS = [
  'yard-05',
  'yard-06',
  'yard-07',
  'yard-08',
  'yard-09',
  'station-05',
  'station-06',
  'station-07',
  'station-08',
  'station-09',
  'switch-05',
  'switch-06',
  'bridge-05',
  'bridge-06',
  'junction-01',
  'junction-02',
  'walk-01',
  'walk-02',
  'walk-03',
  'walk-04',
  'walk-05',
  'walk-06',
  'walk-07',
  'walk-08',
  'walk-09',
  'walk-10',
  'walk-11',
] as const;

export const CAMPAIGN_PUZZLE_IDS = [
  'yard-01',
  'switch-02',
  'bridge-03',
  'station-04',
  ...CURRENTLY_GENERATED_CAMPAIGN_PUZZLE_IDS,
] as const;

export function getCampaignPuzzles() {
  return CAMPAIGN_PUZZLE_IDS.map((id) => getPuzzleById(id)).filter(
    (puzzle) => puzzle !== undefined,
  );
}

export function getNextCampaignPuzzleId(currentId: string): string | undefined {
  const index = CAMPAIGN_PUZZLE_IDS.indexOf(currentId as (typeof CAMPAIGN_PUZZLE_IDS)[number]);
  return index >= 0 ? CAMPAIGN_PUZZLE_IDS[index + 1] : undefined;
}
