// Synthesizes the game's short sound effects into assets/sounds/*.wav.
// Run with `node scripts/generate-sounds.mjs` after tweaking a recipe.
//
// Every effect is a soft mallet striking wood: a low body that thuds and dies
// quickly, a muffled contact noise, and no bright highs that could grate when
// a player lays dozens of rails in a row. The one exception is the train's
// soft steam whistle, which only sounds once per finished level.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SAMPLE_RATE = 22050;
const OUTPUT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'sounds');

/**
 * A struck resonance. The pitch starts at `from` and settles on `to` within
 * roughly `glide` seconds, which gives a strike its "thunk". Each partial is
 * [frequency ratio, weight, extra decay factor] so upper partials die sooner.
 */
function strike({
  start = 0,
  duration,
  from,
  to = from,
  glide = 0.015,
  decay = 30,
  attack = 0.002,
  release = 0.012,
  volume = 1,
  partials = [[1, 1, 1]],
}) {
  return { start, duration, from, to, glide, decay, attack, release, volume, partials };
}

/** Muffled contact noise: `lowpass` near 0 keeps only the dull part of the hit. */
function thud({
  start = 0,
  duration,
  decay = 80,
  attack = 0.001,
  release = 0.012,
  volume = 1,
  lowpass = 0.05,
}) {
  return { start, duration, decay, attack, release, volume, lowpass, noise: true };
}

function render(layers, { peak = 0.5, soften = 0.35 } = {}) {
  const length = Math.ceil(
    Math.max(...layers.map((layer) => layer.start + layer.duration)) * SAMPLE_RATE,
  );
  const samples = new Float32Array(length);
  let seed = 7;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647 - 0.5;
  };

  for (const layer of layers) {
    const offset = Math.floor(layer.start * SAMPLE_RATE);
    const count = Math.floor(layer.duration * SAMPLE_RATE);
    const phases = layer.partials?.map(() => 0) ?? [];
    let filtered = 0;
    let smoothed = 0;
    for (let i = 0; i < count; i += 1) {
      const t = i / SAMPLE_RATE;
      const attack = Math.min(1, t / layer.attack);
      const release = Math.min(1, (count - i) / (layer.release * SAMPLE_RATE));
      const envelope = attack * release * layer.volume;
      let value = 0;
      if (layer.noise) {
        // Two one-pole passes roll the noise off far more than one would.
        filtered += layer.lowpass * (random() - filtered);
        smoothed += layer.lowpass * (filtered - smoothed);
        value = smoothed * 12 * Math.exp(-layer.decay * t);
      } else {
        const frequency =
          layer.to + (layer.from - layer.to) * Math.exp(-t / layer.glide);
        layer.partials.forEach(([ratio, weight, decayFactor], index) => {
          phases[index] += (2 * Math.PI * frequency * ratio) / SAMPLE_RATE;
          value +=
            weight *
            Math.sin(phases[index]) *
            Math.exp(-layer.decay * decayFactor * t);
        });
      }
      samples[offset + i] += value * envelope;
    }
  }

  // A final gentle low-pass takes the edge off every transient.
  let previous = 0;
  for (let i = 0; i < samples.length; i += 1) {
    previous += (1 - soften) * (samples[i] - previous);
    samples[i] = previous;
  }

  const max = samples.reduce((current, value) => Math.max(current, Math.abs(value)), 0) || 1;
  return samples.map((value) => (value / max) * peak);
}

function toWav(samples) {
  const buffer = Buffer.alloc(44 + samples.length * 2);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + samples.length * 2, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(SAMPLE_RATE, 24);
  buffer.writeUInt32LE(SAMPLE_RATE * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((value, index) => {
    buffer.writeInt16LE(Math.round(Math.max(-1, Math.min(1, value)) * 32767), 44 + index * 2);
  });
  return buffer;
}

/** Wooden body partials of a sleeper: a few inharmonic modes that fade fast. */
const WOOD = [[1, 1, 1], [2.3, 0.35, 1.8], [3.9, 0.12, 2.6]];
/** A soft marimba bar: its strong overtone sits about two octaves up. */
const MARIMBA = [[1, 1, 1], [3.95, 0.18, 2.2], [9.9, 0.03, 4]];

const NOTE = { C4: 261.63, E4: 329.63, G4: 392, A4: 440, C5: 523.25 };
/** Three chimes of a steam whistle, tuned to a major chord so it rings with the win arpeggio. */
const WHISTLE = [[1, 1, 1], [NOTE.E4 / NOTE.C4, 0.8, 1], [NOTE.G4 / NOTE.C4, 0.65, 1]];

/** One whistle blast: the pitch scoops up as steam rushes in, with a breathy hiss. */
function whistleBlast(start, duration) {
  return [
    strike({
      start,
      duration,
      from: NOTE.C4 * 0.9,
      to: NOTE.C4,
      glide: 0.05,
      decay: 1.2,
      attack: 0.04,
      release: 0.09,
      partials: WHISTLE,
    }),
    thud({ start, duration, decay: 2, attack: 0.03, release: 0.09, volume: 0.35, lowpass: 0.3 }),
  ];
}

const sounds = {
  // Hammering a rail onto its sleeper: a round, low "tok".
  place: render([
    strike({ duration: 0.16, from: 260, to: 165, decay: 32, partials: WOOD }),
    thud({ duration: 0.05, decay: 90, volume: 0.45, lowpass: 0.06 }),
  ], { peak: 0.55 }),
  // A lighter tap with the side of the mallet for the markers.
  mark: render([
    strike({ duration: 0.1, from: 380, to: 300, decay: 50, volume: 0.8, partials: WOOD }),
    thud({ duration: 0.03, decay: 130, volume: 0.25, lowpass: 0.08 }),
  ], { peak: 0.38 }),
  // Prying a piece loose: a soft, hollow double knock that falls in pitch.
  erase: render([
    strike({ duration: 0.1, from: 230, to: 170, decay: 45, partials: WOOD }),
    strike({ start: 0.07, duration: 0.14, from: 190, to: 130, decay: 38, volume: 0.75, partials: WOOD }),
    thud({ duration: 0.04, decay: 100, volume: 0.3, lowpass: 0.05 }),
  ], { peak: 0.42 }),
  // Undo/redo and tool switches: the quietest knuckle tap.
  tap: render([
    strike({ duration: 0.07, from: 470, to: 420, decay: 70, partials: WOOD }),
  ], { peak: 0.3 }),
  // Two soft wooden chimes when a hint opens.
  hint: render([
    strike({ duration: 0.45, from: NOTE.E4, glide: 0.001, decay: 9, partials: MARIMBA }),
    strike({ start: 0.12, duration: 0.55, from: NOTE.A4, glide: 0.001, decay: 8, partials: MARIMBA }),
  ], { peak: 0.4 }),
  // Level cleared: two last hammer blows, then a warm marimba arpeggio.
  win: render([
    strike({ duration: 0.16, from: 260, to: 165, decay: 32, partials: WOOD }),
    strike({ start: 0.14, duration: 0.16, from: 260, to: 165, decay: 32, partials: WOOD }),
    strike({ start: 0.34, duration: 0.5, from: NOTE.C4, glide: 0.001, decay: 7, partials: MARIMBA }),
    strike({ start: 0.44, duration: 0.5, from: NOTE.E4, glide: 0.001, decay: 7, partials: MARIMBA }),
    strike({ start: 0.54, duration: 0.5, from: NOTE.G4, glide: 0.001, decay: 7, partials: MARIMBA }),
    strike({ start: 0.64, duration: 0.9, from: NOTE.C5, glide: 0.001, decay: 4.5, partials: MARIMBA }),
  ], { peak: 0.5 }),
  // The train sets off: "tchou-tchou", a short blast then a longer one.
  choo: render([
    ...whistleBlast(0, 0.24),
    ...whistleBlast(0.32, 0.62),
  ], { peak: 0.42 }),
};

mkdirSync(OUTPUT_DIR, { recursive: true });
for (const [name, samples] of Object.entries(sounds)) {
  writeFileSync(join(OUTPUT_DIR, `${name}.wav`), toWav(samples));
  console.log(`assets/sounds/${name}.wav (${samples.length} samples)`);
}
