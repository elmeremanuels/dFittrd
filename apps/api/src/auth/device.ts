/**
 * Anonymous device accounts: `Authorization: Bearer <device JWT>`; token_version must match (rotation).
 *
 * Expiry and rotation (carry-over #10): a token past `exp` answers 401 `token_expired` (not
 * `invalid_token`), so the client knows to rotate instead of registering a new device, which
 * would orphan this device's server rows out of reach of `DELETE /v1/me`. Only
 * `requireDeviceForRotation` accepts an expired token, up to DEVICE_TOKEN_ROTATE_GRACE_DAYS past
 * expiry, and rotation bumps token_version atomically, so each token rotates at most once.
 */
import { eq } from 'drizzle-orm';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { devices } from '../db/schema.js';
import { DEVICE_TOKEN_SHORT_GRACE_HOURS } from '../env.js';
import { unauthorized } from '../lib/errors.js';
import { HOUR } from '../lib/time.js';

export interface DeviceAuth {
  id: string;
  tokenVersion: number;
}

type DeviceRow = { tokenVersion: number; shortKeyVersion: number | null; tokenExpiresAt: Date | null };

/** D69: is the device's newest key a short one? Only when its own version was handed out as short, with its expiry stored. */
export function hasShortKey(row: DeviceRow): boolean {
  return row.shortKeyVersion !== null && row.shortKeyVersion === row.tokenVersion && row.tokenExpiresAt !== null;
}

/**
 * D69: is the device's newest key, expiring at `expiresAt`, a short one past its rotation grace at `now`? Such a key
 * rotates for DEVICE_TOKEN_SHORT_GRACE_HOURS past its expiry only (the long grace is checked already). The dead-device
 * prune erases the device once this holds (plus a margin), so the two must agree.
 */
export function shortKeyPastGrace(row: DeviceRow, expiresAt: Date, now = Date.now()): boolean {
  return hasShortKey(row) && now > expiresAt.getTime() + DEVICE_TOKEN_SHORT_GRACE_HOURS * HOUR;
}

/** D69: `DELETE /v1/me` takes the device's newest key whatever its age (see `requireDeviceForErase`). */
const ANY_AGE_SEC = 100 * 365 * 86_400;

export function bearerToken(req: FastifyRequest): string | null {
  const h = req.headers.authorization;
  if (!h) return null;
  const m = /^Bearer\s+(.+)$/i.exec(h.trim());
  return m ? m[1]!.trim() : null;
}

const rotateGraceSec = (req: FastifyRequest): number => req.server.ctx.env.DEVICE_TOKEN_ROTATE_GRACE_DAYS * 86_400;

async function authenticate(req: FastifyRequest, opts: { allowExpired: boolean; anyAge?: boolean }): Promise<void> {
  const token = bearerToken(req);
  if (!token) throw unauthorized('device token required');
  const { tokens, db } = req.server.ctx;
  const claims = await tokens.verifyDevice(token, opts.anyAge ? { graceSec: ANY_AGE_SEC } : opts.allowExpired ? { graceSec: rotateGraceSec(req) } : {});
  if (!claims) {
    // Tell an expired-but-genuine token apart from garbage, so the client rotates instead of re-registering.
    if (!opts.allowExpired && (await tokens.verifyDevice(token, { graceSec: rotateGraceSec(req) }))) throw unauthorized('device token expired; rotate it', 'token_expired');
    throw unauthorized('invalid or expired device token', 'invalid_token');
  }
  const row = await db.query.devices.findFirst({ where: eq(devices.id, claims.deviceId) });
  if (!row) throw unauthorized('unknown device', 'invalid_token');
  if (row.tokenVersion !== claims.tokenVersion) throw unauthorized('token was rotated', 'token_rotated');
  // D69: a short key rotates within a short grace only. Past it the device is as good as gone (the prune takes it).
  if (opts.allowExpired && !opts.anyAge && shortKeyPastGrace(row, claims.expiresAt)) throw unauthorized('device token past its grace', 'invalid_token');
  req.device = { id: row.id, tokenVersion: row.tokenVersion };
  // Touch last_seen_at at most once an hour to keep writes cheap.
  if (Date.now() - row.lastSeenAt.getTime() > 3_600_000) {
    await db.update(devices).set({ lastSeenAt: new Date() }).where(eq(devices.id, row.id));
  }
}

export async function requireDevice(req: FastifyRequest, _reply: FastifyReply): Promise<void> {
  await authenticate(req, { allowExpired: false });
}

/**
 * POST /v1/devices/rotate only: also accepts a token up to DEVICE_TOKEN_ROTATE_GRACE_DAYS past its expiry (D69: a short
 * key up to DEVICE_TOKEN_SHORT_GRACE_HOURS).
 */
export async function requireDeviceForRotation(req: FastifyRequest, _reply: FastifyReply): Promise<void> {
  await authenticate(req, { allowExpired: true });
}

/**
 * D69: `DELETE /v1/me` only. The device's newest key (signature, device and version checked) erases it whatever the
 * key's age: once a short key is past its grace nothing else reaches the device, which the prune keeps for two more
 * days, and "Forget me" must still erase it with the key the page holds. An older key is refused as before.
 */
export async function requireDeviceForErase(req: FastifyRequest, _reply: FastifyReply): Promise<void> {
  await authenticate(req, { allowExpired: true, anyAge: true });
}
