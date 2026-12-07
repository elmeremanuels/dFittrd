# Pilot prospects: shortlist of shops to approach

7 Dec 2026. A grounded shortlist of fashion webshops to approach as pilot (first) customers for the Curtain
size-advice plugin. The profile is taken from what already worked: the live pilot **Bohohippychic** (Shopify, AU,
boho womenswear — `docs/research/phase0-bohohippychic.md`) and the test shop **Nobody's Child** (Shopify, UK, its own
printed cm body chart — `docs/research/second-shop.md`). Read with `docs/STATUS.md` ("The pilot").

**None of these shops has been contacted.** They are candidates chosen by us from public information. As with Nobody's
Child (second-shop.md §"what it is not"), before any public use of a shop's name, logo, photos or renders made from
them, we need the shop's **written permission** (D16). This list is for outreach targeting only.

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

### A. Closest to the proven profile (boho / sustainable cotton womenswear — reference-sell from Bohohippychic & Nobody's Child)

| Shop | Region | Why it matches | Watch out |
|---|---|---|---|
| **Never Fully Dressed** (neverfullydressed.com) | UK | Midi dresses, UK 6–28, fit shown on different body sizes — almost the Nobody's Child profile | Growing fast; confirm it's still Shopify |
| **Christy Dawn** (christydawn.com) | US | Sustainable-cotton dresses, XS–3X — same fabric group (100% cotton) as our test products | US sizing |
| **Boho Beach Hut** (bohobeachhut.com) | AU/US | Boho; cm size chart sits right above "Add to cart" on each product page | Smaller catalogue, but a quick yes |
| **Mila Alexandra** (milaalexandra.com.au) | AU | Boho with bust/waist in cm — same niche *and* country as the live pilot Bohohippychic | Small brand |

### B. Fit-driven (strongest value prop: fit *is* their brand story)

| Shop | Region | Why it matches | Watch out |
|---|---|---|---|
| **Universal Standard** (universalstandard.com) | US | Sizes 00–40, fit-tested on real bodies — lower returns hits their core promise | Larger brand; slower "yes" |
| **Oh Polly** (ohpolly.com) | UK | Figure-flattering dresses where size choice is make-or-break | Verify platform |

### C. Close to home (NL/EU — relationship-first; note: English-only UI today)

| Shop | Region | Why it matches | Watch out |
|---|---|---|---|
| **MUD Jeans** (mudjeans.eu) | NL | Denim = the most fit-critical category there is; sustainable, DTC | Jeans use W/L sizing |
| **Jan 'n June** (jannjune.com) | DE | Sustainable womenswear with cm size charts | German-language shoppers |
| **Sophie Stone / watMooi** (sophiestone.com / watmooi.nl) | NL | Sustainable womenswear multi-brand retailers; many SKUs with size charts | Retailer model (many brands), not a single label — more charts to map |

### D. Technically already pilot-ready (low-hanging fruit)

| Shop | Region | Why it matches | Watch out |
|---|---|---|---|
| **Nobody's Child** (nobodyschild.com) | UK | Already imported and tested in `second-shop.md`: Shopify, own cm body chart, rich product data, 1600×2080 photos — the integration runs today | M&S holds a stake → larger org, a slower decision, but the best-prepared target |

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

External sources used to ground the candidates (profiles change — verify each shop's live platform and size chart):
[Never Fully Dressed dresses](https://www.neverfullydressed.com/en-us/collections/dresses),
[The Curvy Fashionista — size-inclusive indie brands](https://thecurvyfashionista.com/10-size-inclusive-brands/),
[Glam — size-inclusive brands](https://www.glam.com/1088412/best-size-inclusive-fashion-brands/),
[Boho Beach Hut size charts](https://bohobeachhut.com/blogs/news/size-charts),
[Mila Alexandra boho size guide](https://www.milaalexandra.com.au/pages/boho-size-guide),
[Shop Like You Give A Damn — sustainable NL brands](https://www.shoplikeyougiveadamn.nl/blogs/duurzame-mode-merken-winkels-en-webshops/bl-209),
[When Sara Smiles — Dutch sustainable webshops](https://www.whensarasmiles.nl/guide-fijnste-nederlandse-duurzame-kleding-webshops/).
