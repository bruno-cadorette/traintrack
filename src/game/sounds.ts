import { AudioPlayer, createAudioPlayer, setAudioModeAsync } from 'expo-audio';

export type SoundEffect = 'place' | 'mark' | 'erase' | 'tap' | 'hint' | 'win' | 'choo';

const SOURCES: Record<SoundEffect, number> = {
  place: require('../../assets/sounds/place.wav'),
  mark: require('../../assets/sounds/mark.wav'),
  erase: require('../../assets/sounds/erase.wav'),
  tap: require('../../assets/sounds/tap.wav'),
  hint: require('../../assets/sounds/hint.wav'),
  win: require('../../assets/sounds/win.wav'),
  choo: require('../../assets/sounds/choo.wav'),
};

/** Players per effect: a quick drag lays rails faster than one clip ends. */
const VOICES: Record<SoundEffect, number> = {
  place: 4,
  mark: 3,
  erase: 3,
  tap: 2,
  hint: 1,
  win: 1,
  choo: 1,
};

type Voice = {
  player: AudioPlayer;
  /** Loaded and rewound to the start, so `play()` sounds immediately. */
  ready: boolean;
};

const voices: Partial<Record<SoundEffect, Voice[]>> = {};
const nextVoice: Partial<Record<SoundEffect, number>> = {};

function createVoice(effect: SoundEffect): Voice {
  const player = createAudioPlayer(SOURCES[effect], { downloadFirst: true });
  const voice: Voice = { player, ready: true };
  player.addListener('playbackStatusUpdate', (status) => {
    if (status.didJustFinish) {
      // Rewind as soon as a clip ends rather than when it is next needed:
      // seeking right before playing is what made the sound trail the haptic.
      // Android keeps a finished player in "play" mode, so it must be paused
      // first or the rewind starts the clip again, looping it forever.
      player.pause();
      void player
        .seekTo(0)
        .then(() => {
          voice.ready = true;
        })
        .catch(() => undefined);
    }
  });
  return voice;
}

function getVoices(effect: SoundEffect): Voice[] {
  let pool = voices[effect];
  if (!pool) {
    pool = Array.from({ length: VOICES[effect] }, () => createVoice(effect));
    voices[effect] = pool;
  }
  return pool;
}

/**
 * Loads every effect up front so the first tap is not spent fetching a file.
 * Call once when the app starts.
 */
export function preloadSounds() {
  try {
    // Game effects follow the silent switch and never interrupt the player's music.
    void setAudioModeAsync({
      playsInSilentMode: false,
      interruptionMode: 'mixWithOthers',
    }).catch(() => undefined);
    (Object.keys(SOURCES) as SoundEffect[]).forEach(getVoices);
  } catch {
    // Sound is a nicety: a missing audio module must never break the game.
  }
}

export function playSound(effect: SoundEffect, enabled = true) {
  if (!enabled) {
    return;
  }

  try {
    const pool = getVoices(effect);
    const start = nextVoice[effect] ?? 0;
    let voice = pool[start]!;
    for (let offset = 0; offset < pool.length; offset += 1) {
      const candidate = pool[(start + offset) % pool.length]!;
      if (candidate.ready) {
        voice = candidate;
        break;
      }
    }
    nextVoice[effect] = (pool.indexOf(voice) + 1) % pool.length;

    if (!voice.ready) {
      // Every voice is still sounding: cut the oldest short and restart it.
      void voice.player.seekTo(0).catch(() => undefined);
    }
    voice.ready = false;
    voice.player.play();
  } catch {
    // Sound is a nicety: a missing audio module must never break the game.
  }
}
