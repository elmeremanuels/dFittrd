/**
 * Erasing devices: DELETE /v1/me (one device, on the shopper's request) and the D68 dead-device prune (devices that can
 * never sign in again) share `eraseDevices`. It removes the render files, deletes the device row, which cascades to fit_signatures, pairings, swipe_events, wardrobe_items,
 * render_jobs and ledger_entries and sets try_sessions.device_id and usage_events.device_id to null (the counts the shop
 * is billed for stay, without the device), and rewrites the deck billing keys that carried the device id.
 */
import { and, eq, inArray, isNull, like, lt, or, sql, type SQL } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { devices, renderJobs, usageEvents } from '../db/schema.js';
import { DEVICE_TOKEN_SHORT_GRACE_HOURS, DEVICE_TOKEN_TTL_MAX_DAYS } from '../env.js';
import { DAY, HOUR } from '../lib/time.js';
import type { RenderStore } from './renders.js';

/** The tables `eraseDevices` empties or unlinks, as DELETE /v1/me reports them. */
export const ERASED_TABLES = [
  'devices',
  'fit_signatures',
  'pairings',
  'swipe_events',
  'wardrobe_items',
  'render_jobs',
  'ledger_entries',
  'try_sessions.device_id',
  'usage_events.device_id',
  'usage_events.idempotency_key',
];

/**
 * Erases these devices and returns the ids that were erased. The rows are locked first: a request of the device that is
 * underway (a swipe billing a deck key) finishes before the erase goes on, and a later one fails on the missing device.
 * With `onlyWhere`, a device is erased only if its locked row still matches. Render files go before the rows: if a
 * later step fails, a job row without its files is harmless, while files without a row would stay on the volume.
 */
export async function eraseDevices(db: Db, renders: RenderStore, ids: readonly string[], onlyWhere?: SQL): Promise<string[]> {
  if (ids.length === 0) return [];
  return db.transaction(async (tx) => {
    const these = inArray(devices.id, [...ids]);
    const sure = (await tx.select({ id: devices.id }).from(devices).where(onlyWhere ? and(these, onlyWhere) : these).for('update')).map((r) => r.id);
    if (sure.length === 0) return [];
    const jobs = await tx
      .select({ personPath: renderJobs.personPath, resultPath: renderJobs.resultPath, videoPath: renderJobs.videoPath })
      .from(renderJobs)
      .where(inArray(renderJobs.deviceId, sure));
    for (const j of jobs) {
      await renders.remove(j.personPath);
      await renders.remove(j.resultPath);
      await renders.remove(j.videoPath);
    }
    const gone = await tx.delete(devices).where(inArray(devices.id, sure)).returning({ id: devices.id });
    await scrubErasedDeckKeys(tx);
    return gone.map((r) => r.id);
  });
}

/**
 * Deck sessions are billed once per `deck:<device>:<shop>:<item>:<day>`. Once the device is erased (device_id set to
 * null) the key no longer needs the id, as the device can never swipe again: it becomes `erased:<row id>`, still
 * unique. Run after every erase and by the hourly prune, which also catches keys left by an erase of an api from
 * before D68. The partial index usage_events_erased_deck_idx keeps this a lookup of the few rows it changes.
 */
export async function scrubErasedDeckKeys(db: Db): Promise<number> {
  const changed = await db
    .update(usageEvents)
    .set({ idempotencyKey: sql`'erased:' || ${usageEvents.id}` })
    .where(and(isNull(usageEvents.deviceId), like(usageEvents.idempotencyKey, 'deck:%')))
    .returning({ id: usageEvents.id });
  return changed.length;
}

/**
 * Extra days past the rotation grace before a device counts as dead, for clock differences between api processes and
 * the database.
 */
export const DEAD_DEVICE_MARGIN_DAYS = 2;

/**
 * D68: the devices whose newest token can neither sign in nor rotate any more at `now`. A device signs in with its newest
 * token only (rotation refuses older ones), and that token may rotate up to `graceDays` (DEVICE_TOKEN_ROTATE_GRACE_DAYS,
 * read by the auth code too) past its expiry. token_expires_at holds that expiry, or null when it is not known (a device
 * from before migration 0015, or rotated by an api from before D68: the trigger devices_token_expiry_guard clears it). For
 * null the newest token was handed out at or before last_seen_at, with a life of at most DEVICE_TOKEN_TTL_MAX_DAYS.
 * D69: a short key (short_key_version = token_version, with its expiry stored) rotates for DEVICE_TOKEN_SHORT_GRACE_HOURS
 * only (`hasShortKey`, `shortKeyPastGrace`, auth/device.ts), so its device goes that long after the expiry. Every case
 * waits DEAD_DEVICE_MARGIN_DAYS more.
 */
export function deadDeviceCondition(now: Date, graceDays: number): SQL {
  const pastGrace = new Date(now.getTime() - (graceDays + DEAD_DEVICE_MARGIN_DAYS) * DAY);
  const pastShortGrace = new Date(now.getTime() - DEVICE_TOKEN_SHORT_GRACE_HOURS * HOUR - DEAD_DEVICE_MARGIN_DAYS * DAY);
  const unknownBefore = new Date(pastGrace.getTime() - DEVICE_TOKEN_TTL_MAX_DAYS * DAY);
  return or(
    lt(devices.tokenExpiresAt, pastGrace),
    and(eq(devices.shortKeyVersion, devices.tokenVersion), lt(devices.tokenExpiresAt, pastShortGrace)),
    and(isNull(devices.tokenExpiresAt), lt(devices.lastSeenAt, unknownBefore)),
  )!;
}

/**
 * Erases dead devices in batches (at most `batch * maxBatches` per call; the rest waits for the next run) and returns how
 * many were erased. Each batch checks the condition again on the locked rows.
 */
export async function eraseDeadDevices(db: Db, renders: RenderStore, now: Date, graceDays: number, opts: { batch?: number; maxBatches?: number } = {}): Promise<number> {
  const batch = opts.batch ?? 500;
  const maxBatches = opts.maxBatches ?? 20;
  const dead = deadDeviceCondition(now, graceDays);
  let erased = 0;
  for (let i = 0; i < maxBatches; i++) {
    const ids = (await db.select({ id: devices.id }).from(devices).where(dead).limit(batch)).map((r) => r.id);
    if (ids.length === 0) break;
    erased += (await eraseDevices(db, renders, ids, dead)).length;
    if (ids.length < batch) break;
  }
  return erased;
}
