// CR-D-8, Level 0, native (iOS preset): the real provider, storage queue,
// leaderboard sync, settings dialog and import, driven through the dialog.
// Only the platform edges are replaced: AsyncStorage (the repository's own
// jest mock), the native Alert (its button is pressed) and fetch.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render } from '@testing-library/react-native';
import { useState } from 'react';
import { Alert, Pressable, Text } from 'react-native';

import { ThemeProvider } from '../src/app/ThemeProvider';
import { SettingsDialog } from '../src/components/SettingsDialog';
import { LeaderboardSync } from '../src/leaderboard/LeaderboardSync';
import { ProgressProvider } from '../src/state/ProgressProvider';
import { createEmptyProgress, PROGRESS_STORAGE_KEY } from '../src/storage/progressStorage';
import { exportSaveCode } from '../src/storage/saveCode';

const ALICE_ID = 'alicealicealicealice1234';

function Screen() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable accessibilityLabel="open" onPress={() => setOpen(true)}>
        <Text>open</Text>
      </Pressable>
      <SettingsDialog onClose={() => setOpen(false)} visible={open} />
    </>
  );
}

const pass = (ms: number) => act(async () => void (await jest.advanceTimersByTimeAsync(ms)));

let sent: { url: string; name: string }[];

beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  sent = [];
  globalThis.fetch = jest.fn(async (url: unknown, init?: RequestInit) => {
    sent.push({ url: String(url), name: JSON.parse(String(init?.body)).name });
    return { ok: true, status: 200, json: async () => ({}) } as Response;
  }) as typeof fetch;
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

async function importAlice(oldName: string) {
  const save = createEmptyProgress();
  save.settings = { ...save.settings, playerName: 'Alice' };
  save.playerId = ALICE_ID;
  save.hellCleared = 3;
  const code = exportSaveCode(save);

  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const screen = render(
    <ProgressProvider>
      <ThemeProvider>
        <LeaderboardSync />
        <Screen />
      </ThemeProvider>
    </ProgressProvider>,
  );
  await pass(50);
  fireEvent.press(screen.getByLabelText('open'));
  const field = () => screen.getByLabelText('Ton nom');
  if (oldName) {
    fireEvent.changeText(field(), oldName);
    fireEvent(field(), 'blur');
  }
  await pass(2500);
  fireEvent.press(screen.getByRole('button', { name: 'Importer' }));
  fireEvent.changeText(screen.getByLabelText('Code de sauvegarde'), code);
  fireEvent.press(screen.getByRole('button', { name: 'Importer ce code' }));
  const confirm = alert.mock.calls[0]![2]!.find((button) => button.text === 'Remplacer')!;
  await act(async () => confirm.onPress!());
  await pass(50);
  expect(screen.getByText('Partie importée !')).toBeTruthy();
  sent.length = 0;
  return { screen, field };
}

async function outcome() {
  await pass(2500);
  const stored = JSON.parse((await AsyncStorage.getItem(PROGRESS_STORAGE_KEY))!);
  return {
    name: stored.settings.playerName,
    playerId: stored.playerId,
    hellCleared: stored.hellCleared,
    sent: sent.map(({ name, url }) => `${url.split('/').pop()}=${name}`),
  };
}

const KEPT = {
  name: 'Alice',
  playerId: ALICE_ID,
  hellCleared: 3,
  sent: [`${ALICE_ID.slice(0, 15)}=Alice`],
};

it('control: the imported name stays when the field is not touched', async () => {
  await importAlice('Bob');
  expect(await outcome()).toEqual(KEPT);
});

it('control: the imported name stays when the dialog was reopened first', async () => {
  const { field, screen } = await importAlice('Bob');
  fireEvent.press(screen.getByLabelText('Fermer les paramètres'));
  fireEvent.press(screen.getByLabelText('open'));
  fireEvent(field(), 'focus');
  fireEvent(field(), 'blur');
  expect(await outcome()).toEqual(KEPT);
});

it('leaving the untouched name field after an import keeps the imported name', async () => {
  const { field } = await importAlice('Bob');
  fireEvent(field(), 'focus');
  fireEvent(field(), 'blur');
  expect(await outcome()).toEqual(KEPT);
});

it('the same without an old name keeps the player on the leaderboard', async () => {
  const { field } = await importAlice('');
  fireEvent(field(), 'focus');
  fireEvent(field(), 'blur');
  expect(await outcome()).toEqual(KEPT);
});
