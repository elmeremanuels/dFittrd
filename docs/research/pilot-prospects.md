# Pilot prospects: who to approach, and how to check them

7 Dec 2026. The profile of a fashion webshop to approach as a pilot (first) customer for the Curtain size-advice
plugin, the checks to run per shop, and a reusable outreach note. The profile is taken from what already worked: the
live pilot **Bohohippychic** (Shopify, AU, boho womenswear — `docs/research/phase0-bohohippychic.md`) and the test
shop **Nobody's Child** (Shopify, UK, its own printed cm body chart — `docs/research/second-shop.md`). Read with
`docs/STATUS.md` ("The pilot").

**No candidate shop has been contacted.** As with Nobody's Child (second-shop.md §"what it is not"), before any
public use of a shop's name, logo, photos or renders made from them, we need the shop's **written permission** (D16).

## The profile (ICP) — why these shops

From the two shops that already work, a good pilot shop is:

1. **On Shopify or WooCommerce.** The importer reads `/products.json`; both existing shops are Shopify, which is the
   proven path. WooCommerce is supported (release v1) but unproven against a real store.
2. **Womenswear in return-prone categories** — dresses, tops, skirts, trousers, outerwear. Fit/size is the return
   driver there, which is exactly what the plugin removes. (Men's sizing exists but is behind a flag, not the pilot
   path — STATUS.md.)
3. **Publishes its own size chart in cm** (bust/waist/hip). `second-shop.md` showed a merchant's own chart moves the
   advice by a whole size versus a template, and the plugin must let the merchant chart win — so a shop with a clear
   published chart is both a better fit and a faster integration.
4. **Rich, structured product data and large photos** (composition, model size worn, wearing length; images ≥1600px).
   Nobody's Child was picked partly for 1600×2080 photos; this matters for the later 3D/realism layer, not for v1.
5. **Independent DTC, small-to-mid size.** Big enough to feel return pain and have traffic, small enough to say yes
   without an enterprise procurement cycle.

Two constraints that shape *who* to approach first:

- **The interface is English-only today (D21).** English-language storefronts (UK/US/AU/IE, or EU shops happy to run
  an English overlay) are the fastest path. NL/BE/DE shops are good for a founder-led, relationship-first approach but
  mean an English overlay for local shoppers until the UI is localised.
- **Billing in the pilot.** A Shopify custom-distribution app cannot bill through Shopify (D17), so a pilot is invoiced
  outside Shopify or waived. Not an outreach blocker — it actually makes "free pilot" an easy opening offer.

## The three hard filters (verify per shop before outreach)

- [ ] Platform is **Shopify or WooCommerce** (view-source / `/products.json` responds).
- [ ] Publishes a **size chart in cm** (bust/waist/hip) — note the URL.
- [ ] **Womenswear**, with a meaningful share of dresses/tops/skirts/trousers (not accessories/footwear-only).

## Shortlist

The named shortlist is **not in this repository**. This repository is public, and a prospect's name in a commit is a
leak even when the site never shows it (D33; `scripts/site-prospect-leak-check.mjs` fails on it). The list lives with
the private prospect content, next to the prospect pages. What was learned from checking the first ten candidates on
7 Dec 2026, without the names:

- **Check for an existing size helper first.** Two of the ten already ran a size-recommendation tool on the product
  page, and two earlier prospects did too. Look in the page source of a clothing product page, not only the home page.
- **Check that the shop is still open.** One of the ten showed the platform's "store unavailable" page.
- **Check the list you already have.** One of the ten was a prospect already.
- **A shop named in this repository cannot get a prospect page**: the leak check reads the tracked files. That rules
  out the test shop of `second-shop.md` unless its name is taken out of the repository first.
- **Size against the ICP of the prospect pages** (shops with EUR 0.3 to 5 million in revenue, fewer than 2,000
  size-advice users a month). Five of the ten were well above it and go on the "price to measure" path.

## Outreach note (reusable, EN)

> Subject: a free pilot to cut your size-return rate
>
> Hi [name],
>
> I'm building Curtain, a size-advice add-on for [Shopify/WooCommerce] fashion shops. A shopper enters their height
> and weight (or measurements) and gets a size recommendation under your size picker — computed **on their own device**.
> No body photo or measurement ever reaches your store or our servers; that's the whole design.
>
> Shops like yours lose a lot to size-driven returns. I'd like to run a **free pilot** on [shop] for a few weeks and
> show you the effect on your return rate.
>
> It installs without touching your theme, and it reads your own size chart — so the advice follows *your* sizing,
> not a generic table. Could I show you a 10-minute demo on your own products?
>
> [founder]

Keep the privacy line — it is the clearest differentiator and it is literally true (hard rule 1: body photos never
leave the device). Only name or show another shop (e.g. the live pilot) once that shop has given written permission.

---
References: `docs/research/second-shop.md` (ICP origin, Nobody's Child), `docs/research/phase0-bohohippychic.md`
(live pilot), `docs/STATUS.md` ("The pilot", English-only UI, billing), `AGENTS.md` (hard rule 1, privacy).
