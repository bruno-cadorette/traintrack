/**
 * MC-10, component level: the real ProgressProvider and SaveTransfer on the
 * AsyncStorage mock the project already uses. Copied into tests/ to run.
 * EXPECT_FIXED=1 turns the two bug cases around, to check a proposed fix.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { Alert, AlertButton } from 'react-native';

import { SaveTransfer } from '../src/components/SaveTransfer';
import { ThemeProvider } from '../src/app/ThemeProvider';
import { ProgressProvider, useProgress } from '../src/state/ProgressProvider';
import { exportSaveCode } from '../src/storage/saveCode';
import { createEmptyProgress, PROGRESS_STORAGE_KEY, serializeProgress } from '../src/storage/progressStorage';

const FIXED = process.env.EXPECT_FIXED === '1';
const getItem = jest.mocked(AsyncStorage.getItem);
const setItem = jest.mocked(AsyncStorage.setItem);
let context: ReturnType<typeof useProgress>;
function Probe() {
  context = useProgress();
  return null;
}
const imported = () => ({
  ...createEmptyProgress(),
  tutorialSeen: true,
  completedCampaignIds: ['campaign-01'],
  campaignStars: { 'campaign-01': 2 as const },
});

async function start() {
  const app = render(
    <ProgressProvider>
      <ThemeProvider>
        <Probe />
        <SaveTransfer language="fr" />
      </ThemeProvider>
    </ProgressProvider>,
  );
  await waitFor(() => expect(context.isLoading).toBe(false));
  return app;
}

async function importAndConfirm(app: ReturnType<typeof render>) {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  fireEvent.press(app.getByText('Importer'));
  fireEvent.changeText(app.getByPlaceholderText('TRAINTRACK1.…'), exportSaveCode(imported()));
  fireEvent.press(app.getByText('Importer ce code'));
  const buttons = alert.mock.calls.at(-1)![2] as AlertButton[];
  await act(async () => {
    buttons.find((item) => item.text === 'Remplacer')!.onPress!();
  });
  return app.getByText(/^Partie (importée|chargée)/).props.children as string;
}

const onDisk = async () => (await AsyncStorage.getItem(PROGRESS_STORAGE_KEY)) as string | null;

beforeEach(async () => {
  jest.restoreAllMocks();
  await AsyncStorage.clear();
  setItem.mockClear();
});

it('level 1, slow read only: the import is stored', async () => {
  const read = getItem.getMockImplementation()!;
  getItem.mockImplementationOnce(async (key) => {
    await new Promise((resolve) => setTimeout(resolve, 300));
    return await read(key);
  });
  const app = await start();
  expect(await importAndConfirm(app)).toBe('Partie importée !');
  expect(JSON.parse((await onDisk())!).completedCampaignIds).toEqual(['campaign-01']);
});

it('a failed WRITE of the import heals: the next change stores it', async () => {
  const app = await start();
  setItem.mockImplementationOnce(async () => {
    throw new Error('disk full');
  });
  expect(await importAndConfirm(app)).toMatch(/pas pu être enregistrée/);
  await act(async () => {
    await context.setSoundEnabled(false);
  });
  expect(JSON.parse((await onDisk())!).completedCampaignIds).toEqual(['campaign-01']);
});

it.each([
  ['read rejected once', null],
  ['unreadable document', serializeProgress(createEmptyProgress()).slice(0, 200)],
])('after %s, the confirmed import is never written', async (kind, document) => {
  if (document !== null) {
    await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, document);
    setItem.mockClear();
  } else {
    getItem.mockImplementationOnce(async () => {
      throw new Error('storage read failed');
    });
  }
  const app = await start();
  const message = await importAndConfirm(app);
  await act(async () => {
    await context.setSoundEnabled(false);
  });
  const raw = await onDisk();
  console.log(
    `${kind}: message "${message}", setItem calls ${setItem.mock.calls.length}, ` +
      `stored ${raw === null ? 'nothing' : raw === document ? 'the damaged text, unchanged' : 'the import'}`,
  );
  if (FIXED) {
    expect(message).toBe('Partie importée !');
    expect(JSON.parse(raw!).completedCampaignIds).toEqual(['campaign-01']);
    return;
  }
  expect(message).toMatch(/pas pu être enregistrée/);
  expect(setItem).not.toHaveBeenCalled();
  expect(raw).toBe(document);
});
