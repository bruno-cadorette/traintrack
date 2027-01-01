import type { TranslationKey } from '../app/locale';

/** Colours of the steam train, shared by every drawing of it (menu, map, puzzle). */
export type TrainLivery = {
  body: string;
  bodyDark: string;
  trim: string;
  iron: string;
  tender: string;
  tenderDark: string;
  window: string;
};

/** Colours of the rails and wooden sleepers laid on the puzzle board. */
export type RailLivery = {
  rail: string;
  railShine: string;
  railOutline: string;
  sleeper: string;
  sleeperOutline: string;
  sleeperShadow: string;
  sleeperHighlight: string;
  sleeperGrain: string;
};

type CosmeticBase = {
  id: string;
  nameKey: TranslationKey;
  /** Price in tickets; free items are owned from the start. */
  price: number;
};

/** Shape of the locomotive; the paint (TrainLivery) colours whichever is chosen. */
export type TrainModel = 'steam' | 'diesel' | 'electric' | 'bullet';

/** What the locomotive leaves behind it as it runs. */
export type SmokeStyle = 'classic' | 'sparkle' | 'hearts' | 'bubbles' | 'rainbow';

export type TrainCosmetic = CosmeticBase & { kind: 'train'; livery: TrainLivery };
export type RailCosmetic = CosmeticBase & { kind: 'rail'; livery: RailLivery };
export type ModelCosmetic = CosmeticBase & { kind: 'model'; model: TrainModel };
export type SmokeCosmetic = CosmeticBase & { kind: 'smoke'; smoke: SmokeStyle };
export type Cosmetic = TrainCosmetic | RailCosmetic | ModelCosmetic | SmokeCosmetic;
export type CosmeticKind = Cosmetic['kind'];

export const DEFAULT_TRAIN_ID = 'train-classic';
export const DEFAULT_RAIL_ID = 'rail-steel';
export const DEFAULT_MODEL_ID = 'model-steam';
export const DEFAULT_SMOKE_ID = 'smoke-classic';

export const TRAINS: readonly TrainCosmetic[] = [
  {
    id: DEFAULT_TRAIN_ID,
    kind: 'train',
    nameKey: 'trainClassic',
    price: 0,
    livery: {
      body: '#C9403A',
      bodyDark: '#9A2D29',
      trim: '#E0AE4A',
      iron: '#2B333D',
      tender: '#3D6C93',
      tenderDark: '#2B4F6E',
      window: '#CFE3EC',
    },
  },
  {
    id: 'train-forest',
    kind: 'train',
    nameKey: 'trainForest',
    price: 150,
    livery: {
      body: '#2E9E5B',
      bodyDark: '#1F7040',
      trim: '#F2C14E',
      iron: '#2B2D42',
      tender: '#8A5A33',
      tenderDark: '#6B4226',
      window: '#D8F5E3',
    },
  },
  {
    id: 'train-ocean',
    kind: 'train',
    nameKey: 'trainOcean',
    price: 250,
    livery: {
      body: '#2F80ED',
      bodyDark: '#1B5BB5',
      trim: '#F4F7FB',
      iron: '#22303F',
      tender: '#F2994A',
      tenderDark: '#C9702A',
      window: '#CFF2FF',
    },
  },
  {
    id: 'train-candy',
    kind: 'train',
    nameKey: 'trainCandy',
    price: 350,
    livery: {
      body: '#FF7EB6',
      bodyDark: '#D9508F',
      trim: '#FFE66D',
      iron: '#5B3A6E',
      tender: '#7ED6DF',
      tenderDark: '#4FB3BF',
      window: '#FFFFFF',
    },
  },
  {
    id: 'train-midnight',
    kind: 'train',
    nameKey: 'trainMidnight',
    price: 500,
    livery: {
      body: '#3D3A8C',
      bodyDark: '#26235F',
      trim: '#C9D2DC',
      iron: '#1B1B2A',
      tender: '#6C63C7',
      tenderDark: '#4B43A0',
      window: '#FFE9A8',
    },
  },
  {
    id: 'train-gold',
    kind: 'train',
    nameKey: 'trainGold',
    price: 1000,
    livery: {
      body: '#F2B705',
      bodyDark: '#C98A00',
      trim: '#FFF1B8',
      iron: '#3A3226',
      tender: '#D99A00',
      tenderDark: '#A87400',
      window: '#FFF8DC',
    },
  },
];

export const RAILS: readonly RailCosmetic[] = [
  {
    id: DEFAULT_RAIL_ID,
    kind: 'rail',
    nameKey: 'railSteel',
    price: 0,
    livery: {
      rail: '#7B8896',
      railShine: '#E6EBF0',
      railOutline: '#3C4A56',
      sleeper: '#B08561',
      sleeperOutline: '#7A5A41',
      sleeperShadow: '#8A6A50',
      sleeperHighlight: '#CBA888',
      sleeperGrain: '#967052',
    },
  },
  {
    id: 'rail-copper',
    kind: 'rail',
    nameKey: 'railCopper',
    price: 120,
    livery: {
      rail: '#C8743E',
      railShine: '#FFD2A8',
      railOutline: '#5E3218',
      sleeper: '#8C6A4F',
      sleeperOutline: '#4F3A2A',
      sleeperShadow: '#5E4634',
      sleeperHighlight: '#B89272',
      sleeperGrain: '#6E5340',
    },
  },
  {
    id: 'rail-birch',
    kind: 'rail',
    nameKey: 'railBirch',
    price: 200,
    livery: {
      rail: '#4E5A66',
      railShine: '#B8C4CF',
      railOutline: '#1F2830',
      sleeper: '#E8D7B5',
      sleeperOutline: '#9C8663',
      sleeperShadow: '#B7A27F',
      sleeperHighlight: '#FFF6E0',
      sleeperGrain: '#C9B48C',
    },
  },
  {
    id: 'rail-candy',
    kind: 'rail',
    nameKey: 'railCandy',
    price: 300,
    livery: {
      rail: '#E63946',
      railShine: '#FFFFFF',
      railOutline: '#7A1820',
      sleeper: '#FFF3F0',
      sleeperOutline: '#D98C95',
      sleeperShadow: '#E8B8BE',
      sleeperHighlight: '#FFFFFF',
      sleeperGrain: '#F4C7CC',
    },
  },
  {
    id: 'rail-neon',
    kind: 'rail',
    nameKey: 'railNeon',
    price: 400,
    livery: {
      rail: '#22D3EE',
      railShine: '#E0FBFF',
      railOutline: '#0E4F66',
      sleeper: '#3A3F5C',
      sleeperOutline: '#1B1E30',
      sleeperShadow: '#262A40',
      sleeperHighlight: '#5C6389',
      sleeperGrain: '#2E3350',
    },
  },
  {
    id: 'rail-gold',
    kind: 'rail',
    nameKey: 'railGold',
    price: 800,
    livery: {
      rail: '#F2B705',
      railShine: '#FFF6C9',
      railOutline: '#7A5600',
      sleeper: '#6B3E2E',
      sleeperOutline: '#3F2219',
      sleeperShadow: '#4A2A1F',
      sleeperHighlight: '#9A614A',
      sleeperGrain: '#55301F',
    },
  },
];

export const MODELS: readonly ModelCosmetic[] = [
  { id: DEFAULT_MODEL_ID, kind: 'model', nameKey: 'modelSteam', price: 0, model: 'steam' },
  { id: 'model-diesel', kind: 'model', nameKey: 'modelDiesel', price: 400, model: 'diesel' },
  { id: 'model-electric', kind: 'model', nameKey: 'modelElectric', price: 650, model: 'electric' },
  { id: 'model-bullet', kind: 'model', nameKey: 'modelBullet', price: 900, model: 'bullet' },
];

export const SMOKES: readonly SmokeCosmetic[] = [
  { id: DEFAULT_SMOKE_ID, kind: 'smoke', nameKey: 'smokeClassic', price: 0, smoke: 'classic' },
  { id: 'smoke-sparkle', kind: 'smoke', nameKey: 'smokeSparkle', price: 200, smoke: 'sparkle' },
  { id: 'smoke-hearts', kind: 'smoke', nameKey: 'smokeHearts', price: 250, smoke: 'hearts' },
  { id: 'smoke-bubbles', kind: 'smoke', nameKey: 'smokeBubbles', price: 250, smoke: 'bubbles' },
  { id: 'smoke-rainbow', kind: 'smoke', nameKey: 'smokeRainbow', price: 450, smoke: 'rainbow' },
];

export const DEFAULT_TRAIN_LIVERY = TRAINS[0]!.livery;
export const DEFAULT_RAIL_LIVERY = RAILS[0]!.livery;

/** Every shop item of a kind, in the order the shop lists them. */
export const CATALOG: Record<CosmeticKind, readonly Cosmetic[]> = {
  model: MODELS,
  train: TRAINS,
  rail: RAILS,
  smoke: SMOKES,
};

const COSMETICS_BY_ID = new Map<string, Cosmetic>(
  [...MODELS, ...TRAINS, ...RAILS, ...SMOKES].map((item) => [item.id, item]),
);

export function getCosmetic(id: string): Cosmetic | undefined {
  return COSMETICS_BY_ID.get(id);
}

export function isCosmeticOwned(id: string, ownedIds: readonly string[]): boolean {
  const item = getCosmetic(id);
  return item !== undefined && (item.price === 0 || ownedIds.includes(id));
}

export type EquippedLook = {
  /** Paint of the train. */
  train: TrainLivery;
  rail: RailLivery;
  model: TrainModel;
  smoke: SmokeStyle;
};

export const DEFAULT_LOOK: EquippedLook = {
  train: DEFAULT_TRAIN_LIVERY,
  rail: DEFAULT_RAIL_LIVERY,
  model: 'steam',
  smoke: 'classic',
};

type LookProgress = {
  equippedTrain: string;
  equippedRail: string;
  equippedModel: string;
  equippedSmoke: string;
  ownedCosmetics: readonly string[];
};

/** What to draw, falling back to the defaults for unknown or unowned picks. */
export function getEquippedLook(progress: LookProgress): EquippedLook {
  const owned = (id: string, kind: CosmeticKind) => {
    const item = getCosmetic(id);
    return item?.kind === kind && isCosmeticOwned(id, progress.ownedCosmetics) ? item : undefined;
  };
  const train = owned(progress.equippedTrain, 'train');
  const rail = owned(progress.equippedRail, 'rail');
  const model = owned(progress.equippedModel, 'model');
  const smoke = owned(progress.equippedSmoke, 'smoke');
  return {
    train: train?.kind === 'train' ? train.livery : DEFAULT_TRAIN_LIVERY,
    rail: rail?.kind === 'rail' ? rail.livery : DEFAULT_RAIL_LIVERY,
    model: model?.kind === 'model' ? model.model : 'steam',
    smoke: smoke?.kind === 'smoke' ? smoke.smoke : 'classic',
  };
}
