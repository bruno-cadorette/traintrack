import { createAudioPlayer } from 'expo-audio';

import { playSound } from '../../src/game/sounds';

type MockPlayer = {
  addListener: jest.Mock;
  pause: jest.Mock;
  play: jest.Mock;
  seekTo: jest.Mock;
};

function placePlayers(): MockPlayer[] {
  playSound('place');
  return jest
    .mocked(createAudioPlayer)
    .mock.results.map((result) => result.value as MockPlayer);
}

function finish(player: MockPlayer) {
  const listener = player.addListener.mock.calls[0]![1] as (status: {
    didJustFinish: boolean;
  }) => void;
  listener({ didJustFinish: true });
}

describe('playSound', () => {
  it('plays a rewound voice straight away, without seeking first', () => {
    const [first] = placePlayers();

    expect(first!.play).toHaveBeenCalledTimes(1);
    expect(first!.seekTo).not.toHaveBeenCalled();
  });

  it('pauses a finished clip before rewinding it so it does not replay', async () => {
    const [first] = placePlayers();

    finish(first!);
    await Promise.resolve();

    expect(first!.pause).toHaveBeenCalledTimes(1);
    expect(first!.seekTo).toHaveBeenCalledWith(0);
    expect(first!.pause.mock.invocationCallOrder[0]).toBeLessThan(
      first!.seekTo.mock.invocationCallOrder[0]!,
    );
    expect(first!.play).toHaveBeenCalledTimes(1);
  });

  it('stays silent when sound is turned off', () => {
    const players = placePlayers();
    const playsBefore = players.reduce((sum, player) => sum + player.play.mock.calls.length, 0);

    playSound('place', false);

    const playsAfter = players.reduce((sum, player) => sum + player.play.mock.calls.length, 0);
    expect(playsAfter).toBe(playsBefore);
  });
});
