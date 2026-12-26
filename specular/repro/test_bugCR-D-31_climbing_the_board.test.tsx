/**
 * CR-D-31, part B - level 0. The real ProgressProvider, LeaderboardSync, API
 * client and LeaderboardScreen, over HTTP to a real PocketBase.
 * 120 other players hold 2, 4, ... 240 stars. The player wins campaign levels
 * through completeCampaign and opens the board again after each stretch.
 */
import { act, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ThemeProvider } from '../src/app/ThemeProvider';
import { CAMPAIGN_PUZZLE_IDS } from '../src/content/campaign';
import { getLocalDateKey } from '../src/game/daily';
import { scoreRecordId, submitScore } from '../src/leaderboard/api';
import { LeaderboardSync } from '../src/leaderboard/LeaderboardSync';
import { LeaderboardScreen } from '../src/screens/LeaderboardScreen';
import { ProgressProvider, useProgress } from '../src/state/ProgressProvider';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const server = require(process.env.CRD31_SERVER as string);
const fetch: typeof globalThis.fetch = server.nodeFetch;

let app: ReturnType<typeof useProgress>;
function Probe() {
  app = useProgress();
  return null;
}

function tree(open: boolean) {
  return (
    <SafeAreaProvider
      initialMetrics={{ frame: { x: 0, y: 0, width: 400, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}
    >
      <ProgressProvider>
        <ThemeProvider>
          <LeaderboardSync />
          <Probe />
          {open ? (
            <LeaderboardScreen
              navigation={{ goBack: jest.fn() } as never}
              route={{ key: 'k', name: 'Leaderboard' } as never}
            />
          ) : null}
        </ThemeProvider>
      </ProgressProvider>
    </SafeAreaProvider>
  );
}

it('shows the real rank of the player as they climb', async () => {
  globalThis.fetch = fetch; // what submitScore and fetchLeaderboard use by default
  const today = getLocalDateKey();
  await server.reset(fetch);
  for (let index = 1; index <= 120; index += 1) {
    await submitScore(server.otherPlayer(index, today));
  }

  const screen = render(tree(false));
  await waitFor(() => expect(app.isLoading).toBe(false));
  await waitFor(() => expect(app.progress.playerId).not.toBeNull());
  await act(async () => void (await app.setPlayerName('Bruno')));

  const lines: string[] = [];
  const seen: { shown: number; real: number }[] = [];
  // [levels won since the last visit, stars on each]. The totals never tie with
  // another player (2, 4, ... 240), so every real rank is unambiguous.
  const stretches = [[0, 3], [21, 3], [24, 3], [2, 2], [1, 2], [14, 3]] as const;
  let won = 0;
  let stars = 0;
  for (const [levels, each] of stretches) {
    for (let count = 0; count < levels; count += 1) {
      const id = CAMPAIGN_PUZZLE_IDS[won]!;
      await act(async () => void (await app.completeCampaign(id, each)));
      won += 1;
      stars += each;
    }
    const recordUrl = `${server.RECORDS}/${scoreRecordId(app.progress.playerId!)}`;
    await waitFor(
      async () => expect((await server.call(fetch, 'GET', recordUrl)).body).toMatchObject({ name: 'Bruno', stars }),
      { timeout: 10_000, interval: 200 },
    );
    screen.rerender(tree(true));
    const row = await screen.findByLabelText(/\(toi\)/, {}, { timeout: 10_000 });
    const label = row.props.accessibilityLabel as string;
    const shown = Number(label.split('.')[0]);
    const real = await server.realRank(fetch, 'stars', stars, today);
    seen.push({ shown, real });
    lines.push(`${String(stars).padStart(3)} stars  shown "${label}"  real rank ${real}  ${shown === real ? 'right' : 'WRONG'}`);
    screen.rerender(tree(false));
  }
  process.stdout.write(`\n[CR-D-31] ${lines.join('\n[CR-D-31] ')}\n`);
  screen.unmount();
  const outside = seen.filter((entry) => entry.real > 51);
  const others = seen.filter((entry) => entry.real <= 51);
  const reproduced =
    outside.length === 4 && outside.every((entry) => entry.shown === 51) &&
    others.length === 2 && others.every((entry) => entry.shown === entry.real);
  process.stdout.write(`CR-D-31 PART B: ${reproduced ? 'BUG REPRODUCED' : 'NOT REPRODUCED'}\n`);

  // Correct behaviour. Fails on the current code.
  expect(seen.map((entry) => entry.shown)).toEqual(seen.map((entry) => entry.real));
}, 120_000);
