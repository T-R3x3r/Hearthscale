import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

/**
 * Device tokens are long random secrets, so a plain SHA-256 is the right
 * hash here: there is nothing to brute-force, and we need lookup by hash to
 * stay a single indexed read. (Passwords would need a slow KDF; these aren't.)
 */
export function hashToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export function mintDeviceToken(): string {
  return `tok_${randomBytes(32).toString('base64url')}`;
}

/**
 * Pairing codes are read aloud and typed by hand, so the alphabet drops the
 * characters people confuse: I/1, O/0, U/V, S/5, Z/2.
 */
const CODE_ALPHABET = 'ACDEFGHJKLMNPQRTWXY34679';

export function mintPairingCode(): string {
  const pick = (n: number) =>
    Array.from({ length: n }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]!).join('');
  return `${pick(3)}-${pick(3)}`;
}

/** Constant-time compare for shared secrets presented in headers. */
export function secretsMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}
