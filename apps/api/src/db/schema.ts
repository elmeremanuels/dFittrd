/**
 * Postgres schema (docs/ARCHITECTURE.md "Postgres (Drizzle)", architecture-panel.md proposal 1
 * "Data model", adjusted by DECISIONS.md: per-(device, shop) pseudonym on pairings, try-on
 * session billing with intent tokens (D7), order_outcomes schema-only, webhook_log with payload.
 *
 * Privacy invariants: `fit_signatures.vector` is the ONLY body data on the server; no table holds
 * a photo, an e-mail, or an IP address. Merchant-facing queries never join on device_id — they go
 * through `pairings.pseudonym` or aggregates with the k-anonymity floor.
 */
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import type { AudienceSource, GarmentPayloadDraft, IncompleteProductDataPolicy, LedgerEntry, LeftOutValue, PairingSource, ProductHeldBack, SdkSurface } from '@curtain/schema';

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
const id = () => uuid('id').primaryKey().default(sql`gen_random_uuid()`);

export const PLATFORMS = ['shopify', 'woocommerce'] as const;
export type Platform = (typeof PLATFORMS)[number];
/**
 * D17: one paid plan, `curtain` (USD 8.99 per month, flat). `free` is the state of a shop without
 * an active subscription (new install, cancelled, declined). Migration 0004 moved the retired
 * `starter` and `pro` values to `curtain` (the old value is kept in `settings.legacyPlan`) and adds
 * a CHECK constraint, so no other value can be stored.
 */
export const PLANS = ['free', 'curtain'] as const;
export type Plan = (typeof PLANS)[number];

export interface ShopSettings {
  brandColor?: string;
  logoUrl?: string;
  /** D45: the "Try it on" button's look on the shop page (merchant settings). */
  buttonColor?: string;
  buttonTextColor?: string;
  buttonShape?: 'pill' | 'rounded' | 'square';
  buttonSize?: 'small' | 'medium' | 'large';
  /** D45: `false` turns "Add to bag" in the popup off (default on). */
  addToCart?: boolean;
  /** D45: `false` turns the size marker on the page off (default on). */
  sizeMarker?: boolean;
  /** D46: `false` turns the shopping assistant in the popup off (default on). */
  assistant?: boolean;
  /**
   * D71: the outfit board in the popup (the shopper puts the suggestions that go with the item on the mannequin, each
   * in its own size, on the device). Off unless the operator switches it on; for now our demo shops only, until the
   * founder has seen it there. Only with the assistant on.
   */
  outfitBoard?: boolean;
  /**
   * D55: where the shopper's own avatar in the garment appears in the product photos: 1–4 (the first … fourth photo),
   * 0 = not shown. Absent: 2. Only with the avatar offered (`avatar`, operator).
   */
  avatarPhotoSlot?: number;
  adsEnabled?: boolean;
  siteUrl?: string;
  /** Shopify: the storefront's primary domain host (e.g. `shop.example`), read at token exchange. */
  primaryDomain?: string;
  /**
   * Extra storefront origins the standalone embed may `postMessage` to (docs/STANDALONE.md §2),
   * e.g. a headless storefront. Exact origins (`https://shop.example`), set by the merchant.
   */
  embedOrigins?: string[];
  pluginVersion?: string;
  platformVersion?: string;
  /**
   * Shopify, pre-D17 subscriptions only: their usage line item. D17 subscriptions have no usage
   * line; migration 0004 removes this key, so the nightly rollup has nothing to push to.
   */
  usageLineItemId?: string;
  /** Shopify: the subscription created by /shopify/billing/subscribe, until it becomes ACTIVE. */
  pendingSubscriptionId?: string;
  /** First time a trial was offered (ISO date-time); later subscriptions get only the remainder. */
  trialStartedAt?: string;
  /** Set by migration 0004 on shops that were on the retired `starter` / `pro` plans. */
  legacyPlan?: string;
  /** Shopify: subscription status from app_subscriptions/update (`ARRANGED` under custom distribution). */
  subscriptionStatus?: string;
  /**
   * Shopify custom distribution only: the plan arranged with the merchant outside Shopify billing.
   * Set to `curtain` on the first install; the operator sets `free` to revoke it. Survives uninstall,
   * and a reinstall grants exactly this (so uninstall + reinstall cannot undo a revoke).
   */
  arrangedPlan?: 'curtain' | 'free';
  /**
   * The optional 3D estimate in the overlay (D16, D17): off unless switched on by hand for a pilot
   * until 3D pricing is decided. Without it no asset ref is ever handed out.
   */
  garment3d?: boolean;
  /**
   * D42: avatar v3 in this shop's Try it on ("See it on me"). Off unless the operator switches it on; for now our demo
   * shops only, until the privacy texts are cleared by the lawyer (northstar-plan fase A, C).
   */
  avatar?: boolean;
  /** Stripe: customer id (the merchant identity for WooCommerce, D6). */
  stripeCustomerId?: string;
  stripeSubscriptionId?: string;
  /**
   * Fair-use override of the plan's monthly session reference (the daily cap derives from it, D7).
   * Not a billing quota: nothing is billed per session under D17.
   */
  includedSessions?: number;
  /** Retired with D17 (no per-session charge); ignored by planSpec, removed by migration 0004. */
  overageEurPerSession?: number;
  /** Shopify: ISO 4217 currency the subscription is charged in (shopBillingPreferences at subscribe time). */
  billingCurrency?: string;
  /** Shopify, pre-D17 subscriptions: units of billingCurrency per 1 EUR. */
  billingEurRate?: number;
  /** Shopify (D17): units of billingCurrency per 1 USD used for the price, fixed for the subscription. */
  billingUsdRate?: number;
  /** Shopify (D17): the monthly price in billingCurrency as sent to Shopify. */
  billingPrice?: number;
  /** First-run checklist (services/setup.ts): the merchant said the "Try it on" button is on. */
  setupButtonConfirmed?: boolean;
  /** First-run checklist: the merchant said they checked it on their phone. */
  setupPhoneConfirmed?: boolean;
  /** D25 point 7: `false` hides the "Fit by Curtain" wordmark in the popup. Absent: shown. Never the estimate label. */
  showFitByCurtain?: boolean;
  /**
   * Operator-only override of the per-billing-period AI-image cap (realism estimate + hero render).
   * Absent: the server default `AI_REALISM_MONTHLY_CAP_PER_SHOP`. Not a billing quota and not part of
   * the merchant update DTO; a knob for a pilot, like `includedSessions`. The exact per-plan numbers
   * (D34: 50/150/400) stay a founder decision.
   */
  monthlyImageCap?: number;
}

export const shops = pgTable(
  'shops',
  {
    id: id(),
    platform: text('platform').$type<Platform>().notNull(),
    domain: text('domain').notNull(),
    name: text('name').notNull(),
    /** `pk_live_…` — stable public prefix, used by the SDK; identifies the shop in PK-HMAC auth. */
    apiKeyPrefix: text('api_key_prefix'),
    /** scrypt hash of the secret `sk_…` key (Bearer auth). */
    apiKeyHash: text('api_key_hash'),
    /** AES-GCM copy of the secret (needed to verify HMAC signatures). */
    apiKeyEnc: text('api_key_enc'),
    /**
     * HMAC(pepper, secret) — an indexed, deterministic lookup so `Bearer sk_…` auth is one row
     * fetch + one scrypt instead of scrypt over every shop (unauthenticated CPU DoS otherwise).
     */
    apiKeyLookup: text('api_key_lookup'),
    previousKeyHash: text('previous_key_hash'),
    previousKeyEnc: text('previous_key_enc'),
    previousKeyLookup: text('previous_key_lookup'),
    previousKeyValidUntil: ts('previous_key_valid_until'),
    plan: text('plan').$type<Plan>().notNull().default('free'),
    paused: boolean('paused').notNull().default(false),
    /** Stripe subscription id or Shopify AppSubscription gid. */
    billingRef: text('billing_ref'),
    periodStart: date('period_start', { mode: 'string' }),
    settings: jsonb('settings').$type<ShopSettings>().notNull().default({}),
    /**
     * Merchant setting (D24 point 4, D25 points 1 and 2): what happens with a product whose data is
     * incomplete. `let-through` (default) stores and sizes it with a notice; `hold-back` stores it as
     * not ready until the merchant completes it (`products.held_back`). A column of its own, not a
     * key of `settings`, so it is never mixed with the billing and operator keys there.
     */
    incompleteProductData: text('incomplete_product_data').$type<IncompleteProductDataPolicy>().notNull().default('let-through'),
    /** WooCommerce Connect round-trip (D6). */
    connectTokenHash: text('connect_token_hash'),
    connectTokenExpiresAt: ts('connect_token_expires_at'),
    connectState: text('connect_state').$type<'pending' | 'paid' | 'manual' | 'complete'>(),
    installedAt: ts('installed_at').notNull().defaultNow(),
    uninstalledAt: ts('uninstalled_at'),
    /**
     * The last time a live product page loaded the "Try it on" button (GET /v1/sdk/shop from the storefront, not
     * from the theme editor's preview). Ticks the setup step "Turn the button on" by itself: proof the block is
     * really on a published product page, instead of the merchant's word for it (feedback 8 Dec). Throttled to
     * one write an hour.
     */
    buttonSeenAt: ts('button_seen_at'),
    purgeAfter: ts('purge_after'),
    createdAt: ts('created_at').notNull().defaultNow(),
    updatedAt: ts('updated_at').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('shops_domain_uq').on(t.domain),
    uniqueIndex('shops_api_key_prefix_uq').on(t.apiKeyPrefix),
    index('shops_api_key_lookup_idx').on(t.apiKeyLookup),
    index('shops_previous_key_lookup_idx').on(t.previousKeyLookup),
    check('shops_plan_check', sql`${t.plan} in ('free', 'curtain')`),
    check('shops_incomplete_product_data_check', sql`${t.incompleteProductData} in ('let-through', 'hold-back')`),
  ],
);

export const shopifySessions = pgTable('shopify_sessions', {
  id: text('id').primaryKey(),
  shopId: uuid('shop_id')
    .notNull()
    .references(() => shops.id, { onDelete: 'cascade' }),
  shopDomain: text('shop_domain').notNull(),
  /** AES-GCM encrypted offline access token. */
  accessTokenEnc: text('access_token_enc').notNull(),
  scope: text('scope'),
  isOnline: boolean('is_online').notNull().default(false),
  /** Expiring offline tokens (A3): when the access token stops working. Null = non-expiring (legacy). */
  expiresAt: ts('expires_at'),
  /** AES-GCM encrypted refresh token of an expiring offline token (rotated on every refresh). */
  refreshTokenEnc: text('refresh_token_enc'),
  /** When the refresh token stops working (90 days when issued; refreshing can shorten it). */
  refreshTokenExpiresAt: ts('refresh_token_expires_at'),
  /** Last successful refresh, for the dormant-shop job and logs. */
  refreshedAt: ts('refreshed_at'),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

export const PRODUCT_STATUS = ['active', 'incomplete', 'archived'] as const;
export type ProductStatus = (typeof PRODUCT_STATUS)[number];

export const products = pgTable(
  'products',
  {
    id: id(),
    shopId: uuid('shop_id')
      .notNull()
      .references(() => shops.id, { onDelete: 'cascade' }),
    externalId: text('external_id').notNull(),
    handle: text('handle'),
    payload: jsonb('payload').$type<GarmentPayloadDraft>().notNull(),
    schemaVersion: integer('schema_version').notNull().default(1),
    category: text('category'),
    priceEur: doublePrecision('price_eur'),
    primaryColorHex: text('primary_color_hex'),
    status: text('status').$type<ProductStatus>().notNull().default('incomplete'),
    score: real('score').notNull().default(0),
    missingFields: text('missing_fields').array().notNull().default(sql`'{}'::text[]`),
    contentHash: text('content_hash').notNull(),
    createdAt: ts('created_at').notNull().defaultNow(),
    updatedAt: ts('updated_at').notNull().defaultNow(),
    archivedAt: ts('archived_at'),
    /** The approved garment asset version shoppers see (D13); null = no 3D view. */
    activeAssetVersion: text('active_asset_version'),
    /**
     * Where the payload's `audience` was read from (`AUDIENCE_SOURCES` in @curtain/schema), when the
     * caller knows it (the Shopify sync, `?audienceSource=` on the merchant PUT). Null: unknown; the
     * men's gate never gates on it (only a known strong source gates).
     */
    audienceSource: text('audience_source').$type<AudienceSource>(),
    /**
     * Set while the product is held back for incomplete data (shop setting `hold-back`): the reason
     * and the payload paths to complete. The product is stored with status `incomplete` and is not
     * handed to shoppers (`asTryGarment`). Null: not held back.
     */
    heldBack: jsonb('held_back').$type<ProductHeldBack>(),
    /**
     * The fabric values the last save left out as not valid (D25 point 1): field and reason, never
     * the value. They are not in the stored payload, so the merchant's product list reads them
     * here. Null: nothing was left out.
     */
    leftOut: jsonb('left_out').$type<LeftOutValue[]>(),
  },
  (t) => [
    uniqueIndex('products_shop_external_uq').on(t.shopId, t.externalId),
    index('products_shop_status_idx').on(t.shopId, t.status),
    index('products_payload_gin').using('gin', t.payload),
  ],
);

export type GarmentAssetStatus = 'awaiting_approval' | 'approved' | 'rejected' | 'superseded' | 'refused';

/**
 * Garment asset versions (docs/ENGINE-HANDOFF.md §Stage 8, D13, D16): one row per imported bundle.
 * The files live under ASSET_DIR/<shopId>/<productId>/<version>/ and are served as public, immutable
 * static files. Shoppers only ever see `products.active_asset_version`, set by merchant approval.
 */
export const garmentAssets = pgTable(
  'garment_assets',
  {
    id: id(),
    shopId: uuid('shop_id')
      .notNull()
      .references(() => shops.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    version: text('version').notNull(),
    status: text('status').$type<GarmentAssetStatus>().notNull().default('awaiting_approval'),
    qa: jsonb('qa').$type<Record<string, unknown>>().notNull().default({}),
    baseSize: text('base_size').notNull(),
    sizes: text('sizes').array().notNull().default(sql`'{}'::text[]`),
    bundlePath: text('bundle_path').notNull(),
    bytes: integer('bytes').notNull(),
    inputHash: text('input_hash'),
    rejectReason: text('reject_reason'),
    createdAt: ts('created_at').notNull().defaultNow(),
    approvedAt: ts('approved_at'),
    approvedBy: text('approved_by'),
  },
  (t) => [uniqueIndex('garment_assets_product_version_uq').on(t.productId, t.version), index('garment_assets_shop_idx').on(t.shopId)],
);

export const productImages = pgTable(
  'product_images',
  {
    id: id(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    kind: text('kind').$type<'flat_lay' | 'product'>().notNull(),
    url: text('url').notNull(),
    width: integer('width'),
    height: integer('height'),
    processedUrl: text('processed_url'),
    processedAt: ts('processed_at'),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [index('product_images_product_idx').on(t.productId)],
);

export const devices = pgTable(
  'devices',
  {
    id: id(),
    tokenVersion: integer('token_version').notNull().default(0),
    platform: text('platform').$type<'web' | 'ios' | 'android'>().notNull(),
    appVersion: text('app_version').notNull(),
    createdAt: ts('created_at').notNull().defaultNow(),
    lastSeenAt: ts('last_seen_at').notNull().defaultNow(),
    /**
     * D68: expiry of the newest token, stored by register and rotate before the token is signed (its `exp` is this
     * moment rounded down to the second). Null on devices from before migration 0015, and set back to null by the
     * trigger `devices_token_expiry_guard` (migration 0015) when token_version changes without it: an api from before
     * D68 that rotates a token. The dead-device prune (services/devices.ts) keeps a device while this plus the
     * rotation grace lies ahead; for null it falls back on last_seen_at plus DEVICE_TOKEN_TTL_MAX_DAYS.
     */
    tokenExpiresAt: ts('token_expires_at'),
    /**
     * D69: the token_version whose key was asked for with `remember: false` (the browser does not keep it): a short key
     * (DEVICE_TOKEN_SHORT_TTL_HOURS) that may rotate for DEVICE_TOKEN_SHORT_GRACE_HOURS past its expiry only, so the
     * dead-device prune takes the device a few days after its last visit. Written by register and rotate with the
     * version they hand out (null for a long key). The newest key is short only while this equals token_version: a
     * rotation by an api that does not know the column (D68, during a deploy or after a rollback) hands out a long key and
     * bumps the version, so the long rules hold again. Only read together with a stored expiry.
     */
    shortKeyVersion: integer('short_key_version'),
  },
  (t) => [
    index('devices_last_seen_idx').on(t.lastSeenAt),
    index('devices_token_expires_idx').on(t.tokenExpiresAt),
    // D69: the prune's short-key clause compares two columns, which no plain index serves; without this one the hourly
    // pass reads the whole table (every long key in its grace lies in that clause's range).
    index('devices_short_key_expires_idx').on(t.tokenExpiresAt).where(sql`${t.shortKeyVersion} = ${t.tokenVersion}`),
  ],
);

export const fitSignatures = pgTable('fit_signatures', {
  deviceId: uuid('device_id')
    .primaryKey()
    .references(() => devices.id, { onDelete: 'cascade' }),
  version: integer('version').notNull(),
  vector: real('vector').array().notNull(),
  quality: real('quality').notNull(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

export const pairings = pgTable(
  'pairings',
  {
    deviceId: uuid('device_id')
      .notNull()
      .references(() => devices.id, { onDelete: 'cascade' }),
    shopId: uuid('shop_id')
      .notNull()
      .references(() => shops.id, { onDelete: 'cascade' }),
    /** HMAC(pepper, device + shop): what the merchant side sees instead of a device id. */
    pseudonym: text('pseudonym').notNull(),
    source: text('source').$type<PairingSource>().notNull().default('link'),
    pairedAt: ts('paired_at').notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.deviceId, t.shopId] }), index('pairings_shop_pseudonym_idx').on(t.shopId, t.pseudonym)],
);

export const trySessions = pgTable(
  'try_sessions',
  {
    id: id(),
    tokenJti: text('token_jti').notNull(),
    /** Idempotency token of the billable fit session (D7); handed to the app on resolve. */
    intentToken: text('intent_token').notNull(),
    shopId: uuid('shop_id')
      .notNull()
      .references(() => shops.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    deviceId: uuid('device_id').references(() => devices.id, { onDelete: 'set null' }),
    surface: text('surface').$type<SdkSurface>().notNull().default('button'),
    /**
     * Origin (scheme + host + port, never path or query) of the merchant page that opened the
     * session. Only used to extend the embed's postMessage targets when it belongs to the shop.
     */
    pageOrigin: text('page_origin'),
    createdAt: ts('created_at').notNull().defaultNow(),
    expiresAt: ts('expires_at').notNull(),
    resolvedAt: ts('resolved_at'),
    /** Set when the first swipe with a fit result arrived — the session became billable. */
    billedAt: ts('billed_at'),
    /** Standalone embed (POST /v1/try/:token/fit-shown): size label + confidence only, never measurements. */
    fitShownAt: ts('fit_shown_at'),
    recommendedSize: text('recommended_size'),
    fitConfidence: real('fit_confidence'),
    /** D47: the shopper pressed "Add size M to bag" in the popup (first press wins), and the size. No order data. */
    bagAddedAt: ts('bag_added_at'),
    bagSize: text('bag_size'),
  },
  (t) => [
    uniqueIndex('try_sessions_jti_uq').on(t.tokenJti),
    uniqueIndex('try_sessions_intent_uq').on(t.intentToken),
    index('try_sessions_shop_created_idx').on(t.shopId, t.createdAt),
    // D68: erasing a device sets device_id to null here; without this every erased device scans the table.
    index('try_sessions_device_idx').on(t.deviceId).where(sql`${t.deviceId} is not null`),
  ],
);

export const swipeEvents = pgTable(
  'swipe_events',
  {
    id: id(),
    deviceId: uuid('device_id')
      .notNull()
      .references(() => devices.id, { onDelete: 'cascade' }),
    shopId: uuid('shop_id')
      .notNull()
      .references(() => shops.id, { onDelete: 'cascade' }),
    productId: uuid('product_id').references(() => products.id, { onDelete: 'set null' }),
    /** GarmentPayload.id (shop-scoped external id). */
    itemId: text('item_id').notNull(),
    clientId: text('client_id').notNull(),
    action: text('action').$type<'love' | 'pass' | 'save' | 'less'>().notNull(),
    sizeRecommended: text('size_recommended'),
    fitScore: real('fit_score'),
    reasons: text('reasons').array(),
    dealIndex: integer('deal_index').notNull().default(0),
    at: ts('at').notNull(),
    receivedAt: ts('received_at').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('swipe_events_device_client_uq').on(t.deviceId, t.clientId),
    index('swipe_events_shop_at_idx').on(t.shopId, t.at),
    index('swipe_events_device_idx').on(t.deviceId),
  ],
);

export const wardrobeItems = pgTable(
  'wardrobe_items',
  {
    deviceId: uuid('device_id')
      .notNull()
      .references(() => devices.id, { onDelete: 'cascade' }),
    shopId: uuid('shop_id')
      .notNull()
      .references(() => shops.id, { onDelete: 'cascade' }),
    productId: text('product_id').notNull(),
    size: text('size').notNull(),
    state: text('state').$type<'saved' | 'bought' | 'kept' | 'returned'>().notNull(),
    updatedAt: ts('updated_at').notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.deviceId, t.shopId, t.productId] }), index('wardrobe_product_idx').on(t.productId)],
);

export const USAGE_KINDS = ['fit_session', 'hero_render'] as const;
export type UsageKind = (typeof USAGE_KINDS)[number];

export const usageEvents = pgTable(
  'usage_events',
  {
    id: id(),
    shopId: uuid('shop_id')
      .notNull()
      .references(() => shops.id, { onDelete: 'cascade' }),
    deviceId: uuid('device_id').references(() => devices.id, { onDelete: 'set null' }),
    productId: uuid('product_id').references(() => products.id, { onDelete: 'set null' }),
    kind: text('kind').$type<UsageKind>().notNull(),
    costUsd: doublePrecision('cost_usd').notNull().default(0),
    /** `intent:<token>` for deep-link sessions, `deck:<device>:<shop>:<item>:<day>` for deck swipes (`erased:<id>` once the device is erased, D68). */
    idempotencyKey: text('idempotency_key').notNull(),
    at: ts('at').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('usage_events_idem_uq').on(t.idempotencyKey),
    index('usage_events_shop_at_idx').on(t.shopId, t.at),
    // D68: as try_sessions_device_idx.
    index('usage_events_device_idx').on(t.deviceId).where(sql`${t.deviceId} is not null`),
    // D68: deck keys of erased devices still carrying the id; empty but for the moment of an erase (scrubErasedDeckKeys).
    index('usage_events_erased_deck_idx').on(t.id).where(sql`${t.deviceId} is null and ${t.idempotencyKey} like 'deck:%'`),
  ],
);

export const usageDaily = pgTable(
  'usage_daily',
  {
    shopId: uuid('shop_id')
      .notNull()
      .references(() => shops.id, { onDelete: 'cascade' }),
    day: date('day', { mode: 'string' }).notNull(),
    fitSessions: integer('fit_sessions').notNull().default(0),
    heroRenders: integer('hero_renders').notNull().default(0),
    costUsd: doublePrecision('cost_usd').notNull().default(0),
    /** When the nightly rollup pushed this day to Shopify appUsageRecordCreate / Stripe meter. */
    pushedAt: ts('pushed_at'),
    pushedSessions: integer('pushed_sessions').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.shopId, t.day] })],
);

/** D63: the AI picture steps of "See it on me", and what became of one try's picture on the device. */
export const RENDER_TRY_KINDS = ['avatar', 'wear', 'turn_side', 'turn_back'] as const;
export type RenderTryKind = (typeof RENDER_TRY_KINDS)[number];
export const RENDER_TRY_OUTCOMES = ['pending', 'shown', 'refused'] as const;
export type RenderTryOutcome = (typeof RENDER_TRY_OUTCOMES)[number];

/**
 * D63 (migration 0013): one row per paid picture of "See it on me", so the cost per SHOWN picture is known (a picture
 * the device's shape check refuses is paid for and never shown). Shop and product only: no device, no picture, nothing
 * about the shopper. `outcome` starts `pending`; the device reports `shown` or `refused` once (`POST /v1/renders/outcome`).
 */
export const renderTries = pgTable(
  'render_tries',
  {
    id: id(),
    shopId: uuid('shop_id')
      .notNull()
      .references(() => shops.id, { onDelete: 'cascade' }),
    productId: uuid('product_id').references(() => products.id, { onDelete: 'set null' }),
    kind: text('kind').$type<RenderTryKind>().notNull(),
    /** 1 to 3 as the device counts them; null from a device older than D63. */
    attempt: smallint('attempt'),
    model: text('model').notNull(),
    costUsd: doublePrecision('cost_usd').notNull().default(0),
    outcome: text('outcome').$type<RenderTryOutcome>().notNull().default('pending'),
    at: ts('at').notNull().defaultNow(),
    decidedAt: ts('decided_at'),
    /**
     * D65 (migration 0014): how long the shopper waits, in ms; null on rows from before. The api's own: `editMs` the
     * picture at fal (both models when the second one was asked), `outlineMs` its outline (null when it never came: a
     * paid picture nobody got), `serverMs` the request from its handler's start (after the upload) until it was booked.
     * The device's, with its verdict: `tryMs` from its request to the verdict (upload and download included), `tapMs`
     * from the tap.
     */
    editMs: integer('edit_ms'),
    outlineMs: integer('outline_ms'),
    serverMs: integer('server_ms'),
    tryMs: integer('try_ms'),
    tapMs: integer('tap_ms'),
  },
  (t) => [index('render_tries_shop_at_idx').on(t.shopId, t.at), index('render_tries_product_kind_idx').on(t.productId, t.kind)],
);

/** Kinds of billing anomaly (carry-over #7); mirrored by `BILLING_ANOMALY_KIND_NAMES` in @curtain/schema. */
export const BILLING_ANOMALY_KINDS = ['cap_reached', 'spike'] as const;
export type BillingAnomalyKind = (typeof BILLING_ANOMALY_KINDS)[number];

/**
 * One row per shop, UTC day and kind (migration 0003). Shop-level counters only: no device id,
 * no product, no size (D3). `cap_reached`: sessions refused because the day's cap was full
 * (`denied_sessions`). `spike`: the day's billed sessions went above the anomaly threshold.
 * Written by services/usage.ts (`checkDailyCap`, `noteBilled`).
 */
export const billingAnomalies = pgTable(
  'billing_anomalies',
  {
    shopId: uuid('shop_id')
      .notNull()
      .references(() => shops.id, { onDelete: 'cascade' }),
    day: date('day', { mode: 'string' }).notNull(),
    kind: text('kind').$type<BillingAnomalyKind>().notNull(),
    billedSessions: integer('billed_sessions').notNull().default(0),
    deniedSessions: integer('denied_sessions').notNull().default(0),
    threshold: integer('threshold').notNull().default(0),
    trailingAverage: real('trailing_average').notNull().default(0),
    firstAt: ts('first_at').notNull().defaultNow(),
    lastAt: ts('last_at').notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.shopId, t.day, t.kind] })],
);
export type BillingAnomalyRow = typeof billingAnomalies.$inferSelect;

export const RENDER_STATUS = ['queued', 'running', 'done', 'failed', 'expired'] as const;
export type RenderStatus = (typeof RENDER_STATUS)[number];

export const renderJobs = pgTable(
  'render_jobs',
  {
    id: id(),
    deviceId: uuid('device_id')
      .notNull()
      .references(() => devices.id, { onDelete: 'cascade' }),
    shopId: uuid('shop_id')
      .notNull()
      .references(() => shops.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    size: text('size').notNull(),
    tier: text('tier').$type<'heroOptIn'>().notNull().default('heroOptIn'),
    consentAcknowledgedAt: ts('consent_acknowledged_at').notNull(),
    videoSeconds: integer('video_seconds'),
    provider: text('provider'),
    model: text('model'),
    status: text('status').$type<RenderStatus>().notNull().default('queued'),
    costUsd: doublePrecision('cost_usd').notNull().default(0),
    latencyMs: integer('latency_ms'),
    /** Local volume paths (RENDERS_DIR); deleted after RENDER_RETENTION_HOURS. */
    personPath: text('person_path'),
    resultPath: text('result_path'),
    videoPath: text('video_path'),
    retentionHours: real('retention_hours').notNull().default(24),
    error: text('error'),
    createdAt: ts('created_at').notNull().defaultNow(),
    startedAt: ts('started_at'),
    finishedAt: ts('finished_at'),
    expiresAt: ts('expires_at').notNull(),
  },
  (t) => [index('render_jobs_device_idx').on(t.deviceId), index('render_jobs_expires_idx').on(t.expiresAt)],
);

export const ledgerEntries = pgTable(
  'ledger_entries',
  {
    id: id(),
    deviceId: uuid('device_id')
      .notNull()
      .references(() => devices.id, { onDelete: 'cascade' }),
    shopId: uuid('shop_id').references(() => shops.id, { onDelete: 'set null' }),
    /** For the merchant ledger view (hero renders only); never joined back to the device for merchants. */
    productExternalId: text('product_external_id'),
    kind: text('kind').$type<LedgerEntry['kind']>().notNull(),
    payloadSummary: jsonb('payload_summary').$type<LedgerEntry['payloadSummary']>().notNull(),
    inputs: text('inputs').array(),
    at: ts('at').notNull().defaultNow(),
  },
  (t) => [index('ledger_device_at_idx').on(t.deviceId, t.at), index('ledger_shop_kind_idx').on(t.shopId, t.kind, t.at)],
);

export const webhookLog = pgTable(
  'webhook_log',
  {
    id: id(),
    platform: text('platform').$type<Platform | 'stripe'>().notNull(),
    shopId: uuid('shop_id').references(() => shops.id, { onDelete: 'set null' }),
    shopDomain: text('shop_domain'),
    topic: text('topic').notNull(),
    externalId: text('external_id'),
    /** Provider event id (X-Shopify-Webhook-Id / Stripe event id) for idempotency. */
    eventId: text('event_id'),
    /** Full payload kept for replay. Shopify customer PII never arrives (we hold none; GDPR topics are no-op). */
    payload: jsonb('payload').$type<unknown>().notNull(),
    status: text('status').$type<'received' | 'processed' | 'failed' | 'ignored' | 'duplicate'>().notNull().default('received'),
    error: text('error'),
    receivedAt: ts('received_at').notNull().defaultNow(),
    processedAt: ts('processed_at'),
  },
  (t) => [uniqueIndex('webhook_log_event_uq').on(t.platform, t.eventId), index('webhook_log_shop_topic_idx').on(t.shopId, t.topic)],
);

/**
 * Order attribution (D7) — schema only, OFF by default. If enabled later: HMAC of the order id,
 * no customer fields, never per-session size/score back to the merchant page.
 */
export const orderOutcomes = pgTable(
  'order_outcomes',
  {
    id: id(),
    shopId: uuid('shop_id')
      .notNull()
      .references(() => shops.id, { onDelete: 'cascade' }),
    productId: uuid('product_id').references(() => products.id, { onDelete: 'set null' }),
    orderIdHmac: text('order_id_hmac').notNull(),
    size: text('size'),
    outcome: text('outcome').$type<'ordered' | 'kept' | 'returned'>().notNull(),
    at: ts('at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('order_outcomes_uq').on(t.shopId, t.orderIdHmac, t.productId)],
);

/**
 * Frozen merchant analytics and cohort cells (launch-readiness finding 1): the first answer for a closed calendar
 * month, served from then on so the same question never has two answers. Aggregates only (each cell cleared the k
 * floor or is empty); no device id, no signature, no row-level data.
 */
export const analyticsSnapshots = pgTable(
  'analytics_snapshots',
  {
    shopId: uuid('shop_id')
      .notNull()
      .references(() => shops.id, { onDelete: 'cascade' }),
    kind: text('kind').$type<'swipes' | 'fit_sizes' | 'abandoned' | 'cohort'>().notNull(),
    /** '' for the merchant tables; the product id for cohort cells. */
    scope: text('scope').notNull().default(''),
    /** Calendar month, YYYY-MM (UTC). */
    period: text('period').notNull(),
    payload: jsonb('payload').$type<unknown>().notNull(),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.shopId, t.kind, t.scope, t.period] }), index('analytics_snapshots_kind_scope_idx').on(t.kind, t.scope)],
);

/**
 * One-time sign-in links into the web console (inventory S2) and the sessions they are exchanged
 * for. Neither table holds a token: only `sha256` of it, so a copy of the database signs nobody in.
 */
export const consoleLinks = pgTable(
  'console_links',
  {
    id: id(),
    shopId: uuid('shop_id')
      .notNull()
      .references(() => shops.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    createdAt: ts('created_at').notNull(),
    expiresAt: ts('expires_at').notNull(),
    /** Set by the one exchange that wins; a link with a value here is spent. */
    usedAt: ts('used_at'),
  },
  (t) => [uniqueIndex('console_links_token_hash_uq').on(t.tokenHash), index('console_links_shop_created_idx').on(t.shopId, t.createdAt)],
);

export const consoleSessions = pgTable(
  'console_sessions',
  {
    id: id(),
    shopId: uuid('shop_id')
      .notNull()
      .references(() => shops.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    createdAt: ts('created_at').notNull(),
    expiresAt: ts('expires_at').notNull(),
    /** "Sign out" in the console. */
    revokedAt: ts('revoked_at'),
  },
  (t) => [uniqueIndex('console_sessions_token_hash_uq').on(t.tokenHash), index('console_sessions_shop_idx').on(t.shopId)],
);

export const schema = {
  shops,
  shopifySessions,
  products,
  garmentAssets,
  productImages,
  devices,
  fitSignatures,
  pairings,
  trySessions,
  swipeEvents,
  wardrobeItems,
  usageEvents,
  usageDaily,
  billingAnomalies,
  renderJobs,
  ledgerEntries,
  webhookLog,
  orderOutcomes,
  analyticsSnapshots,
  consoleLinks,
  consoleSessions,
};
export type Schema = typeof schema;
