/**
 * D63: what one shown AI picture of "See it on me" costs. Every paid picture is one row (`render_tries`); the device
 * says once whether it passed its shape check and was shown. From that:
 *  - the merchant sees pictures made, shown and refused, the cost per shown picture and the first-try pass rate;
 *  - the device is told how many tries a picture gets (`maxTries`): two where this garment is known to pass on the
 *    first try (a third try is then rarely needed and never worth its price), else three.
 * Shop and product only: no device, no picture, nothing about the shopper.
 */
import { and, eq, gte, lt, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { renderTries, type RenderTryKind } from '../db/schema.js';
import { dayEnd, dayStart } from '../lib/time.js';

/** Decided first tries needed before a garment's own pass rate is trusted. */
export const TRIES_SAMPLE = 10;
/** First-try pass rate from which two tries are enough. */
export const TWO_TRIES_FROM = 0.8;
/** A try the device never reported is not waited for longer than this (a closed tab). */
const OUTCOME_WINDOW_MS = 60 * 60_000;

/** D65: the server's own times of one try, in ms; `outlineMs` is null when the outline never came (a paid picture nobody got). */
export interface ServerWaits {
  editMs: number;
  outlineMs: number | null;
  serverMs: number;
}

/** D65: the device's times of one try, in ms (see `RenderOutcomeRequestSchema`). */
export interface DeviceWaits {
  tryMs?: number | undefined;
  tapMs?: number | undefined;
}

const ms = (n: number | null | undefined): number | null => (n == null || !Number.isFinite(n) ? null : Math.max(0, Math.round(n)));

export async function recordTry(
  db: Db,
  t: { shopId: string; productId: string | null; kind: RenderTryKind; attempt: number | null; model: string; costUsd: number; at: Date; waits?: ServerWaits },
): Promise<string> {
  const waits = t.waits ? { editMs: ms(t.waits.editMs), outlineMs: ms(t.waits.outlineMs), serverMs: ms(t.waits.serverMs) } : {};
  const [row] = await db
    .insert(renderTries)
    .values({ shopId: t.shopId, productId: t.productId, kind: t.kind, attempt: t.attempt, model: t.model, costUsd: t.costUsd, at: t.at, ...waits })
    .returning({ id: renderTries.id });
  return row!.id;
}

/**
 * The device's yes or no for one try, once, within the hour after the picture, with how long the shopper waited (D65).
 * Returns false for an unknown, decided or stale try (the device shows nothing different either way).
 */
export async function decideTry(db: Db, tryId: string, shown: boolean, now: Date, waits: DeviceWaits = {}): Promise<boolean> {
  const rows = await db
    .update(renderTries)
    .set({ outcome: shown ? 'shown' : 'refused', decidedAt: now, tryMs: ms(waits.tryMs), tapMs: ms(waits.tapMs) })
    .where(and(eq(renderTries.id, tryId), eq(renderTries.outcome, 'pending'), gte(renderTries.at, new Date(now.getTime() - OUTCOME_WINDOW_MS))))
    .returning({ id: renderTries.id });
  return rows.length > 0;
}

/** How many tries the device makes for a picture of this garment and kind: 2 once it is known to pass first time, else 3. */
export async function maxTriesFor(db: Db, productId: string | null, kind: RenderTryKind): Promise<number> {
  if (!productId || kind === 'avatar') return 3;
  const [row] = await db
    .select({
      decided: sql<number>`count(*) filter (where ${renderTries.outcome} <> 'pending')::int`,
      shown: sql<number>`count(*) filter (where ${renderTries.outcome} = 'shown')::int`,
    })
    .from(renderTries)
    .where(and(eq(renderTries.productId, productId), eq(renderTries.kind, kind), eq(renderTries.attempt, 1)));
  const decided = row?.decided ?? 0;
  if (decided < TRIES_SAMPLE) return 3;
  return (row?.shown ?? 0) / decided >= TWO_TRIES_FROM ? 2 : 3;
}

export interface PictureCounts {
  made: number;
  shown: number;
  refused: number;
  costUsd: number;
  costPerShownUsd: number | null;
  firstTryPassRate: number | null;
  /** D65: the median wait from the tap to a shown picture, in seconds; null while none reported it. */
  waitMedianS: number | null;
}

const round = (n: number, d: number): number => Math.round(n * 10 ** d) / 10 ** d;

/** The shop's pictures between two UTC days, `to` inclusive. */
export async function pictureCounts(db: Db, shopId: string, fromDay: string, toDay: string): Promise<PictureCounts> {
  const [row] = await db
    .select({
      made: sql<number>`count(*)::int`,
      shown: sql<number>`count(*) filter (where ${renderTries.outcome} = 'shown')::int`,
      refused: sql<number>`count(*) filter (where ${renderTries.outcome} = 'refused')::int`,
      cost: sql<number>`coalesce(sum(${renderTries.costUsd}), 0)::float8`,
      firstDecided: sql<number>`count(*) filter (where ${renderTries.attempt} = 1 and ${renderTries.outcome} <> 'pending')::int`,
      firstShown: sql<number>`count(*) filter (where ${renderTries.attempt} = 1 and ${renderTries.outcome} = 'shown')::int`,
      waitMedianMs: sql<number | null>`percentile_cont(0.5) within group (order by ${renderTries.tapMs}) filter (where ${renderTries.outcome} = 'shown' and ${renderTries.tapMs} is not null)`,
    })
    .from(renderTries)
    .where(and(eq(renderTries.shopId, shopId), gte(renderTries.at, dayStart(fromDay)), lt(renderTries.at, dayEnd(toDay))));
  const made = row?.made ?? 0;
  const shown = row?.shown ?? 0;
  const cost = Number(row?.cost ?? 0);
  const firstDecided = row?.firstDecided ?? 0;
  return {
    made,
    shown,
    refused: row?.refused ?? 0,
    costUsd: round(cost, 2),
    costPerShownUsd: shown > 0 ? round(cost / shown, 3) : null,
    firstTryPassRate: firstDecided > 0 ? round((row?.firstShown ?? 0) / firstDecided, 3) : null,
    waitMedianS: row?.waitMedianMs == null ? null : round(Number(row.waitMedianMs) / 1000, 1),
  };
}
