/**
 * imageCap precedence (D35 cap, made plan-aware for D34): per-shop operator override >
 * plan `includedImages` (once the founder sets it) > server default. `includedImages` is undefined in
 * PLAN_SPECS today, so the default path is the live behaviour; the plan path is proven here by setting it.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { PLAN_SPECS } from './billing/plans.js';
import type { ShopRow } from './services/shops.js';
import { imageCap } from './services/usage.js';

const env = { AI_REALISM_MONTHLY_CAP_PER_SHOP: 50 };
const shop = (plan: 'free' | 'curtain', settings: Record<string, unknown> = {}): ShopRow => ({ plan, settings }) as unknown as ShopRow;

describe('imageCap precedence', () => {
  afterEach(() => {
    delete PLAN_SPECS.curtain.includedImages;
    delete PLAN_SPECS.free.includedImages;
  });

  it('falls back to the server default when nothing else is set (unchanged behaviour)', () => {
    expect(imageCap(env, shop('curtain'))).toBe(50);
    expect(imageCap(env, shop('free'))).toBe(50);
  });

  it('uses the plan includedImages once the founder sets it', () => {
    PLAN_SPECS.curtain.includedImages = 150;
    expect(imageCap(env, shop('curtain'))).toBe(150);
    // A plan without a number still falls through to the default.
    expect(imageCap(env, shop('free'))).toBe(50);
  });

  it('the per-shop operator override wins over the plan number and the default', () => {
    PLAN_SPECS.curtain.includedImages = 150;
    expect(imageCap(env, shop('curtain', { monthlyImageCap: 7 }))).toBe(7);
  });

  it('ignores a non-positive override or plan number', () => {
    PLAN_SPECS.curtain.includedImages = 0;
    expect(imageCap(env, shop('curtain', { monthlyImageCap: 0 }))).toBe(50);
  });
});
