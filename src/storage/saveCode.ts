import { parseProgress, ProgressDocument, serializeProgress } from './progressStorage';

/**
 * A save code: the whole progress as one line of text the player copies out
 * of one copy of the game and pastes into another (the Claude artifact, the
 * hosted page, the phone app). `TRAINTRACK1.` then the save's JSON in base64.
 */
const PREFIX = 'TRAINTRACK1.';
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function utf8Bytes(text: string): number[] {
  const bytes: number[] = [];
  for (const character of text) {
    const code = character.codePointAt(0)!;
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 63));
    } else if (code < 0x10000) {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 63),
        0x80 | ((code >> 6) & 63),
        0x80 | (code & 63),
      );
    }
  }
  return bytes;
}

function utf8Text(bytes: readonly number[]): string {
  let text = '';
  for (let index = 0; index < bytes.length; ) {
    const first = bytes[index]!;
    const extra = first < 0x80 ? 0 : first >= 0xf0 ? 3 : first >= 0xe0 ? 2 : first >= 0xc0 ? 1 : -1;
    if (extra < 0 || index + extra >= bytes.length) {
      throw new Error('UTF-8 invalide');
    }
    let code = extra === 0 ? first : first & (0x3f >> extra);
    for (let step = 1; step <= extra; step += 1) {
      const next = bytes[index + step]!;
      if ((next & 0xc0) !== 0x80) {
        throw new Error('UTF-8 invalide');
      }
      code = (code << 6) | (next & 63);
    }
    text += String.fromCodePoint(code);
    index += extra + 1;
  }
  return text;
}

function toBase64(bytes: readonly number[]): string {
  let out = '';
  for (let index = 0; index < bytes.length; index += 3) {
    const a = bytes[index]!;
    const b = bytes[index + 1];
    const c = bytes[index + 2];
    out += ALPHABET[a >> 2];
    out += ALPHABET[((a & 3) << 4) | ((b ?? 0) >> 4)];
    out += b === undefined ? '=' : ALPHABET[((b & 15) << 2) | ((c ?? 0) >> 6)];
    out += c === undefined ? '=' : ALPHABET[c & 63];
  }
  return out;
}

function fromBase64(text: string): number[] {
  if (text.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(text)) {
    throw new Error('Base64 invalide');
  }
  const bytes: number[] = [];
  for (let index = 0; index < text.length; index += 4) {
    const values = Array.from(text.slice(index, index + 4), (character) =>
      character === '=' ? 0 : ALPHABET.indexOf(character),
    );
    const [a, b, c, d] = values as [number, number, number, number];
    bytes.push((a << 2) | (b >> 4));
    if (text[index + 2] !== '=') {
      bytes.push(((b & 15) << 4) | (c >> 2));
    }
    if (text[index + 3] !== '=') {
      bytes.push(((c & 3) << 6) | d);
    }
  }
  return bytes;
}

export function exportSaveCode(document: ProgressDocument): string {
  return PREFIX + toBase64(utf8Bytes(serializeProgress(document)));
}

export type SaveCodeResult =
  | { ok: true; document: ProgressDocument }
  | { ok: false; reason: 'not_a_code' | 'damaged' | 'incompatible' };

/** Reads a pasted save code; spaces and line breaks picked up while copying are ignored. */
export function importSaveCode(code: string): SaveCodeResult {
  const compact = code.replace(/\s+/g, '');
  if (!compact.startsWith(PREFIX)) {
    return { ok: false, reason: 'not_a_code' };
  }
  let value: unknown;
  try {
    value = JSON.parse(utf8Text(fromBase64(compact.slice(PREFIX.length))));
  } catch {
    return { ok: false, reason: 'damaged' };
  }
  const parsed = parseProgress(value);
  // A save from another version is refused; one with a few bad entries is kept
  // with those entries dropped, as when the game loads its own save.
  if (parsed.warning && !parsed.recovered) {
    return { ok: false, reason: 'incompatible' };
  }
  return { ok: true, document: parsed.document };
}
