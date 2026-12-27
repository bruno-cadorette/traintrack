import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, renderHook, waitFor } from '@testing-library/react-native';
import { PropsWithChildren } from 'react';
import { Alert, AlertButton } from 'react-native';

import { CAMPAIGN_PUZZLE_IDS } from '../src/content/campaign';
import {
  DEFAULT_MODEL_ID,
  DEFAULT_RAIL_ID,
  DEFAULT_RAIL_LIVERY,
  DEFAULT_SMOKE_ID,
  DEFAULT_TRAIN_ID,
  getEquippedLook,
  MODELS,
  RAILS,
  SMOKES,
  TRAINS,
} from '../src/content/cosmetics';
import { getEarnedTickets, getTicketBalance } from '../src/game/wallet';
import { ShopScreen } from '../src/screens/ShopScreen';
import {
  createEmptyProgress,
  parseProgress,
  PROGRESS_STORAGE_KEY,
  serializeProgress,
} from '../src/storage/progressStorage';
import { ProgressProvider, useProgress } from '../src/state/ProgressProvider';

/** 40 three-star levels: 1200 tickets from stars, plus the achievements they earn. */
function richProgress() {
  const progress = createEmptyProgress();
  progress.tutorialSeen = true;
  progress.completedCampaignIds = CAMPAIGN_PUZZLE_IDS.slice(0, 40);
  progress.completedCampaignIds.forEach((id) => {
    progress.campaignStars[id] = 3;
  });
  return progress;
}

describe('catalog and wallet', () => {
  it('offers one free default of each kind and unique ids', () => {
    const items = [...TRAINS, ...RAILS, ...MODELS, ...SMOKES];
    expect(new Set(items.map(({ id }) => id)).size).toBe(items.length);
    expect(TRAINS.filter(({ price }) => price === 0).map(({ id }) => id)).toEqual([
      DEFAULT_TRAIN_ID,
    ]);
    expect(RAILS.filter(({ price }) => price === 0).map(({ id }) => id)).toEqual([
      DEFAULT_RAIL_ID,
    ]);
    expect(MODELS.filter(({ price }) => price === 0).map(({ id }) => id)).toEqual([
      DEFAULT_MODEL_ID,
    ]);
    expect(SMOKES.filter(({ price }) => price === 0).map(({ id }) => id)).toEqual([
      DEFAULT_SMOKE_ID,
    ]);
  });

  it('earns tickets from stars, daily and archive puzzles, minus purchases', () => {
    const progress = createEmptyProgress();
    progress.completedCampaignIds = ['campaign-01', 'campaign-02'];
    progress.campaignStars = { 'campaign-01': 3 };
    progress.completedDaily = { '2026-09-25': 'x' };
    progress.dailyBestTimes = { '2026-09-25': 1000 };
    progress.archiveBestTimes = { '2026-09-01': 1000 };

    // (3 + 1) stars × 10 + 25 + 10, plus "First trip" and "Right on time" (20 each)
    // and "Express" (60) for the one-second daily solve.
    expect(getEarnedTickets(progress)).toBe(175);
    // Buying also earns "New look" (20).
    progress.ownedCosmetics = ['rail-copper'];
    expect(getTicketBalance(progress)).toBe(175 + 20 - 120);
  });

  it('does not pay a second time for a daily puzzle replayed from the archive', () => {
    const progress = createEmptyProgress();
    progress.completedDaily = { '2026-09-25': 'x' };
    progress.dailyBestTimes = { '2026-09-25': 300000 };
    const earned = getEarnedTickets(progress);
    progress.archiveBestTimes = { '2026-09-25': 200000 };
    expect(getEarnedTickets(progress)).toBe(earned);
    progress.archiveBestTimes['2026-09-24'] = 200000;
    expect(getEarnedTickets(progress)).toBe(earned + 10);
  });

  it('only draws items the player owns', () => {
    const progress = {
      equippedTrain: 'train-gold',
      equippedRail: 'rail-neon',
      equippedModel: 'model-bullet',
      equippedSmoke: 'smoke-hearts',
      ownedCosmetics: ['rail-neon', 'smoke-hearts'],
    };
    const liveries = getEquippedLook(progress);

    expect(liveries.train).toBe(TRAINS[0]!.livery);
    expect(liveries.rail).toBe(RAILS.find(({ id }) => id === 'rail-neon')!.livery);
    expect(liveries.model).toBe('steam');
    expect(liveries.smoke).toBe('hearts');
    expect(getEquippedLook({ ...progress, equippedRail: 'nope' }).rail).toBe(
      DEFAULT_RAIL_LIVERY,
    );
  });

  it('keeps purchases when saved and starts older saves with the defaults', () => {
    const document = createEmptyProgress();
    document.ownedCosmetics = ['train-forest'];
    document.equippedTrain = 'train-forest';
    expect(parseProgress(JSON.parse(serializeProgress(document))).document).toMatchObject({
      ownedCosmetics: ['train-forest'],
      equippedTrain: 'train-forest',
      equippedRail: DEFAULT_RAIL_ID,
    });

    const {
      ownedCosmetics: _owned,
      equippedTrain: _train,
      equippedRail: _rail,
      ...olderSave
    } = createEmptyProgress();
    expect(parseProgress(olderSave).document).toMatchObject({
      ownedCosmetics: [],
      equippedTrain: DEFAULT_TRAIN_ID,
      equippedRail: DEFAULT_RAIL_ID,
    });
  });
});

describe('buying from the progress provider', () => {
  const wrapper = ({ children }: PropsWithChildren) => (
    <ProgressProvider>{children}</ProgressProvider>
  );

  async function renderProgress(document = richProgress()) {
    await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, serializeProgress(document));
    const hook = renderHook(() => useProgress(), { wrapper });
    await waitFor(() => expect(hook.result.current.isLoading).toBe(false));
    return hook;
  }

  it('spends tickets, then equips the new train', async () => {
    const { result } = await renderProgress();

    let bought = false;
    await act(async () => {
      bought = await result.current.buyCosmetic('train-gold');
    });

    expect(bought).toBe(true);
    expect(result.current.progress.equippedTrain).toBe('train-gold');
    // The first purchase also earns the "New look" achievement.
    expect(getTicketBalance(result.current.progress)).toBe(
      getTicketBalance(richProgress()) - 1000 + 20,
    );
  });

  it('refuses what the player cannot afford or already owns', async () => {
    const { result } = await renderProgress();

    await act(async () => {
      expect(await result.current.buyCosmetic('train-gold')).toBe(true);
      expect(await result.current.buyCosmetic('rail-gold')).toBe(false);
      expect(await result.current.buyCosmetic('train-gold')).toBe(false);
      expect(await result.current.equipCosmetic('rail-neon')).toBe(false);
      expect(await result.current.equipCosmetic(DEFAULT_TRAIN_ID)).toBe(true);
    });

    expect(result.current.progress.ownedCosmetics).toEqual(['train-gold']);
    expect(result.current.progress.equippedTrain).toBe(DEFAULT_TRAIN_ID);
  });
});

describe('ShopScreen', () => {
  const navigation = { goBack: jest.fn(), navigate: jest.fn() };

  async function renderShop(document = richProgress()) {
    await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, serializeProgress(document));
    const screen = render(
      <ProgressProvider>
        <ShopScreen
          navigation={navigation as never}
          route={{ key: 'Shop', name: 'Shop' } as never}
        />
      </ProgressProvider>,
    );
    await screen.findByLabelText(/^[0-9]+ billets$/);
    return screen;
  }

  it('asks before buying, then equips the item', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    const screen = await renderShop();

    const balance = getTicketBalance(richProgress());
    fireEvent.press(screen.getByRole('tab', { name: 'Peintures' }));
    fireEvent.press(screen.getByRole('button', { name: 'Express de minuit, 500 billets' }));
    expect(alert).toHaveBeenCalledWith(
      'Acheter « Express de minuit » ?',
      `Cet article coûte 500 billets. Il t’en restera ${balance - 500}.`,
      expect.any(Array),
    );
    const buttons = alert.mock.calls[0]![2] as AlertButton[];
    await act(async () => {
      buttons.find(({ text }) => text === 'Acheter')!.onPress!();
    });

    expect(await screen.findByLabelText(`${balance - 500 + 20} billets`)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Express de minuit, équipé' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Vapeur classique, possédé' })).toBeTruthy();
    alert.mockRestore();
  });

  it('sells engines and smoke effects that change the train itself', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    const screen = await renderShop();

    expect(screen.getByRole('button', { name: 'Vapeur, équipé' })).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Diesel, 400 billets' }));
    await act(async () => {
      (alert.mock.calls[0]![2] as AlertButton[]).find(({ text }) => text === 'Acheter')!.onPress!();
    });
    expect(await screen.findByRole('button', { name: 'Diesel, équipé' })).toBeTruthy();

    fireEvent.press(screen.getByRole('tab', { name: 'Fumée' }));
    fireEvent.press(screen.getByRole('button', { name: 'Cœurs, 250 billets' }));
    await act(async () => {
      (alert.mock.calls[1]![2] as AlertButton[]).find(({ text }) => text === 'Acheter')!.onPress!();
    });
    expect(await screen.findByRole('button', { name: 'Cœurs, équipé' })).toBeTruthy();
    alert.mockRestore();
  });

  it('tells the player that a purchase was not saved', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    const screen = await renderShop();
    fireEvent.press(screen.getByRole('button', { name: 'Diesel, 400 billets' }));
    jest.mocked(AsyncStorage.setItem).mockRejectedValueOnce(new Error('disk full'));
    await act(async () => {
      (alert.mock.calls[0]![2] as AlertButton[]).find(({ text }) => text === 'Acheter')!.onPress!();
    });
    expect(screen.getByText(/n’a pas pu être sauvegardée/)).toBeTruthy();
    alert.mockRestore();
  });

  it('shows how many tickets are missing for items out of reach', async () => {
    const poorer = richProgress();
    poorer.completedCampaignIds = poorer.completedCampaignIds.slice(0, 20);
    const alert = jest.spyOn(Alert, 'alert');
    const screen = await renderShop(poorer);

    fireEvent.press(screen.getByRole('tab', { name: 'Rails' }));

    const balance = getTicketBalance(poorer);
    expect(balance).toBeLessThan(800);
    expect(screen.getByLabelText(`${balance} billets`)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Acier, équipé' })).toBeTruthy();
    expect(screen.getByText(`Encore ${800 - balance}`)).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Rails d’or, 800 billets' }));
    expect(alert).not.toHaveBeenCalled();
    alert.mockRestore();
  });
});

afterEach(async () => {
  await AsyncStorage.clear();
});
