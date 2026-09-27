import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

/** Session tokens and login codes are stored hashed, so a copied database opens no account. */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** Short number shown next to guest names, such as "Guest #4821". */
export function randomTag(): number {
  return randomInt(1000, 10000);
}

const VERIFIER = /^[A-Za-z0-9._~-]{43,128}$/;
const CHALLENGE = /^[A-Za-z0-9_-]{43}$/;

export function isChallenge(value: string): boolean {
  return CHALLENGE.test(value);
}

/**
 * PKCE between the app and this server: the app opens the login with the hash
 * of a secret and later proves it holds that secret, so a code caught on its
 * way back to the app is useless to anyone else.
 */
export function verifierMatches(verifier: string, challenge: string): boolean {
  if (!VERIFIER.test(verifier) || !isChallenge(challenge)) {
    return false;
  }
  const expected = Buffer.from(challenge);
  const actual = Buffer.from(createHash('sha256').update(verifier).digest('base64url'));
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export function hmacSha256(key: string, data: string): Buffer {
  return createHmac('sha256', key).update(data).digest();
}
