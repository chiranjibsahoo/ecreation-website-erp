import crypto from 'crypto';
import { cookies } from 'next/headers';

export const MESSENGER_SESSION_COOKIE = 'ecreation_msg_token';

function getMessengerSecret(): string {
  return (
    process.env.MESSENGER_SESSION_SECRET ||
    process.env.ADMIN_SESSION_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    'ecreation-securecomm-e2ee-secret-2026'
  );
}

/**
 * PBKDF2-SHA256 password hashing with random 16-byte salt (never stores plaintext passwords)
 */
export function hashMessengerPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(password, salt, 31000, 32, 'sha256').toString('hex');
  return `${salt}:${hash}`;
}

export function verifyMessengerPassword(password: string, storedHash: string): boolean {
  if (!password || !storedHash || !storedHash.includes(':')) return false;
  try {
    const [salt, originalHex] = storedHash.split(':');
    const derivedHex = crypto.pbkdf2Sync(password, salt, 31000, 32, 'sha256').toString('hex');
    const a = Buffer.from(originalHex, 'hex');
    const b = Buffer.from(derivedHex, 'hex');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export interface MessengerSessionPayload {
  userId: string;
  loginId: string;
  displayName: string;
  exp: number;
}

export function createMessengerToken(
  user: { id: string; login_id: string; display_name: string },
  maxAgeSeconds = 86400 * 30
): string {
  const payloadObj: MessengerSessionPayload = {
    userId: user.id,
    loginId: user.login_id,
    displayName: user.display_name,
    exp: Math.floor(Date.now() / 1000) + maxAgeSeconds
  };
  const payload = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getMessengerSecret())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyMessengerToken(token?: string | null): MessengerSessionPayload | null {
  if (!token || !token.includes('.')) return null;
  try {
    const [payload, sig] = token.split('.');
    if (!payload || !sig) return null;
    const expected = crypto
      .createHmac('sha256', getMessengerSecret())
      .update(payload)
      .digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as MessengerSessionPayload;
    if (!decoded.exp || decoded.exp < Math.floor(Date.now() / 1000)) return null;
    return decoded;
  } catch {
    return null;
  }
}

export async function getAuthenticatedMessengerUser(): Promise<MessengerSessionPayload | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(MESSENGER_SESSION_COOKIE)?.value;
    return verifyMessengerToken(token);
  } catch {
    return null;
  }
}

/**
 * Derive a deterministic room-level E2EE key seed for authorized members only
 */
export function getAuthorizedE2eePassphrase(): string {
  return crypto
    .createHmac('sha256', getMessengerSecret())
    .update('ecreation-private-devices-e2ee-v1')
    .digest('hex')
    .slice(0, 32);
}
