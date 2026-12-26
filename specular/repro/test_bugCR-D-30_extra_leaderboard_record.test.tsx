/**
 * CR-D-30: after a failed read of the saved progress, LeaderboardSync gives the
 * player a new random id and sends it, so the public board gets another record.
 *
 * Real code under test: ProgressProvider, progressStorage, LeaderboardSync,
 * api.submitScore/fetchLeaderboard, LeaderboardScreen, SettingsDialog.
 * Test doubles: AsyncStorage (the package's own jest mock; its getItem rejects
 * for the launches where storage is unavailable) and `fetch`, answered by a
 * small PocketBase-like store that follows docs/leaderboard-api.md.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { ThemeProvider } from '../src/app/ThemeProvider';
import { LeaderboardSync } from '../src/leaderboard/LeaderboardSync';
import { LEADERBOARD_URL } from '../src/leaderboard/config';
import { LeaderboardScreen } from '../src/screens/LeaderboardScreen';
import { ProgressProvider } from '../src/state/ProgressProvider';
import {
  createEmptyProgress,
  PROGRESS_STORAGE_KEY,
  serializeProgress,
} from '../src/storage/progressStorage';

type Row = Record<string, unknown> & { id: string };

const records = new Map<string, Row>();
const requests: string[] = [];

function answer(status: number, body: unknown) {
  return { ok: status < 300, status, json: async () => body } as unknown as Response;
}

const pocketBase = async (input: unknown, init: RequestInit = {}) => {
  const url = String(input);
  expect(url.startsWith(`${LEADERBOARD_URL}/api/collections/scores/records`)).toBe(true);
  const method = init.method ?? 'GET';
  const id = /records\/([a-z0-9]{15})$/.exec(url)?.[1];
  if (method !== 'GET') {
    requests.push(`${method} ${id ?? ''} ${String(init.body)}`);
  }
  if (method === 'PATCH' && id) {
    const row = records.get(id);
    if (!row) return answer(404, {});
    records.set(id, { ...row, ...JSON.parse(String(init.body)) });
    return answer(200, {});
  }
  if (method === 'POST') {
    const row = JSON.parse(String(init.body)) as Row;
    if (records.has(row.id)) return answer(400, {});
    records.set(row.id, row);
    return answer(200, {});
  }
  return answer(200, { items: [...records.values()] });
};

const NAME = 'Casey';
const pause = (ms: number) => act(async () => new Promise((resolve) => setTimeout(resolve, ms)));

/** One app launch: open the leaderboard, type the name if it asks for one, wait for the send. */
async function launch({ typeName = true } = {}) {
  render(
    <ProgressProvider>
      <ThemeProvider>
        <LeaderboardSync />
        <LeaderboardScreen navigation={{ goBack: jest.fn() } as never} route={{} as never} />
      </ThemeProvider>
    </ProgressProvider>,
  );
  await pause(50);
  const invited = screen.queryByText('Choisir mon nom') !== null;
  if (invited && typeName) {
    fireEvent.press(screen.getByText('Choisir mon nom'));
    const field = await waitFor(() => screen.getByLabelText('Ton nom'));
    fireEvent.changeText(field, NAME);
    fireEvent(field, 'submitEditing');
  }
  await pause(2300);
  screen.unmount();
  return { invited };
}

async function rowsShown() {
  render(
    <ProgressProvider>
      <ThemeProvider>
        <LeaderboardScreen navigation={{ goBack: jest.fn() } as never} route={{} as never} />
      </ThemeProvider>
    </ProgressProvider>,
  );
  await pause(50);
  const rows = screen
    .getAllByLabelText(new RegExp(NAME))
    .map((node) => String(node.props.accessibilityLabel));
  screen.unmount();
  return rows;
}

const failRead = () =>
  jest.mocked(AsyncStorage.getItem).mockRejectedValueOnce(new Error('storage unavailable'));

beforeEach(async () => {
  records.clear();
  requests.length = 0;
  global.fetch = pocketBase as unknown as typeof fetch;
  await AsyncStorage.clear();
  await AsyncStorage.setItem(
    PROGRESS_STORAGE_KEY,
    serializeProgress({
      ...createEmptyProgress(),
      tutorialSeen: true,
      completedCampaignIds: ['campaign-001', 'campaign-002'],
      campaignStars: { 'campaign-001': 3, 'campaign-002': 3 },
    }),
  );
});

const saved = async () => JSON.parse((await AsyncStorage.getItem(PROGRESS_STORAGE_KEY))!);

it('control: launches that read the save keep one record', async () => {
  await launch();
  await launch();
  await launch();
  console.log(`CONTROL healthy reads\n${requests.join('\n')}\nrecords: ${records.size}`);
  expect(records.size).toBe(1);
}, 30000);

it('control: a failed read alone sends nothing until a name is typed', async () => {
  failRead();
  const { invited } = await launch({ typeName: false });
  expect(invited).toBe(true);
  expect(requests).toEqual([]);
}, 30000);

it('BUG: each launch with a failed read adds another public record', async () => {
  await launch();
  const own = String((await saved()).playerId).slice(0, 15);
  const before = await saved();

  failRead();
  expect((await launch()).invited).toBe(true);
  failRead();
  expect((await launch()).invited).toBe(true);
  expect(await saved()).toEqual(before); // the stored save, with its id, was there all along

  await launch(); // storage works again
  await launch();
  const rows = await rowsShown();
  console.log(
    [
      'FAILED READS',
      ...requests,
      `player's own record id (from the save): ${own}`,
      `records on the server after storage recovered: ${records.size}`,
      ...[...records.values()].map((row) => JSON.stringify(row)),
      'leaderboard screen:',
      ...rows,
    ].join('\n'),
  );
  expect(records.has(own)).toBe(true);
  expect(records.size).toBe(1); // expected: one record per player
}, 40000);
