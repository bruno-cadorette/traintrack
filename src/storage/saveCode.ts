import { parseProgress, ProgressDocument, serializeProgress } from './progressStorage';

/**
 * A save code: the whole progress as one line of text the player copies out
 * of one copy of the game and pastes into another (the Claude artifact, the
 * hosted page, the phone app). `TRAINTRACK1.` then the save's JSON in base64.
 *
 * The JSON ends with a checksum of what comes before it. Written as one more
 * field, it is ignored by the versions of the game that do not know it.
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

/** CRC-32 of the text's UTF-8 bytes, as 8 hexadecimal digits. */
function checksum(text: string): string {
  let crc = 0xffffffff;
  for (const byte of utf8Bytes(text)) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    }
  }
  return ((crc ^ 0xffffffff) >>> 0).toString(16).padStart(8, '0');
}

const SEAL = /,"checksum":"([0-9a-f]{8})"\}$/;

function seal(json: string): string {
  return `${json.slice(0, -1)},"checksum":"${checksum(json)}"}`;
}

/** The save's JSON without its checksum; throws if the two do not match. */
function unseal(text: string): string {
  const found = SEAL.exec(text);
  if (!found) {
    // Codes made before the checksum existed.
    return text;
  }
  const json = `${text.slice(0, found.index)}}`;
  if (checksum(json) !== found[1]) {
    throw new Error('Somme de contrôle invalide');
  }
  return json;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** True if everything in `value` is still in `kept`, whatever the order of the fields. */
function isKept(value: unknown, kept: unknown): boolean {
  if (Array.isArray(value)) {
    return (
      Array.isArray(kept) &&
      value.length === kept.length &&
      value.every((item, index) => isKept(item, kept[index]))
    );
  }
  if (isRecord(value)) {
    return isRecord(kept) && Object.keys(value).every((key) => isKept(value[key], kept[key]));
  }
  return value === kept;
}

export function exportSaveCode(document: ProgressDocument): string {
  return PREFIX + toBase64(utf8Bytes(seal(serializeProgress(document))));
}

export type SaveCodeResult =
  /** `recovered`: some of the save could not be read, or is unknown here, and was left out. */
  | { ok: true; document: ProgressDocument; recovered: boolean }
  | { ok: false; reason: 'not_a_code' | 'damaged' | 'incompatible' };

/** Reads a pasted save code; spaces and line breaks picked up while copying are ignored. */
export function importSaveCode(code: string): SaveCodeResult {
  const compact = code.replace(/\s+/g, '');
  if (!compact.startsWith(PREFIX)) {
    return { ok: false, reason: 'not_a_code' };
  }
  let value: unknown;
  try {
    value = JSON.parse(unseal(utf8Text(fromBase64(compact.slice(PREFIX.length)))));
  } catch {
    return { ok: false, reason: 'damaged' };
  }
  const parsed = parseProgress(value);
  // A save from another version is refused; one with a few bad entries is kept
  // with those entries dropped, as when the game loads its own save.
  if (parsed.warning && !parsed.recovered) {
    return { ok: false, reason: 'incompatible' };
  }
  return {
    ok: true,
    document: parsed.document,
    recovered: parsed.recovered || !isKept(value, parsed.document),
  };
}
