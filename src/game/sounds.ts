import { AudioPlayer, createAudioPlayer, setAudioModeAsync } from 'expo-audio';

export type SoundEffect = 'place' | 'mark' | 'erase' | 'tap' | 'hint' | 'win';

const SOURCES: Record<SoundEffect, number> = {
  place: require('../../assets/sounds/place.wav'),
  mark: require('../../assets/sounds/mark.wav'),
  erase: require('../../assets/sounds/erase.wav'),
  tap: require('../../assets/sounds/tap.wav'),
  hint: require('../../assets/sounds/hint.wav'),
  win: require('../../assets/sounds/win.wav'),
};

const players: Partial<Record<SoundEffect, AudioPlayer>> = {};
let audioModeConfigured = false;

function getPlayer(effect: SoundEffect): AudioPlayer {
  if (!audioModeConfigured) {
    audioModeConfigured = true;
    // Game effects follow the silent switch and never interrupt the player's music.
    void setAudioModeAsync({
      playsInSilentMode: false,
      interruptionMode: 'mixWithOthers',
    }).catch(() => undefined);
  }

  let player = players[effect];
  if (!player) {
    player = createAudioPlayer(SOURCES[effect]);
    players[effect] = player;
  }
  return player;
}

export function playSound(effect: SoundEffect, enabled = true) {
  if (!enabled) {
    return;
  }

  try {
    const player = getPlayer(effect);
    // Restart from the top so rapid taps each get their own click.
    void player.seekTo(0).catch(() => undefined);
    player.play();
  } catch {
    // Sound is a nicety: a missing audio module must never break the game.
  }
}
