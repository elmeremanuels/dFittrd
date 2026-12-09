/**
 * The Shopify shop's own storefront domain (`settings.primaryDomain`), kept current.
 *
 * The embed posts its answers only to origins that belong to the shop (services/embed.ts): the myshopify.com
 * address and this primary domain. It used to be read once, at install. A shop that connects its own domain
 * later (most do, some only after trying the app) then had a button that opened and never answered. Now it is
 * also read from Shopify's `shop/update` webhook and, at most every ten minutes, when the merchant opens the app.
 */
import { eq } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { shops } from '../db/schema.js';
import { patchSettings, type ShopRow } from '../services/shops.js';

const HOST_RE = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

/** A bare host name (lower case, no port, path or trailing dot), or null for anything else. */
export function primaryDomainHost(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const host = raw.trim().toLowerCase().replace(/\.$/, '');
  return HOST_RE.test(host) ? host : null;
}

/**
 * Stores the shop's primary domain; the myshopify.com address itself (the shop disconnected its domain) removes
 * it. Returns whether anything changed.
 */
export async function storePrimaryDomain(db: Db, shop: ShopRow, raw: unknown): Promise<boolean> {
  const host = primaryDomainHost(raw);
  if (!host) return false;
  const next = host === shop.domain.toLowerCase() ? null : host;
  const current = shop.settings.primaryDomain ?? null;
  if (next === current) return false;
  await patchSettings(db, shop.id, next ? { set: { primaryDomain: next } } : { remove: ['primaryDomain'] });
  return true;
}

/**
 * The shop's own name as the merchant set it in Shopify (the popup's header shows it). Installed shops started with
 * the store handle ("aalter-studio"); the webhook and the admin-open refresh put the real name in ("Aalter Studio").
 */
export async function storeShopName(db: Db, shop: ShopRow, raw: unknown): Promise<boolean> {
  if (typeof raw !== 'string') return false;
  const name = raw.replace(/\s+/g, ' ').trim().slice(0, 120);
  if (!name || name === shop.name) return false;
  await db.update(shops).set({ name }).where(eq(shops.id, shop.id));
  return true;
}

/** At most one look per shop per interval, in this process (the admin can be opened many times a minute). */
export class DomainCheckThrottle {
  private readonly last = new Map<string, number>();
  constructor(private readonly intervalMs = 10 * 60_000) {}

  due(shopId: string, nowMs: number): boolean {
    const prev = this.last.get(shopId);
    if (prev !== undefined && nowMs - prev < this.intervalMs) return false;
    this.last.set(shopId, nowMs);
    if (this.last.size > 5000) this.last.delete(this.last.keys().next().value!);
    return true;
  }
}
