// Synthesizes the game's short sound effects into assets/sounds/*.wav.
// Run with `node scripts/generate-sounds.mjs` after tweaking a recipe.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SAMPLE_RATE = 22050;
const OUTPUT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'sounds');

/** A tone that starts at `start` seconds, with a quick attack and exponential decay. */
function tone({ start = 0, duration, from, to = from, decay = 18, volume = 1, harmonics = [1] }) {
  return { start, duration, from, to, decay, volume, harmonics };
}

function noise({ start = 0, duration, decay = 40, volume = 1, lowpass = 0.3 }) {
  return { start, duration, decay, volume, lowpass, noise: true };
}

function render(layers, peak = 0.7) {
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
    let phase = 0;
    let filtered = 0;
    for (let i = 0; i < count; i += 1) {
      const t = i / SAMPLE_RATE;
      const progress = i / count;
      const attack = Math.min(1, t / 0.004);
      const release = Math.min(1, (count - i) / (0.01 * SAMPLE_RATE));
      const envelope = attack * release * Math.exp(-layer.decay * t) * layer.volume;
      let value;
      if (layer.noise) {
        filtered += layer.lowpass * (random() - filtered);
        value = filtered * 3;
      } else {
        const frequency = layer.from * Math.pow(layer.to / layer.from, progress);
        phase += (2 * Math.PI * frequency) / SAMPLE_RATE;
        value = layer.harmonics.reduce(
          (sum, weight, index) => sum + weight * Math.sin(phase * (index + 1)),
          0,
        );
      }
      samples[offset + i] += value * envelope;
    }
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

const NOTE = { C5: 523.25, E5: 659.25, G5: 783.99, A5: 880, C6: 1046.5, E6: 1318.5, G6: 1568 };

const sounds = {
  // A wooden "clack" of a rail piece snapping into place.
  place: render([
    tone({ duration: 0.09, from: 900, to: 520, decay: 45, harmonics: [1, 0.35, 0.15] }),
    noise({ duration: 0.03, decay: 120, volume: 0.5, lowpass: 0.5 }),
  ], 0.6),
  // A softer tick for the "empty" and "uncertain" markers.
  mark: render([
    tone({ duration: 0.07, from: 1400, to: 1100, decay: 60, harmonics: [1, 0.2] }),
  ], 0.45),
  // A short downward swish when a cell is cleared.
  erase: render([
    noise({ duration: 0.12, decay: 25, volume: 0.6, lowpass: 0.15 }),
    tone({ duration: 0.1, from: 700, to: 350, decay: 30, volume: 0.5 }),
  ], 0.45),
  // Undo/redo and tool switches.
  tap: render([
    tone({ duration: 0.06, from: 660, to: 700, decay: 55, harmonics: [1, 0.25] }),
  ], 0.4),
  // Two bright notes when a hint opens.
  hint: render([
    tone({ duration: 0.25, from: NOTE.E5, decay: 14, harmonics: [1, 0.3, 0.1] }),
    tone({ start: 0.09, duration: 0.35, from: NOTE.A5, decay: 10, harmonics: [1, 0.3, 0.1] }),
  ], 0.5),
  // Level cleared: a rising arpeggio capped by a little train whistle.
  win: render([
    tone({ duration: 0.3, from: NOTE.C5, decay: 9, harmonics: [1, 0.4, 0.15] }),
    tone({ start: 0.1, duration: 0.3, from: NOTE.E5, decay: 9, harmonics: [1, 0.4, 0.15] }),
    tone({ start: 0.2, duration: 0.3, from: NOTE.G5, decay: 9, harmonics: [1, 0.4, 0.15] }),
    tone({ start: 0.3, duration: 0.7, from: NOTE.C6, decay: 5, harmonics: [1, 0.4, 0.15] }),
    tone({ start: 0.45, duration: 0.55, from: NOTE.E6, to: NOTE.E6 * 0.98, decay: 4, volume: 0.35, harmonics: [1, 0.6] }),
    tone({ start: 0.45, duration: 0.55, from: NOTE.G6, to: NOTE.G6 * 0.98, decay: 4, volume: 0.35, harmonics: [1, 0.6] }),
  ], 0.7),
};

mkdirSync(OUTPUT_DIR, { recursive: true });
for (const [name, samples] of Object.entries(sounds)) {
  writeFileSync(join(OUTPUT_DIR, `${name}.wav`), toWav(samples));
  console.log(`assets/sounds/${name}.wav (${samples.length} samples)`);
}
