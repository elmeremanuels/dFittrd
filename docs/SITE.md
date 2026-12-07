# curtain.fit — the marketing site

`apps/site` is the public website for fashion brands at `https://curtain.fit`. It is separate from the
consumer PWA (`app.<domain>`) and the API (`api.<domain>`), and has nothing to do with the product's data.

- **Stack:** a small TypeScript static-site generator (`apps/site/scripts/build.ts`), esbuild for one CSS
  and one JS file, no framework and no runtime dependencies. The output is plain HTML in `apps/site/dist/`.
- **Privacy:** no cookies, no analytics, no third-party scripts, fonts or images. Fonts (Bebas Neue, Poppins)
  come from the Fontsource packages and images from `apps/site/public/img`, all served from our own origin.
  ESLint blocks known tracker and font-CDN hosts in the source.
- **Design:** bold fashion editorial (founder, 7 Dec 2026; docs/DECISIONS.md D37): tall condensed capitals
  (Bebas Neue) for headings, Poppins for text, warm off-white paper with a fine dashed grid, one orange-red
  accent, lilac and mint cards, photos with large round corners, black cards for the heavy sections. The
  stylesheet is in parts under `src/styles/` (`site.css` imports them in order: base, components, home, pages,
  chrome, status, prospect). No dark mode by design.
- **Honesty rules (enforced in the copy and components):** pilot stage is stated openly; the 3D estimate is
  labelled "in development · demo only" (it stays off at real shops until the approval screen exists, PLUGIN.md §2);
  every 3D picture carries an `ESTIMATE` tag and a caption (AGENTS.md rule 3): engine renders say "Estimated drape
  on a standard mannequin. Not a photo, not a guarantee of fit.", viewer screenshots say "Estimated drape on a
  figure built from the entered measurements. Not a photo, not a guarantee of fit."; no testimonials, metrics, customer logos or press; privacy claims
  follow `docs/legal/privacy.md`; Bohohippychic is named as our pilot shop and its logo, product photos and
  our 3D estimates of its garments are shown with its permission (below). No quote of theirs: a quote
  appears only when they write one.


> **7 Dec 2026, founder:** new look for the whole site (D37) and new photos: the CC0 photos are replaced by
> free Unsplash photos with recognisable models (rules in D37 point 4). The prospect pages and the login screen
> take the look from the stylesheet alone. `/og.jpg` is a 1200×630 screenshot of `/og-card.html` (Unsplash photo
> `street-cream-coat`). Where the text below still describes cream paper, Fraunces, hairline
> rules, the house grade or the CC0 set, it is history.

> **2 Dec 2026, founder:** the site no longer names or shows the pilot shop anywhere: no name, logo, product
> photos or 3D estimates made from their photos, and no `/pilot/` page. `partner.showName` and
> `partner.assetsApproved` are `false`, so the build refuses any of their images should one come back; `/og.jpg`
> was regenerated from a CC0 photo (`ogFromPartner = false`). Also 2 Dec 2026: no pricing anywhere on the site (no `/pricing/`
> page, no price on home, FAQ or `/3d/`; `site.price` and `trialDays` removed). Prices go on the tailored investor pages. Five CC0 photos were added (dress rack, fitting
> rooms, striped dress, scarves, crochet dress; WordPress Photo Directory, house grade). Where the text below still
> describes the pilot shop on the site, it is history.

## Commands

```bash
pnpm --filter @curtain/site build      # preview build: renders dist/, checks, lists open decisions and launch gates
pnpm --filter @curtain/site build:release  # the same, but fails while any launch gate is open (use this to publish)
pnpm --filter @curtain/site dev        # build + preview on http://localhost:4321
pnpm --filter @curtain/site typecheck
pnpm --filter @curtain/site lint
```

The build fails on a broken internal link or anchor (including same-page `#` links), a missing image variant,
an absolute (`http(s)://` or `//`) image URL, any image file over 250 KB, a page without exactly one `<h1>`, or a
reference to a third-party script, stylesheet or font. It prints the decisions that are
still open (see below). The site is part of `pnpm check` through the normal `build:apps`, `typecheck` and
`lint` steps.

## Pages

Every page below is built twice (D39): in English at its path, and in Dutch under `/nl/` (`/nl/how-it-works/` …).
Write texts as `L('English', 'Nederlands')` from `src/lib/i18n.ts`, inside `meta()`/`body()` (never in a module-level
constant), and links as English paths: the builder moves them under `/nl/` on a Dutch page. Image alt texts have a
Dutch twin (`altNl` in `src/data/images.ts`). Scripts on the page read `<html lang>`. The 404 and the OG card are
built once.

| Path | What |
|---|---|
| `/` | Home: hero (with the real size result on a phone), contents, intro, three-line strip, marquee, 01 how it works, 02 the fitting room (the photo-real finish of our test dress next to an example conversation with the shopping assistant whose answers come from `client/assistant.ts`; D38), 03 for your team (console screens and the install path), 04 privacy, 05 FAQ, journal, waitlist CTA |
| `/how-it-works/` | Shopper walkthrough (5 steps, demo-shop screens) and the merchant side (install, charts, approve 3D, totals) |
| `/3d/` | The garment engine and the 3D estimate, with synthetic renders only: the photo-real finish and the 3D view it came from, the live 3D figure with presets and sliders (no face scan, no render service; data in `src/data/figure.ts`, shared with `/status/`), M and L side by side with the measured checks, the grey mannequin's S/M/L as the proof of grading (D38) |
| `/why/` | Sizes are a guess; returns; less shipping; privacy |
| `/privacy-promise/` | The privacy ledger: device / our server / what the shop sees |
| `/faq/` | Twelve questions |
| `/about/` | Who we are |
| `/journal/` | Three story teasers, each marked "Coming soon" |
| `/waitlist/` | Waitlist and contact form (opens the visitor's e-mail app; no backend) |
| `/status/` | Unlisted (noindex, not in the sitemap, nav or contents; no page links to it): plain product status of the plugin and the 3D engine. Names no shop (founder, 2 Dec 2026). A vertical road of checkpoints with the steps between them and the horizon, from before the first code (an undated line for the idea, research and sketches, then the clickable prototype of May 2026) to the founder’s target (horizon by mid-May 2027; `road` in `src/pages/status.ts`, corrected there). A month is named once: checkpoints of the same month sit under one month heading (`roadmap()` groups them; founder, 3 Dec 2026). Section order since 3 Dec 2026: at a glance, the picture so far, try it yourself, checked photos, the road, fewer returns, the shopper, the 3D engine, new, shop setup. The page shows no invitation bar and no waitlist button (`header` in `src/lib/layout.ts`) and leaves the sales paragraph of the assistant note out (`assistantNote({ figures: false })`). Also on the page: a returns chart (returns per 100 online fashion orders without Curtain and after each checkpoint: a projection from Coresight’s 24.4 baseline, half of it for size or fit by assumption, each step removing about a sixth of the size returns left; sources in the chart’s table, `returnsChart`), the shopper flow, an interactive 3D figure, startable from a face photo read on the device (MediaPipe face landmarker and hair segmenter, Apache-2.0, served from `/mp/`: skin, hair and eye colour and a hairstyle indication; the photo is not uploaded; models fetched by `pnpm --filter @curtain/site models` into the git-ignored `apps/site/.models`; the site CSP allows `wasm-unsafe-eval` and `blob:` images for this) (sliders for height, shoulders, bust, waist and hip redraw the realistic body of `@curtain/garment-viewer` `mountFigureView`, with the D30 base layer, a hair picker and a skin slider from light to deep; the body asset is served from `/models/`), the engine's five real-garment results, what is new and the shop setup steps. It is the public base page for investors: no financial figures (those go on tailored pages). The figure is a lazy same-origin chunk (`assets/chunks/figure3d-*.js`, three.js, about 170 KB gzip) loaded only on this page. "Try it yourself" (where the render endpoint `infra/hostinger/api/render.php` answers) walks one step at a time: first woman or man (the figure and the starting sizes), then measurements (with arm length), a live face scan (its button works once a face is in view) with "Upload a selfie" next to it (always shown since 4 Dec 2026), then the avatar and the shop's garments on it ("Back to 3D" on the avatar opens the measurements, "Back to my avatar" returns; the bust goes to the render as one word, D32) (D31; one photo by Nano Banana 2 through fal.ai, checked for shape on the device, kept on the device), with a shopping-assistant example above the garments (fixed questions, rule-based, nothing sent). Pictures of the progress (3 Dec 2026): small pictures at two checkpoints of the road (`pics` on a checkpoint), a strip of five made-up test people under the example (`peopleStrip`; generated faces, no real persons), a before-and-after of a fault the test found (`caughtPair`, section 04) and the picture's own progress per month (`progressStrip`, section 02: the prototype's drawn silhouette of May 2026, redrawn from its own code, the drawn 2D figure and the grey mannequin of November 2026, the lifelike figure and the avatar of December 2026; the two early pictures are in `public/img/history/`). Those from `.tryon/` are left out in a checkout without that folder. Only then, and only after the shopper presses the button, a picture of the 3D figure and the head cut-out are sent; without the endpoint nothing is sent and the rail shows pre-made pictures. The rail's garments are a pilot shop's, shown with its permission and unnamed; their pictures live in the git-ignored `apps/site/.tryon/`. Facts come from `docs/STATUS.md`, `docs/LAUNCH-RUNBOOK.md` and `docs/research/phase0-bohohippychic.md`: update `STATUS_DATE` and the data in `src/pages/status.ts` together |
| `/credits/` | Bohohippychic images ("courtesy of Bohohippychic, used with permission"), every stock photo with photographer, source and licence, our own screens and renders |
| `/legal/` | Privacy policy, terms, imprint, cookies — "Coming soon" where legal review is pending |
| `/404.html` | "Wrong size." |

Also generated: `sitemap.xml`, `robots.txt`, `og-card.html` (the source of `public/og.jpg`, not indexed).

Content lives in `apps/site/src/pages/*.ts` and `src/data/content.ts` (FAQ, journal). The open founder
decisions are all in `src/data/site.ts`.

## Private prospect pages (D33, D34)

One page per prospect at `/nl/<slug>` and `/en/<slug>`, behind that prospect's password, and one open page with the
founding offer at `/nl/founding` and `/en/founding`. Nothing of a prospect, and no price, is in this repository or in
the web root.

| Where | What |
|---|---|
| `src/prospects/content.ts` | The content schema and `problems()`, which stops the build on a missing text, a figure without a source, a file that is not in the asset folder or a rate that is not a fraction |
| `src/prospects/shared.ts` | The three shared files (`pricing.json`, `founding.json`, `evidence.json`), their check, and the placeholders (`{price}`, `{termMonths}`, …) the build fills in texts |
| `src/prospects/pages.ts`, `src/data/strings.ts` | The brand and investor templates, the founding page, the password screen, and the fixed words in Dutch and English. Dates, the projection and the road come from `src/pages/status.ts` |
| `src/client/roi.ts` | The calculator (also used at build time, so the page reads the same without script) |
| `scripts/prospects.ts` | Called by the build: reads `CURTAIN_PROSPECTS_DIR` (else `fixtures/`), writes `dist-private/prospects/` and `dist/assets/current.json` |
| `infra/hostinger/api/gate.php` | The gate: password, signed cookie, limits, files, the open counter |
| `infra/hostinger/tools/prospect-access.php` | Makes the passwords (run by hand, writes outside any git checkout) |
| `infra/hostinger/tools/local-router.php` | Stand-in for `.htaccess` under `php -S`, for the tests |

```bash
CURTAIN_PROSPECTS_DIR=/path/to/private-repo pnpm --filter @curtain/site build:release
node scripts/site-gate-check.mjs           # the gate from the outside, with the made-up prospects (needs php)
node scripts/site-prospect-leak-check.mjs  # nothing of a prospect in the public build (and, with the variable set, in git)
php infra/hostinger/tools/prospect-access.php /path/to/private-repo /path/outside/git [--only slug,slug]
```

The private repository holds `prospects/<slug>.json` (one file per prospect, texts as `{ "nl": …, "en": … }`),
`assets/<slug>/` (a deck up to 15 MB, a brand's logo; lower-case file names), the four shared files `pricing.json`,
`founding.json`, `evidence.json` and `offer.json` (the offer on brand pages, D39), and optionally `leak-allow.txt` and `leak-also.txt` (words besides the prospects' names that must
not show up in public, one per line). In a text, `*…*` marks the words set in the accent style; in the shared files
`[name](https://…)` makes a link and `{name}` is a placeholder (an unknown one stops the build).

A brand file says the reader's `currency` (EUR, AUD, GBP or USD), `pricing` (`plans`, or `custom` for a shop above the largest
plan) and the starting values of the worked example (`roi`: revenue, return rate, margin; what size advice changes
comes from `evidence.json`). Optional: `install` replaces the text of the first step for a shop on neither platform;
`logo` (a png, webp or jpg in `assets/<slug>/`), `founder` (`name`, `role`) and `quotes` (their own public words
about the problem: `text` verbatim, `lang`, `translation`, `who`, `source`, `date`) write the page to one person
(D39). Never put a quote on a page that was not checked word for word against its source.
An investor file has `market`, `team` and `ask` (`ask.useTitle` replaces "Use of funds" when the ask is not money);
the problem, the comparison, the product, the state of affairs and the plans are the same on every investor page.

To change a price, a term or the number of places left: edit `pricing.json`, `offer.json` or `founding.json`, build, and upload the
private tree. `founding.urgentResponseTime` stays `{ "nl": "", "en": "" }` until the response time is confirmed.

**Upload (Hostinger, by hand).** Two things, kept apart:

1. the public site as before (`dist/`, `.htaccess`, `api/*.php`) into `public_html/`;
2. the folder `dist-private/prospects/` and `prospect-access.json` into `curtain-private/`, next to `public_html/`
   (where the render key already is). `curtain-private/` must be writable by PHP: the gate makes `gate.secret`,
   `gate-limits.json` and `gate-opens.log` there. Never upload `passwords.txt`.

A public upload does not break the private pages: the gate reads the current stylesheet and script names from
`assets/current.json`. A private upload is needed when a prospect's content or the templates change.

**After each upload, check on curtain.fit:** `/nl/<a real slug>` shows the password screen; `/nl/no-such-name` shows
the same screen; a wrong password is refused; the right one opens the page; `/nl/founding` and `/en/founding` open
without a password; `/p/<slug>/<file>` in a private window gives the 404 page; `/api/gate.php` gives the 404 page; `/status/` and `/` are unchanged. A 503 names
what is missing on the server. `curtain-private/gate-opens.log` then has one line per unlock and per opened page.

## Launch gates (the release build refuses until all are cleared)

`build:release` fails while any of these is open in `apps/site/src/data/site.ts`:

1. **`partner.nameApproved`** — **cleared** (8 Nov 2026). Bohohippychic has granted permission to use its
   name, logo, product photos and the 3D bundles derived from them, on the website and in demos
   (`partner.permissionSource`: "founder statement 8 Nov 2026, written confirmation held by founder";
   DECISIONS.md, REFINEMENT.md B1). `partner.assetsApproved` is true for the same reason. Should the
   permission ever be withdrawn: set `partner.showName: false` (every page then says "an Australian boho
   label", with no name, link or logo) and `partner.assetsApproved: false`; the build then fails on every
   page that still shows one of their images or one of our 3D estimates built from their photos (every image
   `images.ts` marks `partnerDerived`), and on `/og.jpg` (made from their photo, `ogFromPartner`), which lists
   what to replace.
2. **`partner.estimatesReviewed`** (REFINEMENT B2) — **cleared** (2 Dec 2026, founder: "3D schattingen zijn goed"). The founder has looked at our 3D estimates of their garments
   (`renders/azure-estimate*`, run 17b; `renders/skirt-estimate*`, run 17d) next to their photos on `/`, `/3d/` and
   `/pilot/` and signs them off for a public page under Bohohippychic's name. Known gaps: the azure estimate has a
   square neck and short puffed sleeves where the dress has a V-neck and 3/4 sleeves; the skirt estimate is a
   narrow tube without the slit or tiers. Either set it to true, or take the estimates off those pages (the gate
   only applies while a page shows one).
3. **`legalName`, `company.address`, `company.registration`** (and `company.vat` if registered) — the identity
   behind the waitlist. GDPR Art. 13 requires it as soon as the site collects e-mail addresses; it fills the
   imprint and the "Who is responsible" line of the waitlist notice on `/legal/#waitlist`. **Cleared** (2 Dec 2026):
   the founder's sole proprietorship (Elmer Emanuels, KvK 84318392), confirmed by the founder.
4. **`mailboxReady`** — `hello@curtain.fit` (or whatever `contactEmail` is) exists and receives mail. **Cleared**
   (2 Dec 2026, founder: the mailbox works).
5. **`waitlistNoticeReviewed`** — **cleared by the founder's own approval** (2 Dec 2026), not by a lawyer; the founder
   accepted that risk and a legal review stays advisable. The gate was meant as: a lawyer has read the waitlist notice on `/legal/#waitlist` (controller,
   purpose, consent as legal basis, retention "12 months after public launch or on request", rights, the right
   to complain to the Autoriteit Persoonsgegevens or another supervisory authority).

## What the founder must fill in before launch

Edit `apps/site/src/data/site.ts` (the build lists whatever is still `null`):

1. **`contactEmail`** — set to `hello@curtain.fit`. Create that mailbox (Hostinger e-mail, or a forwarder)
   before launch, or change it. The waitlist form sends to it.
2. **`privacyEmail`** — optional; falls back to `contactEmail`.
3. **`responseTime`** — e.g. "two working days"; shown on the waitlist page when set.
4. **`legalName`** — company legal name for the footer and imprint. The imprint also needs the address,
   registration number and VAT number (edit `src/pages/legal.ts`).
5. **`trialDays`** — trial length (7 days in code, 14 in the listing draft). Until set, the site says the
   trial length is confirmed at launch.
6. **`partner.status`** — update when the pilot is live on Bohohippychic's store.
7. **Bohohippychic:** their images are in `public/img/partner/` (photos and logo) and `public/img/renders/`
   (`azure-estimate*`, `skirt-estimate*`: our estimates of the Azure Palm Baby Doll Dress, run 17b, and the
   Crimson Wildflower Maxi Skirt, run 17d, both accepted pending founder review, REFINEMENT B2). The
   official logo file came from their site's header (`bhc-logo.png`); replace it if they send a vector
   version. A quote is only added when they write one and sign it off; there is no quote slot until then.
8. **Legal:** the product privacy policy and terms are drafts; `/legal/` says "Coming soon" until a lawyer
   has reviewed them. The waitlist needs a short website privacy notice (a first version is on `/legal/#waitlist`).
9. **Optional:** a founder name, bio and portrait for `/about/`; one sourced statistic on fit returns for
   `/why/` (with the link); a Dutch version (only the short strings first).

### Images

The strongest pictures lead: Bohohippychic's product photos (home hero, the intro, the pilot teaser, the
lookbook, `/pilot/`, `/why/`, `/waitlist/`), our 3D estimates of their garments (home 02 and 05, `/3d/`,
`/pilot/`) and the demo-shop screens. Their photos are shown as published on their shop (800×1200),
resized to 600 and 800 px wide, without a colour grade; the estimates are clean renders of the viewer
(`spikes/garment-engine/viewer`, size 12 on the M mannequin, labels hidden), cropped to 2:3. Every 3D picture
carries the `ESTIMATE` tag and caption, and its credit says it was made from Bohohippychic's photos.

Since 7 Dec 2026 the stock photos are eleven free Unsplash photos (Unsplash Licence, not Unsplash+): people in
street style, clothes rails, fabric and a curtain, chosen as one warm series (D37). They are only cropped and
scaled, never graded or retouched. Rules for a photo with a recognisable person: no visible brand logo, and no
quote, recommendation or caption that makes the model speak for Curtain. `scripts/photos.py` fetches the
originals listed in `scripts/photos.json` (cached in the git-ignored `.photo-cache/`) and writes the web
versions and their sizes; the credit of each photo is in `src/data/photo-credits.json` and its alt text in
`src/data/images.ts`.

Everything is AVIF + WebP under a 230 KB budget per file; the build fails above 250 KB. Each image appears on at
most two pages and never twice on one page. To swap a stock photo: change its entry in `scripts/photos.json`, run `python3 apps/site/scripts/photos.py`, then
update `src/data/photo-credits.json` and the alt text. For another image: replace the files (keep the widths listed in
`src/data/image-sizes.json`, AVIF and WebP), then update
`partnerProducts` (Bohohippychic) and the alt text in `src/data/images.ts`. The build refuses Bohohippychic
images and our estimates built from them while `partner.assetsApproved` is false, and their logo while
`partner.showName` is false.

Rights: the founder's statement covers Bohohippychic's product photos as published. They show identifiable
models; that rests on Bohohippychic owning the photos (or being allowed to sublicense them, model releases
included), which the founder confirms with them in the written permission.

## Deploying to curtain.fit

The site runs on the founder's VPS next to `app.` and `api.`, behind the same Caddy; Hostinger is only
the registrar and DNS. The deploy workflow builds and publishes it (docs/DEPLOY.md):

- **DNS at Hostinger** (hPanel → Domains → curtain.fit → DNS / Nameservers → DNS records): `A` records for
  `@`, `www`, `app` and `api` → the VPS IPv4 (and `AAAA` → its IPv6, if it has one). Remove Hostinger's
  default parking records for `@` and `www` first. Check with
  `dig +short curtain.fit www.curtain.fit app.curtain.fit api.curtain.fit`.
- **Caddy** (`infra/Caddyfile`): `{$DOMAIN}` serves the `site` volume (`/srv/site`, read-only) with the
  shared security headers, a same-origin CSP (`style-src-attr 'unsafe-inline'` only for the image crops,
  `form-action 'self' mailto:` for the waitlist form), `X-Frame-Options: DENY`, one-year immutable caching
  for `/assets/*` and `/fonts/*`, one day for `/img/*` (so a replaced photo is gone within a day), an hour
  for `og.jpg`, the icons, `robots.txt` and `sitemap.xml`, `no-cache` for HTML, one URL per page (`/pilot`
  redirects with 308 to `/pilot/`) and `/404.html` with status 404. HSTS from the apex does not extend to
  subdomains (the mailbox hosts are Hostinger's). `www.{$DOMAIN}` redirects permanently to the apex. Pinned by
  `apps/api/src/caddy-site.test.ts`; the deploy validates the Caddyfile in CI and on the server
  (`infra/scripts/caddy-validate.sh`, docs/DEPLOY.md).
- **Build:** the workflow's **site** job runs `pnpm --filter @curtain/site build:release`. While a launch gate
  is open the build refuses; the job then warns ("curtain.fit not published"), lists the open gates in the
  run summary, and the deploy ships app and api without the site. The site never blocks the plugin.
- **Publish:** `scripts/deploy.sh` uploads `SITE_DIST` to `/opt/curtain/site/releases/<tag>/` and
  `infra/scripts/deploy.sh --site-release` copies it into the `site` volume: every file except the pages
  first (hashed CSS/JS, fonts, images), then each HTML page through a rename, then it prunes files that
  belong to neither this release nor the previous one. The site release is recorded with the image and web
  release, so `rollback` puts the previous site back too. A failed site publish, or `https://curtain.fit/`
  not answering, only logs a warning; the previous site stays up.
- **By hand** (from a laptop with ssh access): build with `build:release`, then
  `SITE_DIST=apps/site/dist scripts/deploy.sh deploy` with the usual variables (docs/DEPLOY.md, "From a laptop").

Until the first site release is published, `https://curtain.fit` answers 404 (the volume is empty).

## After launch

- Submit `https://curtain.fit/sitemap.xml` in Google Search Console (DNS TXT verification at Hostinger;
  no tracking script needed).
- Re-shoot the product screenshots when the plugin UI changes: `node apps/site/scripts/product-shots.mjs`
  (runs `pnpm demo`, uses only the synthetic `aalter-studio-2` garment, never the azure bundle, whose texture is
  shop-derived; the header of the script lists what it arranges in the browser for the approval screen).
- Regenerate `public/og.jpg` after changing the hero: screenshot `/og-card.html` at 1200×630.
