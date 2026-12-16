# Decisions (ADR log)

Decisions taken when the project was handed over to the AI builder (Nov 2026). Each entry says what was decided, why, and what it rules out. Supporting research lives in `docs/research/`.

## D1 — Name: **Curtain** (renamed from Paskamer, Nov 2026)

The founder asked for every Dutch term to be English. "Paskamer" is Dutch for "fitting room", so the brand needed an English name. The literal translations are taken in this exact market: "Fitting Room" (a Shopify app and several iOS apps), "FitRoom" (fitroom.app, 1M+ users), "Tryroom" (a Shopify try-on app) and "Twirl" (a web dress try-on). "Curtain" has no try-on or sizing product in web searches. It keeps the fitting-room idea and carries the privacy promise in one word: what happens behind the curtain stays there (D3). Tagline: *your private fitting room*. Merchant button: "Try it on".

- Package scope: `@curtain/*`. SDK attribute: `data-curtain-product`. Shopify namespace `$app:curtain`, Woo meta `_curtain_*`. Placeholder domain `curtain.fit` (api., app., media.).
- Known weakness: "curtain" is also a home-furnishing product, so generic search results and some Shopify stores sell curtains. Use the brand with the tagline or a wordmark, never the bare word in ads.
- Dutch stays available as a translation (SDK `nl` strings, Shopify `nl.json`, Woo `nl_NL.po`) for Dutch shoppers and merchants. English is the default everywhere. *Superseded by D21 (15 Nov 2026): the interface is English only, no Dutch is shipped, and the Dutch files are drafts outside the builds until a translation pack is added.*
- Still to do by the founder: trademark clearance (BOIP/EUIPO/USPTO, classes 9, 35, 42), domains (`curtain.fit`, `getcurtain.com`, `curtain.app`), and app-store and Shopify App Store names. Not legal advice. The earlier naming research stays in `docs/research/naming.md` as history.

## D2 — Monorepo, one backend, one PWA, two plugins

pnpm workspaces. The consumer app stays React 19 + Vite + Tailwind 4 (PWA first; Capacitor shell later behind `src/platform/*`). ONE Node process (Fastify) is the app API, merchant API, SDK host, Shopify app backend and job runner (pg-boss, in-process). ONE Postgres. ONE Caddy for TLS and static files. No Redis, no object store, no separate worker, no second web framework.

Why: a solo founder has to keep this alive. Every extra container is a 3 a.m. failure mode. Judged best on feasibility by all three panel lenses. Runs unchanged on the founder's VPS (Docker Compose) and later on Fly/Railway/Cloud Run.

Rules out: Turborepo, Remix/React Router server for Shopify, MinIO, Valkey, OTel stack, React Native/Expo for v1.

## D3 — Privacy by construction, provable in CI

Handoff §2.2 is non-negotiable: raw photos/video never leave the device.

- The backend has **no route that accepts a user photo**. The only image-accepting route is the opt-in hero render, and its `PersonInput.kind` type has no `'userPhoto'` member — the API client cannot serialise a raw frame.
- Capture runs in a Web Worker; frames never hit storage. One encrypted base frame (AES-GCM, non-extractable WebCrypto key) and one face tile persist in IndexedDB.
- What syncs: the ~80-float fit signature (no face/skin/hair values), swipe events, wardrobe states, pairings. A client-side privacy ledger logs every network write; the server mirrors it.
- Per-(device, shop) pseudonym on pairings; merchants never see a device id, a measurement, or a photo. Merchant aggregates have a configurable k-anonymity floor (default 5 for pilots, raise later).
- Build-time guards: `packages/tryon-providers` is server-only (`"browser": false` + lint rule); any `VITE_*` env containing `KEY`/`SECRET` fails the build; CI greps the web bundle for secret patterns. A Playwright privacy e2e runs onboarding with a fake camera and asserts no image MIME / no request body > 8 KB leaves the page.
- Models, fonts and the SDK are served from our own origin: onboarding makes zero third-party requests.
- GDPR: `DELETE /v1/me` erases everything in one call; `GET /v1/me/export` (Art. 20). Shopify `customers/*` topics are no-op + log (we hold no customer PII); `shop/redact` purges the shop.

## D4 — AI provider strategy

No engine accepts a size chart or fabric metadata; fit and size stay in our deterministic fit engine. Neural try-on is an **opt-in hero render**, never the default path.

- Default render (on-device, Path B): 2D mesh warp of the merchant's flat-lay onto the user's own segmented base frame, per-point ease from the fit result, hem sag from `fabric.drape`. Passes the recognition test without any mesh fitting. Always labelled "estimate".
- Hero render (opt-in, server): `FashnProvider` (tryon-v1.6 flat-lay, tryon-max for hero; no training unless opt-in, 3-day deletion, Apache-2.0 self-hostable sibling for a GPU VPS later). Fallback stub: Google Vertex Virtual Try-On (`virtual-try-on-001`, EU regions documented). Creative fallback stub: Nano Banana via Vertex. **Video**: xAI Grok Imagine (`grok-imagine-video-1.5`, $0.08/s) animates the hero *still* — the raw capture never goes to xAI; this is exactly where the founder saw it shine (fabric motion), not garment transfer.
- Provider order and keys are env-only in `apps/api`. Non-commercial models (IDM-VTON, OOTDiffusion, CatVTON, FitDiT) are banned from the provider registry by lint.
- Before locking providers: 2-week bake-off on ~50 real SKUs incl. dresses and bottoms. See `docs/research/tryon-engines.md`.
- Gemini is therefore not special; the `@google/genai` client-side wiring is removed.

## D5 — Body scan: on-device, MediaPipe, analytic v1

`@mediapipe/tasks-vision` (Apache-2.0, self-hosted assets) Pose Landmarker + multiclass selfie segmenter + Face Landmarker in a worker. v1 measurement = 12 cross-section widths (front) × depths (side) → Ramanujan ellipse girths, blended with a height/weight population prior (Bartol et al. 2022), fused with manual entries by inverse-variance weighting. Confidence mapping reproduces the handoff targets (scan-only ≈ 60 %, scan + agreeing tape ≈ 95 %, conflict → remeasure).

Rules out for v1: SMPL-X (non-commercial licence; commercial licensing now via Max Planck Innovation, unquoted), a trained regressor (BodyM is CC BY-NC; train on consented pilot data later), commercial scan SDKs (all cloud). Mesh fit (Anny, Apache-2.0) + ONNX regressor are post-MVP drop-ins behind the same `measure.ts` interface. Expected v1 accuracy: 3–4 cm scan-only, ~1.5–2 cm fused — adequate for 4–6 cm size steps. See `docs/research/body-scan.md`.

Skin tone: multi-point CIELAB sampling → ITA → Monk Skin Tone class, undertone from hue angle, rule-based 12-season *estimate*, user confirms the swatch.

## D6 — Merchant side: Shopify app + WooCommerce plugin, SDK bundled

- Shopify: managed installation / token exchange via `@shopify/shopify-api` (no hand-rolled OAuth), declarative webhooks in `shopify.app.toml` (incl. the three GDPR topics), metafields in namespace `$app:curtain` so the shop stays source of truth, `bulkOperationRunQuery` for backfill, Billing API usage line with `cappedAmount`. One theme app extension ("Try it on" block) that bundles `sdk.js`.
- WooCommerce: PHP 8.3 plugin; meta box for the §3.1 fields; push on save with HMAC; SDK bundled in the zip (WP.org no-remote-code rule); no telemetry before Connect; HPOS-compatible; `uninstall.php`.
- Merchant identity for Woo: Connect round-trip → Stripe Checkout (the Stripe customer is the identity; no separate login system).
- The app reads garments from **our** backend (synced, normalised), not from the shop's API. One schema, one auth, caching, and it is what makes the merchant console possible.
- `completenessScore(garment)` in `packages/schema` with per-field reasons; a validate dry-run endpoint gives inline feedback in both plugins.

## D7 — Billing unit: the try-on session

One try-on session = one product resolved by one user with a fit result written, idempotent by intent token. Counted identically by Shopify `appUsageRecordCreate` and a Stripe meter. Plugin paid (Starter plan + overage), app free. Below plan → the button still renders; the deep link shows a "shop paused" screen. Never break the merchant's page.

*Changed by D25 point 5 (20 Nov 2026):* below plan the button is hidden. The SDK asks the api whether the shop is paused before it shows a button, and opens nothing on a paused answer. "Never break the merchant's page" stands: an outage never removes a working shop's button.

Order attribution (hidden cart attribute → `order_outcomes`) is schema-ready but **off by default**: it would create a re-identification bridge between our pseudonymous users and the merchant's customer records. If enabled later: disclose in the grant sheet, store only an HMAC of the order id, strip customer fields from webhook payloads, never return per-session size/score to the merchant page.

## D8 — Engines are pure packages with test vectors

`packages/fit-engine` and `packages/taste-engine` are pure TypeScript, zero runtime deps, fully covered by the test vectors in `docs/research/fit-engine-spec.md` and `taste-engine-spec.md`. `packages/schema` (zod) is the single source of truth for every wire type and exports JSON Schema for the PHP plugin.

## D9 — Hosting: founder's VPS first

`infra/docker-compose.yml` with caddy + api + postgres. Web bundle is static files behind Caddy (rsync deploy). GitHub Actions builds the api image. Nightly encrypted `pg_dump`. Moving to managed cloud later is a `DATABASE_URL` change.

## D10 — Honest schedule

The handoff's eight weeks is realistically 12–16 weeks of solo work; the risk is the on-device capture pipeline, not the backend. Sequence: engines → backend + persistence → capture → Path B → first platform end-to-end → second platform → billing → hero render + bake-off.

## D11 — Standalone first: the shop works without the consumer app

The founder wants to start with the plugin alone. The "Try it on" button now opens the full fit
experience in an overlay on the merchant's own page (an iframe on our origin). The overlay has
quick measurements or an optional camera scan, a size recommendation and the per-point fit, and it
selects the chosen size on the product page. Shoppers install nothing. The consumer app (deck,
wardrobe, Style DNA, cross-shop profile) becomes an optional extra and the old QR/deep-link flow
stays behind `data-mode="app"`. The billing unit stays the try-on session: in standalone mode it is
billed when the first fit result is shown (`POST /v1/try/:token/fit-shown`). Measurements never
leave the shopper's browser in this mode. Full contract: `docs/STANDALONE.md`.

## D12 — Own garment engine (revises D4)

We build an image → video → 3D pipeline per product and an on-device fitting renderer. Hosted AI try-on (FASHN and others) stays available as an optional photo finish. Why: hosted try-on ignores size and fabric, and showing size is the product. Per-product processing keeps the cost per shopper near zero. Full plan: `docs/ENGINE-HANDOFF.md`.

## D13 — The merchant owns the views

Front and back photos are required for an asset; detail photos are recommended. The merchant approves every asset before shoppers see it. Why: generated back views and details are where models invent things; one extra photo removes the largest source of error and draws a clear line of responsibility.

## D14 — Video is the separation and measurement engine

The pipeline renders the garment on our own canonical mannequin with a known camera path and a known motion. Garment versus mannequin and the measurement points are both derived from that video. Why: we own the mannequin geometry, so every pixel that is not mannequin is garment, every mannequin ring is a known measurement point, and cloth that moves differently from the body during motion is garment.

## D15 — One anchor vocabulary

Body scan, fit engine, garment asset and renderer all use the same named anchors: the 12 rings (neck, shoulder, chest, underbust, waist, hip, thigh, knee, calf, ankle, upper_arm, wrist) and the lengths (shoulder_to_waist, shoulder_to_hem, waist_to_hem, sleeve, inseam, rise). Why: the size advice and the picture come from the same numbers, so they can never contradict each other.

Amended Nov 2026 (review finding R1): one breadth, `shoulder_width`, joins the vocabulary. The fit point `shoulder` and every size chart's shoulder column are a width across the back (~40 cm), while the ring `shoulder` is the torso girth at the shoulder line (~100 cm). The fit point now maps to `shoulder_width`, so a width gap is never keyed under the girth ring. The asset carries it too: `grading.json` stores a `shoulder_width` target per size (from the chart's shoulder column, with the product's shoulder ease on a body chart), `anchors.json` records it with notional seam points at ±width/2 on the shoulder ring's height, and it drives the size-to-size grading of the yoke: when the chart has no shoulder girth, the `shoulder` ring grades by the width ratio (logged as an estimate), so the yoke's width changes between sizes by that ratio. It does not set the yoke's absolute width. The synthetic base mesh is lofted from the mannequin torso, so its body half-width at the shoulder ring is the mannequin torso's plus clearance (about 21.6 cm on the ring for both spike products, widening to about 26 cm within 0.75 cm of it where the torso meets the arm junction), against chart half-widths of 19.75 cm (aalter-studio-2) and 25 cm (monochrome-03). The `anchors.json` seam points are chart points, not features on the mesh: for aalter-studio-2 they sit inside the mannequin torso (half-width 21.06 cm), for monochrome-03 outside the ring. `spikes/garment-engine/src/grading.test.ts` pins this gap. Placing or scaling the yoke so its half-width is width/2 needs real seam geometry (a reconstruction with seams, or a synthetic build that tailors the yoke) and is open.

## D16 — Assets in file storage behind Caddy; GPU work on a hosted GPU service

The VPS orchestrates and serves; it never runs models. Asset bundles (a few MB per product) live on a disk volume served by Caddy under immutable, versioned paths and are included in the nightly backup. GPU work runs per job on a hosted service that scales to zero, in an EU region. This keeps the spirit of D9 (no object store, small VPS). D3 is unchanged: garment assets are public product data; the shopper's body and photos stay on the device.

Pilot permission (8 Nov 2026): the founder states that Bohohippychic has granted permission to use its name, logo, product photos and the 3D bundles derived from them, on the website and in demos. The founder keeps the written confirmation on file outside the repository (see `docs/REFINEMENT.md` B1).

Amended Nov 2026 (branch `claude/plugin-v1`): until the GPU pipeline runs, bundles are imported by hand (`pnpm --filter @curtain/api asset:import`, or `node dist/scripts/import-asset.js` in the api container). The import checks the bundle (format, at most 3 MB, QA chart agreement, every size of the live chart graded), copies only the five bundle files (never `payload.json`, renders or shop photos) to `ASSET_DIR/<shopId>/<productId>/<sha256-16>/` and records it as `awaiting_approval`; shoppers see only the version the merchant approved (D13). Caddy serves `/assets/*` from the `assets` volume, read-only, immutable, CORP cross-origin, ACAO the app origin, no access log; the volume is in the nightly backup. Until D17 prices 3D, a per-shop switch `settings.garment3d` (off by default, set by hand for the pilot) gates the asset ref on `GET /v1/try`.

## D17 — Price: USD 8.99 per month, flat

Founder decision (Nov 2026). One plan for the standalone plugin at USD 8.99 per month per shop, billed through the Shopify Billing API (Stripe for WooCommerce), in line with flat-priced size apps such as SmartSize. No usage charge per try-on session: the session stays the unit we count (D7) for analytics and abuse limits, and the per-plan daily caps and anomaly alerts stay as fair-use protection. Shops billed in another currency are charged the converted amount through the existing rate table, with USD as the base. The 3D garment engine (D12) is not part of this plan; its pricing is decided after Phase 0.

## D18 — Drape prediction engine fills look parameters, never sizing

Founder request (Nov 2026): once the engine knows how a garment behaves, predict how a related garment drapes ("a silk dress behaves like a silk skirt") and use that to fill gaps in merchant data. We build `@curtain/drape-prior`: a pure, zero-dependency package (D8) that predicts the material (bending, stretch, shear, mass, damping, friction, sheen, opacity) from a hierarchical fabric table calibrated by every GPU asset and anchored by about ten physical swatches, and predicts the cut (flare, off-anchor ease, length behaviour, sleeve volume, depth) from rules, then from approved exemplars of the same cut class or of a shared body region. Material transfers across categories; shape transfers only within a cut class or region (skirt region dress ↔ skirt). The visible shape always comes from simulating the predicted pattern with the predicted material, through the same solver the device ships. A router decides per product between a full GPU run, a predicted asset (stage 1b stills + two-view stage 4t, no stage 2) and stage 4b re-texture.

Why: stage 2 is about 90 % of the ~$1.63 per product, the fabric library's drape values are estimates, and thin categories (12 Skirts full runs on Bohohippychic) need to borrow. Estimated GPU saving on Bohohippychic: about 15–35 % with scraped data, up to about 50 % once merchants confirm the fabric; measured in shadow mode before it is relied on.

What it rules out: prediction never writes into `GarmentPayload` and never feeds `@curtain/fit-engine` (`computeFit` reads `fabric.stretchPct`); predicted anchor girths equal the fit-engine target (D15). Nothing skips a GPU run before gate G1; every predicted asset still needs the stage 1b observation, merchant approval (D13) and the estimate label. No dynamics are fitted to generated motion (it follows the control proxy). No shopper data, no third-party models. Phase 1: rules, logging, shadow mode, coverage-ordered GPU queue; Phase 2: 3D-ready merchant fields; Phase 3: predicted assets live per gated cell. Full design: `docs/PREDICTION-ENGINE.md`.

## D19 — The shopper chooses what is processed on a server; a face photo may go, a body photo never (revises D3 for the face only)

Founder decision (13 Nov 2026). Every mannequin gets a neutral standard face, so the avatar never looks unfinished. The shopper decides what is sent to or processed on a server. The control sits where people look for it: tapping the avatar opens the prompt that explains, per item, what happens ("use my face", "match my skin tone", "scan my body") and where it is processed. Nothing is sent before the shopper says yes in that prompt, and each item can be switched off again there.

What is allowed, only after that yes: a **face photo** (head and neck) may be uploaded for processing into the avatar's face and skin tone. It is encrypted in transit, processed in memory, deleted as soon as the result is returned, never written to storage or logs, never used for training, and never shown or passed to the merchant. The result (face texture, head shape, skin tone) lives on the device like the rest of the profile.

What stays as it was: **body measurements are typed in by hand by default**; the camera body scan stays optional and stays on the device. No route may accept a body photo or body video, with or without consent. Merchants never receive a measurement, a photo or a device id. Every render stays labelled an estimate. Where the device can do the work itself (skin tone, landmarks, fitting the head), it does it on the device, and the server step is used only for what the device cannot do well.

Why: shoppers want to see their own face and skin tone next to the garment, and most accept sending a face photo as long as they never have to send a photo of their body. Before this ships to real shoppers: explicit consent wording, the privacy policy and the merchant data-processing terms need a lawyer's review (face data is biometric or sensitive data in several jurisdictions), and the upload route needs its own abuse limits and a test that proves nothing is stored.

Addition (13 Nov 2026, founder): the prompt itself speaks plain human language, one or two short sentences per item ("We use your photo to draw your face on the avatar. It is deleted right after."). The full legal text is not shown in the prompt; it is one tap away behind a link ("Read the full privacy terms"). The plain text must never promise more than the legal text does.

## D20 — Skin tone in the hero render, a remembered photo, men's garments only with 3D, and who reviews the legal text

Founder decisions (13 Nov 2026), answering the open questions of `docs/research/photo-avatar-plan.md`.

1. **"See it on me" may carry the shopper's skin tone.** The hero render stays opt-in as it is; when the shopper has chosen or confirmed a skin tone, that tone (a colour value, nothing else) may go with the avatar render so the result matches what they see. No photo, no face, no measurement goes with it. This revises D3 for this one value on this one opt-in route; the fit signature still carries no colour data.
2. **The embed may remember the photo for the next visit.** Rule: the face photo result (face tile, face texture, skin tone) may be kept on the device, encrypted, per shop site, so a returning shopper sees themselves at once. The avatar prompt says so in plain language, "Delete my photo" and "Forget me" remove it, and it is never kept on a server.
3. **No men's product goes live with a 2D figure only.** A men's garment is shown with the full experience (male body, 3D drape, men's fit points) or not at all. Until that works, men's products show "Men's clothing: coming soon" in place of the Try it on flow. So the male 3D pipeline (plan slice 8) is part of the scope, not an optional later step.
4. **Naomi reviews the legal text.** The consent copy, the privacy terms draft and the counsel brief go to her; the photo-based face stays behind its flag until she has answered.

## D21 — English first; translation packs later

Founder decision (15 Nov 2026). The shopper and merchant interface is built in English only for now. Other languages come later as translation packs, added without code changes. Until then: no interface text switches on the browser or shop language, and no second language is written in the code. Every interface string lives in one English catalogue per surface, read through a single lookup, so a pack is one more catalogue. The Dutch drafts written so far (avatar prompt, men's "coming soon" line) are kept as source material under `docs/`, not shipped.

## D22 — Head v3 is the default; an AI realism layer comes on top; skin tones must improve

Founder decision (19 Nov 2026), after the look review of head v3 (`docs/reports/claude-head-v3.md`).

1. **Head `neutral-v3` is the default head in the embed's 3D view, as a base.** The build flag `VITE_VIEWER_HEAD=neutral` still gives the old head. Lighting stays `classic` until the founder approves a lighting change.
2. **The 3D mannequin is the base, not the end state.** An AI layer is to turn the 3D render into a realistic image ("from 3D modelling to AI-realistic"). It must keep the garment's cut, size difference and colour from the 3D estimate, stay labelled an estimate (rule 3), use only commercially licensed models (rule 6), and never take a shopper photo of the body (rule 1). A face reaches it only under D19.
3. **Skin tones must look better** than today's flat shading, on the 3D mannequin and the 2D figure, for every Monk tone.

## D23 — Aggregates come in closed calendar months, frozen, with complementary suppression

Engineering decision (19 Nov 2026, branch `claude/analytics-kfloor`), from launch-readiness finding 1: with a free `from`/`to`, a merchant could subtract `[d1, d2]` from `[d1, d3]` and see a group below the k floor (D3). It applies to every k-floored answer: the merchant analytics (`swipes`, `fit-sizes`, `abandoned`) and the shopper cohort (`/v1/fit/cohort`).

- **One period size: the calendar month in UTC.** No route takes a date range for k-floored data. Months are disjoint, so two allowed questions cover the same rows or none. Weeks would show more often but hide far more for a small shop; months and weeks together are not allowed, because a month minus its whole weeks is a few days. Changing to weeks later is one constant and needs care: answers already given in months must not be re-cut.
- **Closed and frozen.** A month is served from 24 h after it ends; the first answer is stored (`analytics_snapshots`) and served from then on. An erasure or a late upload after that changes nothing anyone can see, so "before minus after" is empty. Erasure still deletes the shopper's rows; the stored aggregate never held fewer than K people. Raising `K_ANON` hides months frozen under the lower floor instead of recomputing them.
- **Complementary suppression.** A row or size bucket is shown with at least K distinct shoppers, and the hidden ones of a table together hold at least K, so a total from anywhere (the usage page) minus the shown rows is never a small group. Colour, fabric and the size table are sums of shown cells only.
- **The cohort** is a sum of one frozen, floored cell per shop and closed month, so it changes only by whole months that each cleared the floor. The current month never shows.

Cost: a new shop sees its first analytics on the 2nd of the following month, and small products are hidden more often. Counts inside a shown group (loves, passes, fits, the kept rate) stay as measures of that group, as before. Billing counters (`/v1/merchant/usage`, `usage/anomalies`) keep their daily range: they count sessions, with no shopper attribute. `apps/api/src/kfloor.property.test.ts` attacks all of this with every linear combination of allowed answers.

## D24 — We build the platform; merchants and shoppers fill it

Founder decision (20 Nov 2026), given while answering the open-issues advice (point 10, the WooCommerce product with a fabric but no drape data).

1. **Curtain is a platform.** Where a value or a behaviour is about the merchant's own shop or garments (what happens with incomplete data, fabrics, charts, tape values, wording choices), it is a merchant setting in the dashboard with a sensible default, not a rule we fix in code. Where it is about the shopper, the shopper fills it.
2. **We do not have to prefill everything.** Prefill only what makes the first use work: defaults, and data from public sources (for example a mill's or manufacturer's published fabric data), always marked with where it came from.
3. **A fabric library grows in the background.** Fabrics that merchants enter are kept so that merchants can later pick a fabric from a list. What is shared across shops, and in what form, needs a rule before anything is shared (a merchant's supplier data may be confidential); until then a merchant sees their own fabrics and the public ones only.
4. **Point 10 itself:** a product with an incomplete fabric is let through without the fabric, with a notice, and whether to let through or refuse is a merchant setting.

Not open to a merchant setting: the hard rules of AGENTS.md (shopper data on the device, every render labelled an estimate, the k floor, licences), D19 and D20.

## D25 — Founder answers on the merchant-settings inventory

Founder decisions (20 Nov 2026), answering the open questions of `docs/research/merchant-settings-inventory.md`. Point 1 replaces D24 point 4's wording "without the fabric".

1. **Incomplete fabric: leave out only the missing part.** What the merchant entered (name, blend, a valid stretch) is kept; the product goes through with a notice.
2. **"Hold the product back" is built, but kept out of the first-run steps.** The default is to let the product through.
3. **Fabric sharing sits under "help improve the product".** When the merchant agrees to that, their fabric values are shared anonymously (no shop name, no supplier name, no product). Without it, a merchant's fabrics stay private to the shop. This replaces a per-fabric switch.
4. **Fabric data: do what improves quality fastest.** Engineering reading: first the confirmed stretch and the named choices in the product form and the per-shop fabric table (slice 2), because a wrong stretch is what makes advice wrong; collecting mill data comes after and only from sources whose terms allow it.
5. **Paused plan: the button is hidden.** This changes D7, which kept the button with a "shop paused" note.
6. **The age-range question is removed.** Nothing uses it.
7. **A shop may hide "Fit by Curtain".** The estimate label is not part of that and stays (rule 3). The price at which 3D and the AI layer become switchable is still open (D17).

## D26 — Founder answers on the open-issues advice (second round)

Founder decisions (20 Nov 2026), from the document "Curtain: open punten met advies". The founder follows the advice on every row left empty; the rows below were answered in words.

1. **The Shopify demo app is named "FitCurtain".** It is a custom app for one shop, a demo; the name "curtain.fit" is kept free for the public app.
2. **The price at which 3D and the AI layer can be switched on (D17) is not set now.** It is decided after the trial with printed garments.
3. **A size that is tight but still larger than the body stays drawn** (OI-102). Only a size that cannot be worn is not drawn.
4. **The real-phone test is this week**, one iPhone and one Android. The legal texts go to Naomi today. Both are founder actions.
5. **Male body v2 and its 2D figure are judged after the chino session.**
6. **The risk that a merchant derives one shopper from the analytics with fake shoppers is accepted for the pilot**, with monthly periods (D23). To be revisited before unknown shops are admitted.
7. **Hip height is a field per product**, prefilled per garment kind (skirt: 20 cm below the band), changeable by the merchant. **Where a skirt sits is a fixed rule** (band 2 cm under the navel). **Slit length and weight are optional fields.** From Caron we collect only, for the pilot garments, the hip depth, slit length and weight of the red skirt. **The 2.5 cm pull-on allowance stays fixed.**

On the empty rows the advice stands, among them: the four build items before launch (OI-48, 49, 66, the password hint of OI-99) and the small ones (OI-45, 69, 70, 83, 104, 105); the per-shop face-photo switch as a merchant setting before the face photo goes on (OI-57); no server route for the face photo (OI-65); the AI trial after launch (OI-33) with a monthly cap per shop first (OI-41); men's items wait for a men's shop and a real tee.

## D27 — The live 3D face may stay stylised

Founder decision (20 Nov 2026), on the question raised by `docs/research/realistic-avatar-route.md`: the face in the live 3D view may stay stylised, while the AI realism layer carries the photoreal face in the still. Consequence: the work on the realistic body goes into body shape, skin and lighting first; realistic hair and face geometry are not part of the spike, and the CC-BY hair question does not need an answer now.

## D28 — Hair: own-built, ten hair types in four lengths

Founder decision (21 Nov 2026). The live 3D view gets our own procedural hair (no third-party hair asset), stylised to match the stylised face of D27. Not four styles, but every combination of:

- **Ten hair types**, the common typing scale: 1 (straight), 2A, 2B, 2C (wavy, loose to defined S-waves), 3A, 3B, 3C (curly, loose loops to tight corkscrews), 4A, 4B, 4C (coily, defined coils to tight zig-zag coils with the most volume).
- **Four lengths:** short, chin, shoulder, long. For types 3C to 4C length is also volume: the hair grows out and up, not only down, and shrinks (a "long" 4C is an afro, not hair to the waist).
- **Colour** chosen by the shopper. Hair type, length and colour are shopper choices stored on the device only, like the skin tone; they are never inferred from a photo and never sent to a server.

The founder's reference chart (photos of real people) is a reference only: no photo or part of one is used as a texture or in the repo. The photoreal hair stays with the AI realism layer (D27). Performance bound: the hair adds no more than the body itself to the frame time and asset size; a type and length that does not fit within that is drawn simpler and labelled so in the report.

## D29 — Three AI builders, and Qwen stops at go-live

Founder, 22 Nov 2026. The build work is split across three AI agents.

| Agent | Role |
|---|---|
| Claude | Manager. Plans, writes work orders, merges, decides what goes to `main` and reports to the founder. |
| Google (Antigravity, on the founder's computer) | Supervisor and project manager. Reviews Qwen's work and the visual result, keeps the Linear board in order, and builds the heavy visual work. |
| Qwen (Qwen Code on the founder's computer, under the founder's QwenCloud Token Plan) | Workhorse. Builds the Linear issues labelled `Qwen`. |

- Google works in rounds when the founder's computer is on. It is never a step that Qwen's work waits on.
- Nothing reaches `main` without Claude's check.
- **Qwen is disconnected at go-live.** Before the first production deploy:
  - the Token Plan is cancelled and its keys are deleted in QwenCloud;
  - every Qwen key is removed from the cloud environment's network secrets;
  - Qwen Code is removed from the founder's computer, or its Linear connection is.
  - After that, no `qwen/*` branch is merged.
- Qwen never sees secrets or shopper data. The repo holds neither (D19, AGENTS.md rule 2).
- Qwen's code goes to Alibaba Cloud (Singapore region). That is accepted for the build phase only.

**Update, 22 Nov 2026.** The founder's QwenCloud key is a Token Plan key. It only works on `token-plan.maas.qwencloudapi.com`. Token Plan terms allow interactive use in coding and agent tools only, never automation scripts or headless batch calls. So:

- Claude does not run Qwen headless.
- Qwen runs in Qwen Code on the founder's computer. It takes its issues from Linear itself, like Google in Antigravity, and Linear stays the single point of control.
- Running Qwen from the cloud needs either a pay-as-you-go key on `maas.qwencloudapi.com`, or written permission from Alibaba.


## D30 — Base layer, tape girth, and the view per garment

Founder, 22 Nov 2026, answering the open questions on CUR-17.

1. **The realistic body always wears a plain base layer in the live 3D view:** a simple fitted vest (tank top) and plain briefs, in one neutral colour.
   - Nipples and the genital area are never drawn bare.
   - The garment being tried on replaces the base layer where it covers it: a top replaces the vest, and a skirt, trousers or a dress replaces the briefs.
   - The base layer has no brand, print or texture taken from any third party.
2. **In the final AI-layer render (D27), nipples may show faintly through thin fabric, as they would in real life.** This is tasteful and never explicit. It is part of the AI-layer prompt and is reviewed when that layer is built. It does not apply to the live 3D view.
3. **Girth is measured like a tape measure (OI-141).** At chest and hip the fit uses the tape girth, the convex hull of the section. Elsewhere the loop girth stays. This follows the coordinator's advice.
4. **The starting view depends on the item being tried on.**
   - Each garment type has its own default camera angle. For example, three-quarter for dresses and tops, and front or back where a garment's detail calls for it.
   - A merchant can override it per product later.
   - The shopper can always rotate.

## D31 — The avatar: build first, then meet; a live face scan; arm length

Founder, 3 Dec 2026, after the model comparison of `spikes/realism-v3` (report: `docs/reports/claude/photo-real-finish-test.md`, "Avatar v3").

1. **Order: measurements, face scan, build, and only then the avatar.** The interface shows one step at a time. The 3D figure is the measuring tool for proportions; the shopper meets themselves at the end, and the garments come after that.
2. **The face scan is required for the avatar, not for the size advice.** Without a camera or without a yes, the size advice and the figure work as before.
3. **The scan is live, with the camera; since 4 Dec 2026 "Upload a selfie" sits next to it** (founder: "put the upload selfie button there after all"). The upload gives up the guard named at the end of this point: someone can now send in a photo of another person. The terms of D19 are unchanged (head only, after "Build my avatar", not stored). As decided on 3 Dec: a file upload is not offered up front. It appears only when the camera cannot be opened (no camera, no permission, an in-app browser), as "Choose a photo", so nobody is left without a way to go on; `?upload=1` shows it at once. A live scan also means nobody can send in a photo of someone else; the fallback gives that up for the few who need it.
4. **What leaves the device, and when:** after the shopper presses "Build my avatar", one picture of the 3D figure and one cut-out of the head (face and hair, everything else painted out). Terms of D19: not stored, not logged, not used for training. AGENTS.md rule 1 is unchanged: no body photo leaves the device.
5. **One image model paints head and body in one photograph** (Nano Banana 2, Google, through fal.ai), and the same model puts the shop's garment on that photograph. The earlier route (a copied head, a separate try-on model) is replaced. Every result is still measured against the figure before it is shown.
6. **Arm length is a typed measurement:** from the shoulder tip to the wrist, arm hanging (`BodyInput.armCm`). The default on the page is 0.34 × height; the figure's own arm was 0.355 × height, about 2.5 cm long at 168 cm, which the founder saw by eye.
7. **Where this goes (founder's direction, not built):** the avatar is kept with the shopper's profile, and on a product page the shopper sees themselves in the garment as one of the product photos; the shop chooses its place in the row.
8. **A woman's or a man's figure, asked as the very first step** (founder, 3 Dec 2026: "everyone at the table will want to make an avatar of themselves", and "the very first step must be male or female"). The walk is four steps: who it is for, measurements, face scan, avatar. The page asks "Woman / Man"; the man's figure is the lofted men's mannequin (the realistic body exists for women only), with men's starting sizes S to XL, and the photo is asked for a man in a grey t-shirt and shorts. The rail stays the pilot shop's womenswear: a man can put a garment on to see the engine work, and gets no size advice from it.
9. **Building an avatar may not dead-end.** The camera's guide advises; its button works as soon as one face of a workable size is in view. A failed or declined render is tried again (three tries per call and per avatar; the limits and the budget stop at once). The rule of point 5 stays: a photo that did not keep the figure's shape is never shown.

For the lawyer, with the D19 text: the processor of the head cut-out is now Google (through fal.ai), fal publishes no data region, and BytePlus (ByteDance) was looked at and not used (no selectable EU region; 180 days of retention after a content-filter hit).

## D32 — The photo follows the 3D figure; 20 generates per session; the fitting room next to the cart

Founder, 3 Dec 2026, after a photo that drew a far larger bust than the 3D figure it was made from.

1. **The 3D figure decides the body, also where an outline cannot measure it.** Waist and hips are measured on every photo; a bust that stands out further is not visible in a front outline. So the page sends one word for the bust with the avatar and with every garment (small, medium or full, from the chest and waist girths the figure is drawn from; never a number), and the wording tells the model to keep it. For trousers and skirts the wording also names the waist. Tried on a figure with chest and waist both 100 cm: the old wording drew a full bust two times of two, the new one a modest bust nine times of nine, judged by eye (three avatars, six garment pictures); the waist under a tucked-in t-shirt still comes out too narrow in some tries, which the check refuses.
2. **"Back to 3D" is where the figure can be changed.** From the avatar it opens the measurements; "Back to my avatar" returns without building again. An avatar made with other measurements says so.
3. **At most 20 generates per shop session in the plugin** (not built; the avatar is a test on `/status/` only). The shopper sees how many are left. The 20 counts pictures shown, not our retries; the server keeps its own hard limit; the shop sets the number, 20 is the default.
4. **The fitting room as a serious option next to the shopping cart, not a replacement** (direction, not built). What is added to it is generated in the background; its button sits near "Add to cart".
5. **The shop pays for products and for generations** (direction): a product is prepared once and stored, a plan includes a number of products and of generations a month, and an entry plan without generated pictures can show the drawn 2D figure. Amounts are kept out of this public repository.
6. **Before go-live there is a plan so that not every picture is a paid generate:** `docs/reports/claude/render-cost-plan.md`.
7. **The render endpoint keeps a daily tally** (asked and delivered per kind of call, numbers only), shown by `?ping=1`, so that spending can be traced.

## D33 — Private pages per prospect, behind a password, in Dutch and English

Founder, 5 Dec 2026. Each fashion brand and each investor we approach gets its own page on curtain.fit, at
`/nl/<slug>` and `/en/<slug>`, behind its own password. The founder's handoff asked for a new Next.js site on Vercel;
he chose otherwise in the same session, and where the handoff and this decision differ, this decision holds.

1. **Built in the existing site, on the existing host.** No second web framework, no second hosting account (D2's
   reasoning). Two templates (`apps/site/src/prospects/pages.ts`), one content file per prospect.
2. **The content is not in this repository.** This repository is public; names, figures, the investment ask and the
   pitch deck live in a private repository. The build reads them from `CURTAIN_PROSPECTS_DIR` and writes the pages
   to `apps/site/dist-private/`, which goes next to the web root (`curtain-private/`), never into it. Two made-up
   prospects in `apps/site/fixtures/` let the templates and the gate be tested from this repository alone.
   `scripts/site-prospect-leak-check.mjs` fails when a slug or name shows up in the public build or in a tracked file.
3. **No password is stored anywhere readable.** `infra/hostinger/tools/prospect-access.php` makes the passwords on a
   computer and writes two files outside any git checkout: the hashes (to the server) and the passwords (to the
   founder, once). The passwords listed in the handoff are not used: they have been in a document and in a chat.
4. **The gate** (`infra/hostinger/api/gate.php`): a signed cookie per prospect, 30 days, ended by a new password;
   the pictures and the deck sit behind the same cookie; an unknown name gets the same password screen as a known
   one, at the same speed, so the list of prospects cannot be read from outside (hence no redirect from `/<slug>`);
   five tries per connection per quarter of an hour and sixty in total per minute, no limit per prospect (it would
   let a stranger lock a prospect out); anything missing on the server gives 503 and opens nothing. The connection
   is counted as a keyed hash, never stored as an address.
5. **Figures are shown as what they are.** A figure from another company's product stands under "what comparable
   try-on apps report" with its source; the build refuses a figure without one. A sum on a shop's own numbers is
   labelled an expectation, not measured. The calculator shows its formula and every assumption can be changed.
   Every generated picture carries the estimate label (rule 3).
6. **The privacy text matches D19:** no photo of a body leaves the phone; a face photo only after a clear yes, used
   once and not stored. The handoff's "no photos, ever" is not written.
7. **Dutch and English on these pages only.** D21 (English only) still holds for the app, the plugin and the public
   site. A language switch (Dutch flag, EU flag) keeps the reader on the same prospect.
8. **Counting:** the gate writes one line per unlock and per opened page (time, slug, event; no address) to a file
   in `curtain-private/`. The page says that opening is counted. No third-party analytics.
9. **Try-on on a brand page:** pictures made beforehand from that brand's products, shown at once, plus a link to
   the real demo. No pretended waiting time. Their own products live in the demo is a later, separate step.
10. **Not checked from here:** the rewrite rules on the real host, the visitor address the host reports, write
    permission in `curtain-private/`, and whether the host caches gated files. The founder walks a short list of
    addresses after each upload (docs/SITE.md).

## D34 — What the prospect pages claim, the founding offer and the plans

Founder, 6 Dec 2026 (handoff "positioning, evidence and founding offer"). It changes points 5, 6 and 9 of D33; the
gate, the passwords, the language switch and the design stay as they are.

1. **One product description, the status page's.** Size advice on the shop's own size chart: three questions, a size
   with fit notes; a Shopify theme block and a WooCommerce plugin, built and tested; chart templates per region. In
   pilot. 3D is in the demo only. The templates take the dates, the projection and the road from
   `apps/site/src/pages/status.ts` itself, so a prospect page cannot say another date than the status page.
2. **Three kinds of claim, visibly labelled.** Built: no label. A goal: "goal" or "planned", with its date. A
   projection or a market figure: its label and a link to the source. No result at a Curtain customer is shown until
   a live shop has been measured; until then every block of market figures ends with "Curtain measures its own
   results from the first live shop."
3. **Evidence from a fixed list.** The returns figures as on the status page; another provider's published figures as
   market figures; the comparison with that provider on investor pages only, always with where they are stronger and
   what our own privacy choice costs. A brand page does not name the provider in its text. No pre-made try-on
   pictures on a brand page any more (D33 point 9): a button to the working demo on the status page instead. No
   product photo of a brand until that brand has said yes.
4. **Three shared files, in the private content, not here.** `pricing.json` (the plans, on two meters: size-advice
   users and generated pictures), `founding.json` (the offer to the first shops and the text about the dev team) and
   `evidence.json` (the market figures, the comparison, the calculator's starting values). A text may carry
   placeholders such as `{price}`; the build fills them, so a sentence cannot say another amount than the table. The
   amounts are a proposal, so they stay out of this public repository; `apps/site/fixtures/` holds made-up ones.
5. **The founding offer is one open page**, `/nl/founding` and `/en/founding`: no password, not indexed, not linked
   from the public site. It is built into the private tree (`open/`) and served by the gate, because it shows prices.
   Every brand page links to it. Without a filled-in response time no page shows one.
6. **Privacy text.** The founder asked for "no photo leaves your phone". That holds for size advice, not for the
   picture in the demo (D19: after a clear yes a cut-out of the face goes to the server). The pages say "for size
   advice, no photo leaves the phone" and name the demo as the one exception.
7. **The calculator** is a worked example with the reader's own figures, in the reader's currency (EUR, AUD, GBP or
   USD — GBP and USD added 7 Dec 2026 for the UK and US shops on the prospect shortlist); the plans are priced in the
   currency of the Shopify App Store.
8. **Not built by this decision:** the plans in the product itself. The plugin still bills the single plan of D17.

## D35 — A per-shop picture cap, so the image provider can be switched on

Engineering, 6 Dec 2026 (the STATUS.md prerequisite "a per-shop monthly cap before `AI_REALISM` goes on"). The
realism provider and the garment-unchanged checks already existed; this is the cost guardrail that was missing
before a paid provider could answer real shoppers.

1. **One cap over both picture paths.** The realism estimate (`POST /v1/renders/realism`) and the hero render
   (`POST /v1/renders/hero`) both make one AI image and both now record a `hero_render` usage event, so a single
   per-shop cap counts both. No new usage kind, no new table, no migration.
2. **Counted per billing period, successes only.** The count is the shop's `hero_render` events in its current
   billing period (`periodFor(shop.periodStart)`), so the allowance resets with the billing cycle. An image is
   counted only when it is produced; a refused or failed picture never fills the cap. The realism route recorded
   nothing before this decision — that gap is closed.
3. **A guardrail, not an exact quota.** The check reads the count before the provider call and does not hold a lock
   across it (the call takes seconds), so concurrent requests can overshoot by a handful — bounded by the per-IP
   rate limit (`AI_REALISM_RATE_LIMIT_PER_MIN`, 6/min). This matches the fit-session daily cap's own philosophy
   (`checkDailyCap`): it stops runaway cost, it is not a billing meter.
4. **The number is a default with an operator override, now plan-aware.** `imageCap()` (services/usage.ts) reads,
   in order: the per-shop operator override `shops.settings.monthlyImageCap` (operator-only, like `includedSessions`;
   not in the merchant update DTO), else the plan's `PlanSpec.includedImages`, else the server default
   `AI_REALISM_MONTHLY_CAP_PER_SHOP` (env, default 50). `includedImages` is **undefined** in `PLAN_SPECS` today —
   the deliberate "not decided yet" signal — so the cap still falls through to the server default: identical
   behaviour, with the plan hook in place. The per-plan numbers of D34 (50/150/400) stay a founder decision; once
   decided they slot into `PLAN_SPECS.includedImages` and the enforcement already works, with only the Shopify
   billing line left to add (tracked in docs/NORTHSTAR-BLOCKERS.md, B3).
5. **The shopper sees the advice, not an error.** At the cap the picture is refused with `402 monthly_image_cap`;
   the embed shows a calm "the picture is not available right now, the size advice is unchanged" line (its own
   state, not the generic failure), and the on-device fit advice is untouched. This is the marketing promise of
   D34: size advice always works, the picture is the metered extra.
6. **The live test is done (7 Dec 2026).** One real fal Z-Image render via the TS adapter on the committed pilot
   export: garment fidelity passed comfortably at $0.0065/image (docs/reports/claude/photo-real-finish-test.md). What
   still waits on the founder is an ops decision (turn `AI_REALISM` on in production) and the per-plan cap numbers.

## D36 — Size separation is only claimed where the grade is renderable

Engineering, 7 Dec 2026 (the first live fal run surfaced it, docs/reports/claude/photo-real-finish-test.md). The
fidelity checks refuse a realism image that no longer tells the shown size from its neighbour (`size_difference`). On
the pilot skirt the adjacent-size grade is only ~0.5–0.74 cm at waist/hip, and the model held the render to ~0.75 cm
of the shown size — within the garment-unchanged width tolerance (1.5 cm) yet more than half of that tiny grade, so a
faithful render was being refused.

1. **The constraint is physical, not a bug.** When two sizes differ by well under a centimetre, neither a diffusion
   render nor a human eye can tell them apart in a photo. Promising a per-size picture there is false; refusing the
   picture gives the shopper nothing when the garment itself was rendered faithfully.
2. **Enforce separation only where it is renderable.** New threshold `minSeparableGapCm` (1.5 cm, in
   `FIDELITY_THRESHOLDS`), grounded in the live run: with `sizeSeparationShare` 0.5 and ~0.75 cm model noise, a
   faithful render can only satisfy the check once the grade is ≈ 1.5 cm. Below it a feature passes without a size
   claim; at or above it the check is unchanged. Typical adjacent-size grades (~2.5 cm at the waist) stay enforced.
3. **`SizeSeparation` now reports `separable`** (some feature's grade ≥ `minSeparableGapCm`) alongside `visible`
   (≥ `minVisibleGapCm`). A finely-graded garment yields `separable: false, ok: true`: the picture is shown as a
   garment-faithful estimate, and the size advice (the on-device fit engine) carries the size. The wire shape the
   shopper's client reads is unchanged; surfacing "not size-specific" copy in the panel is a later nicety, not a
   correctness need.
4. **Not weakened for coarse grades.** A render that genuinely drew the neighbouring size on a normally-graded
   garment is still refused with `size_difference` (regression test in `realism.test.ts`).

## D37 — The site's look: bold fashion editorial, real people in the photos

Founder, 7 Dec 2026 ("the look and feel is not on point: this is software for fashion brands, I want to catch their
soul"; a landing page of a fashion shop as the example). It replaces the site's palette and type of 2 and 3 Dec 2026
(skin tones and lilac, Fraunces and Inter) and the "Fitting Room Editorial" design. It covers `apps/site` only: the
public pages, `/status/`, the prospect pages and the login screen. The widget and the app keep their own style.

1. **Type.** Bebas Neue for every heading (tall condensed capitals, up to the width of the page; the HTML keeps
   normal case and CSS sets the capitals) and Poppins 400/500/600 for text. Both are self-hosted from the
   Fontsource packages (SIL Open Font Licence). No italic is loaded: emphasis is weight in text and the accent colour
   in a heading.
2. **Colour.** Paper `#FAF7F2`, ink `#2A2920`, black `#0F0F0F` for the dark cards, one accent, orange-red `#DD340B`
   (`#C22C08` for small text, `#FF5A3C` on black: the same family as the widget's coral, so the product screenshots
   sit well). Lilac `#D9CCF2` and mint `#C9EFE4` only as card grounds. The measured contrast of each pair is in the
   comment above `:root` in `apps/site/src/styles/base.css`; text keeps to 4.5:1, large headings to 3:1.
3. **Shape.** Photos and cards with large round corners, pill buttons, round arrow buttons, small round counts,
   labels between square brackets, black cards with a dashed grid, a moving band of text, and a fine dashed grid
   as the page ground. All drawn in CSS; the example's own logo, photos and texts are not used.
4. **Photos: recognisable models are allowed.** The ten CC0 photos of the earlier design are replaced by free
   Unsplash photos (Unsplash Licence; not Unsplash+), mostly women in street style, plus rails, fabric and a
   curtain: one warm series. Rules: no visible brand logo; a photo is only cropped and scaled; no quote,
   testimonial or recommendation next to a recognisable face, and no caption that makes a model speak for Curtain
   (the licence does not allow an implied endorsement); every photo is credited on `/credits/` with photographer,
   source and licence. The pipeline is `apps/site/scripts/photos.py` (sources in `scripts/photos.json`).
5. **What stays.** The copy and its honesty rules (docs/SITE.md): no customer logos, testimonials or figures that
   are not ours, so the example's row of brand logos has no counterpart. The `ESTIMATE` label and caption on every
   generated picture (AGENTS.md rule 3). One `<h1>` per page, the CSP (no inline style blocks, nothing from another
   origin), and every hook the scripts use.
6. **The prospect pages follow by stylesheet alone.** D34 said their design stays as it is; that sentence lapses
   for the styling, and D34's rules on content stand. The pages already built (v27) are not rebuilt: the gate fills
   in the stylesheet of the day, so they and the login screen take the new look when the public site is deployed.
   That is why `prospect.css` may not count on markup an older page lacks, why the hero photo of a prospect page is
   a decorative CSS background (a curtain, no person: a model next to a prospect's name could read as theirs), and
   why the build keeps shipping the Fraunces and Inter files those pages name in a preload.
7. **Not done here.** New product screenshots and better 3D renders (work in the app and the engine); the engine's
   renders are shown small, in a card, with their label.


## D38 — The fitting room and the software up front

Founder, 7 Dec 2026, after D37: "the combination of assistant and render is what makes it a strong and exclusive
product"; "the look and feel is exactly right, but the software may come forward a little more, so it does not look
like a fashion site only"; and "why does the 3D page not use the latest renders?".

1. **The home page has a chapter for the render and the shopping assistant together** ("The fitting room", 02,
   `apps/site/src/lib/fitting-room.ts`). It replaces the 3D teaser of the home page.
2. **The photo-real finish may be shown on public pages, as a demo with its label**, until now only on `/status/`.
   Only with our synthetic test garment and a generated person (`renders/finish-*`): never a pilot shop's garment
   (2 Dec 2026) and never a real person. Each picture says "AI-enhanced estimate", that the person is generated, and
   "not a photo, not a guarantee of fit" (AGENTS.md rule 3).
3. **The assistant is shown as built.** The example conversation is produced at build time by the functions of the
   status page's assistant (`client/assistant.ts`, step 1: fixed questions, no AI model, nothing sent); a test keeps
   the page and the code the same. Step 2 (questions in plain words, answered by an AI model that knows only the
   shop's catalogue) is named as next, with its estimate of four to eight weeks, and is not drawn as working.
4. **Privacy wording follows the avatar.** Where a page shows the avatar it says that size advice needs no photo and
   that, for the avatar, after a yes, one cut-out of the head is sent once and not stored (D19, D31). "No photos leave
   the phone" becomes "no body photo leaves the phone" on the home page. `/privacy-promise/` and
   `docs/legal/privacy.md` describe the product as it runs at shops, where the avatar is off; both must name the head
   cut-out before the avatar is switched on anywhere but our own test.
5. **`/3d/` shows the newest renders**: the lifelike figure and the photo-real finish first, the live 3D figure with
   its sliders (no face scan, no render service there), and the grey mannequin's S/M/L further down as the proof of
   grading.
6. **The software is shown as software.** Fresh screens of the widget and of the shop's console, shot from
   `pnpm demo` with the synthetic garment `aalter-studio-2` only (`apps/site/scripts/product-shots.mjs`), and the
   install path as a line of interface text. The home page shows the console's setup checklist and its approval
   screen; the approval screen is shown with one version set to waiting, and its caption says so. The console's
   totals are not shown: a demo shop has no real month of figures, and made-up numbers on the site would read as
   ours. D37's look stays.

## D39 — The site in two languages, and brand pages written to one person

Founder, 7 Dec 2026: "make the rest of the site bilingual too"; "on the pages there may be a concrete offer"; "you
researched every company including their pain: personalise the pages even more, with their logo, their pain, their
founders' names or quotes about the pain we solve, so that it really becomes an offer made to measure"; the offer is
"the highest plan for 2 years (commitment, building together) at −10%", and apart from it "picture packs that never
expire, one-off packs, in 3 tiers".

1. **The public site is in English and Dutch.** English stays on the root (`/how-it-works/`), Dutch lives under `/nl/`
   (`/nl/how-it-works/`). Each page is drawn once per language (`apps/site/src/lib/i18n.ts`: `setLang`, `L(en, nl)`);
   links are written as English paths and moved under `/nl/` on Dutch pages by the builder. A language switch in the
   header, `hreflang` alternates and a sitemap with both. The 404 carries both languages. Dutch legal texts say they
   are a translation and that the English text prevails, until a lawyer has seen them.
2. **`/nl/<page>/` and the prospect gate do not collide.** In `.htaccess` a real folder wins over `api/gate.php`, and
   the build refuses a prospect whose slug is the name of a Dutch page. Dutch private pages link to Dutch public pages.
3. **On the private brand pages a person may be named** (until now no names of individual people at brands): their
   founder or owner by name, their own logo, and their own public words about the problem. A quote is verbatim, in
   the language it was said in, with source and date, and a translation on the page in the other language; it is
   never made up, merged or reworded, and none is shown where none was found. The page says the words are about the
   problem and not about Curtain, and that the brand has not recommended us. The logo is served only behind the
   brand's password (`/p/<slug>/…`), as png, webp or jpg (no SVG). On public pages nothing changes: no names, logos
   or quotes of prospects (`scripts/site-prospect-leak-check.mjs`).
4. **The offer replaces the founding block on brand pages.** It comes from a new private file, `offer.json`: the
   offered plan (the largest with a price) for a fixed term at a discount, the monthly price worked out from
   `pricing.json` and rounded to a whole amount, what building it together means, and picture packs bought once that
   never expire, each bigger pack cheaper per picture. A shop above the largest plan gets the same terms on a price
   made to measure. While picture generation is off at shops a pack counts from the day it is switched on; a pack that
   was sold keeps its price. Investor pages get no price of this offer; the open founding page stays as it was.
5. **The packs run on a thin margin on purpose.** A shown picture costs us about USD 0.15 today
   (`docs/reports/claude/render-cost-plan.md`); the largest pack is priced near that and earns its margin once the
   cheaper route is live. Prices may go up or down later, for new packs only.

## D40 — Curtain on the founder's main VPS, behind nginx

Founder, 8 Dec 2026: Black Friday made a new Hostinger KVM 2 (2 vCPU, 8 GB, 100 GB NVMe, Düsseldorf) about a third of
the price of the current one; "KVM 2 is ordered, set it up". The new server takes Curtain first and then the founder's
other apps (moved off the old VPS before 30 Dec), so Curtain no longer has a server of its own (D9 assumed one).

1. **nginx is the edge, Caddy stays whole.** nginx owns 80/443 for every app on the server. For `api.<domain>` and
   `app.<domain>` it does not decrypt: its stream module routes TLS by name to Caddy on `127.0.0.1:9443`, so the
   Caddyfile, its certificates, headers, CSP and tests stay exactly as they are. Port 80 of those names goes to Caddy
   on `127.0.0.1:9080` (ACME http-01, redirect).
2. **The shopper's address survives the extra hop.** nginx adds a PROXY protocol header; Caddy reads it
   (`proxy_protocol` listener wrapper, from private addresses only, others rejected) and passes it on as before, so the
   api's per-IP rate limits (device mint, SDK without a shop) do not collapse into one shared bucket.
3. **Everything server-specific stays on the server.** A compose override (Caddy on loopback, the `edge.d/` mount) and
   one Caddy file in `edge.d/` are installed by `infra/shared-edge/install.sh`; the repo only gains the line
   `import /etc/caddy/edge.d/*.caddy`, which matches nothing on Curtain's own server. A future move back to a server of
   its own needs no code change: leave the override out.
4. **The marketing site stays on Hostinger web hosting**, behind its prospect gate; only `api` and `app` point at the
   VPS. No HTTP/3 and no automatic reboots on the shared server (`docs/DEPLOY.md`, "A server shared with other sites").

## D41 — The WooCommerce demo shop woocommerce.curtain.fit

Founder, 8 Dec 2026: two demo shops to send to the first brands, for screenshots and feedback; "make the shop look
like the current website". This is the WooCommerce one.

1. **On the shared VPS, not on Hostinger web hosting.** The site's `.htaccess` on Hostinger sets a strict CSP
   (scripts from the site only), `X-Frame-Options: DENY` and same-origin COOP/CORP for everything under it, which
   would break WordPress, WooCommerce and the Try it on window. The shop runs in Docker (`wordpress:php8.3-apache`,
   MariaDB 11, WP-CLI) on `127.0.0.1:8081`; nginx terminates TLS on `127.0.0.1:8443` behind the D40 stream router
   (`infra/demo-woo/`). WooCommerce 11.2.2 and Storefront 4.6.2 are the pinned, sha256-checked zips of the e2e.
2. **Made-up brand, real Printful products, nothing for sale.** Founder, same day: "real products, including
   Printful's images, so it feels like a real shopping experience". Aalter Studio sells 12 pieces from Printful's
   public catalogue (`infra/demo-woo/seed/catalogue.mjs`: dresses, tops, a hoodie, a sweater, shorts, a skirt, a
   denim jacket). `build.mjs` reads the public API without an account (`/products/{id}`, `/products/{id}/sizes`),
   takes the sizes and colours Printful really sells (variations colour × size), the colour photos (flattened on
   white, max 1200 px) and the size chart: `measure_yourself` (body bust/waist/hip) for the all-over-print pieces,
   `product_measure` (flat width × 2 = all round) for the blanks. Fabric, stretch, notes and style tags are ours,
   from Printful's product text; fields Printful does not publish (ease, shoulder…) stay empty instead of invented,
   so the scores are 0.74–0.91. Prices and stock are made up. No payment methods, checkout sends you back to the bag
   with a note, `noindex`, no mail out. A black bar on every page says it is a demo; the footer credits Printful for
   the photos and size charts. Open point: we use Printful's product photos without a Printful account; if Printful
   objects, the images are swapped in `catalogue.mjs` and the shop reseeded. The fit data goes through the plugin's
   own `Sanitizer`, exactly like a save of the meta box.
3. **The look of curtain.fit (D37).** A Storefront child theme: Bebas Neue + Poppins self-hosted, paper/ink/orange,
   pill buttons, kickers in orange brackets, the dashed grid, a dark fitting-room band. Dutch by default with an EN
   switch (`?lang=`, cookie) for the shop's own texts; the Curtain button and window stay English (D21).
4. **Connected through the normal Connect path** (manual key, free plan, domain proof via
   `/wp-json/curtain/v1/verify` from the api), run with WP-CLI instead of the button. That run found a deploy bug:
   `infra/.env.example` has empty values with a comment behind them and docker compose read the comment as the
   value, so `STRIPE_SECRET`, `FASHN_API_KEY`, `XAI_API_KEY` and `CORS_ORIGINS` looked set in production.
   `write-env.sh` now drops comments of unquoted values (test in `deploy-guard.test.ts`); the server's `infra/.env`
   was rewritten with the same image and the api restarted.

## D42 — The AI avatar ("See it on me") in the shop, per shop and off by default

Founder, 8–9 Dec 2026 (northstar plan, phase A): the avatar flow that works on /status belongs in the fitting
room the shops open, so the demo shops show a shopper in the garment, not only a size.

1. **One avatar package for both places.** `packages/avatar` (shape checks, face scan, camera, the build loop:
   three tries, keep only a picture that keeps the figure's shape, shrink an oversized head) is used by /status
   (`apps/site`) and by the embed (`apps/web`). The prompts and the fal calls are in `@curtain/tryon-providers`
   (`avatar/`), not in PHP any more.
2. **Two api routes, both behind the shop's switch.** `POST /v1/renders/avatar` (drawn figure + head crop →
   avatar) and `POST /v1/renders/wear` (avatar + the product's first photo → picture). A shop gets them only with
   `settings.avatar = true` (operator switch, demo shops for now) and `AVATAR_RENDERS=1` on the server; a paused
   shop never. The image cap, a per-device day limit (`AVATAR_CALLS_PER_DEVICE_DAY`, 90) and a server day budget
   (`AVATAR_USD_PER_DAY`, 15) stop the bill; every call is in the privacy ledger (`hero_render`, inputs
   `avatarFigure`/`headCrop` or `avatarPicture`, never a photo of the shopper's body).
3. **What leaves the phone.** Only the drawn figure (from the measurements on the device) and a small head crop
   after an explicit opt-in (`avatarOptIn`); the head crop is sent to fal with storage off (`x-fal-store-io: 0`)
   and is not kept by us. The avatar stays on the device (memory, or localStorage when the shopper ticks
   "remember"). Every picture carries the label "AI estimate · not a photo · not a guarantee of fit" burned in.
4. **20 pictures per session** (D32), counted on the device.
5. **Open:** the lawyer's text for the face-scan consent (D19, D20.4) before any real shop gets the switch.

## D43 — The merchant admin is one screen; step 4 ticks only from a live product page

Founder, 8 Dec 2026, after the first own Shopify install: "such a dashboard with settings is overwhelming", the
list said "0 ready" after the sync was done, and the checklist said the block was on the product page while it
was not.

1. **One screen.** "What's left to do": at most three open steps, the next one marked, the rest under "All five
   steps", and one line of numbers (products that give a size, sizes shown this month, plan). Products, size
   charts, plan, settings and the privacy ledger are behind a "More" bar, one at a time.
2. **The list follows the sync.** It looks again every 5 s while it is still changing (max 3 min), after a chart
   is assigned, and when the merchant comes back to the tab.
3. **Proof, not a promise.** `shops.button_seen_at` is written when a live product page loads the button
   (`GET /v1/sdk/shop`, at most once an hour). The theme editor's preview sends `preview=1` and does not count.
   "I have saved it" no longer ticks the step: it changes the text to "open any product page once". The theme
   step opens the editor with the deep link (`addAppBlockId`), as before.

## D44 — A top or a jacket on the avatar comes with a bottom the shopper picks

Founder, 9 Dec 2026, after the first paid render on production: a top was always shown with jeans. "Give a woman
three options with a top (jeans, a plain skirt), a man two (long and short)."

1. **The choice.** Under the picture of a top or a jacket: women Jeans · Skirt · Trousers, men Jeans · Shorts. The
   first is the default (what was drawn before). The words are plain on purpose (mid-blue straight jeans, a
   stone-beige A-line midi skirt just below the knee, black straight-leg trousers, beige chino shorts just above the
   knee): the shop's garment stays the subject, and the legs stay as long as the figure's.
2. **No choice where it adds nothing.** A dress from the shop replaces everything; a skirt or trousers from the shop
   are worn with a plain white t-shirt tucked in, as before.
3. **Cost.** Each pick is one new picture (it counts against the 20 per visit and the shop's images); a pick made
   before comes back from the device without a call. The api refuses a choice the figure is not offered (a skirt
   for a man: 400) and the ledger line names the field.

## D45 — Add to bag from the popup, the chosen size marked on the page, the button's look in the merchant's hands

Founder, 9 Dec 2026: "I want the recommended size to go straight into the cart", "once your sizing is given, a
pointer or text around the advised size on the product page", "the merchant dashboard misses styling options".

1. **Add to bag.** When the page can take a size into the cart, the popup's main button is "Add size M to bag" and
   "Only select size M" sits under it. The SDK selects the size as before, then presses the theme's own add-to-cart
   button of the same product (so the theme's cart drawer, counter and notifications work as always). A Shopify page
   without a usable button gets `/cart/add.js` with the selected variant and then the cart page. A button that stays
   off (sold out) adds nothing: the size is selected and the toast says it. The SDK tells the popup `cart: true` in
   `curtain:context`; without it the popup offers only "Choose size M", as before.
2. **The mark.** After the shopper chose a size in the popup, the SDK puts a "Your fit" tag on that size's swatch and
   one line under the button ("Size M is Curtain's advice for you (an estimate)"). This keeps D3: the size reaches
   the page only through the shopper's own press, nothing is stored on the page, and a reload removes it. A returning
   shopper still sees their size in the size peek, which the page cannot read. (15 Dec 2026: that line only for the
   advised size, which the popup marks `advised: true`; a size picked against the advice (`advised: false`) reads
   "Size M is your own choice, not Curtain's advice."; a message without the flag, from an older embed, gets no line.
   The switch is now called "Mark the chosen size on the page".)
3. **The button's look.** The merchant sets the button colour, text colour, shape (round ends, rounded, square) and
   size (small, medium, large) in the Shopify admin and the console, with a live preview and a warning when the text
   colour is too close to the button colour (contrast under 4.5:1). The popup colour (brand colour) is in the Shopify
   admin too now. `GET /v1/sdk/shop` hands the SDK only what differs from Curtain's own; the SDK accepts only hex
   colours and the known words. The block's "Use my theme's button styling" still wins.
4. **Switches.** "Add to bag from the popup" and "Mark the advised size on the page", both on by default. A page can
   also turn Add to bag off with `data-add-to-cart="off"`.
5. **SDK budget.** 10 KB gzipped instead of 8 KB: this adds 1.6 KB (7.8 → 9.4 KB).

## D46 — The shopping assistant in the popup: three questions, on by default

*Amended by D74 (16 Dec 2026): the three fixed questions became a conversation (chips and typed questions, answered on the device); the colour and "goes with it" answers are the same.*

Founder, 9 Dec 2026: "I still miss the shopping assistant" (the one on the status page). The popup had a tips card,
but the api never switched it on, so no shop showed it.

1. **Three fixed questions**, one answer on screen at a time (as on the status page): "Which size for me?" (the fit
   engine's own result, as before), "Which colours suit me?" and "What goes with it?". No chat model, nothing sent.
2. **Colours.** The face scan of "See it on me" gives the skin's undertone in one word (warm, rosy, olive), kept on the
   device like the avatar (Remember me) and removed with "Delete my avatar". The answer names which of this item's own
   colourways tend to suit it, worded as a guideline. Without a scan it points to the scan, or, where the shop has no
   avatar, gives one plain tip.
3. **What goes with it**: up to four other active products of the same shop and audience with an https product page,
   another kind of garment first; thumbnails through the api's media proxy. Only the shop's own products and links.
4. **On by default**, with a switch "Shopping assistant in the popup" in the Shopify admin and the console.

## D47 — Proof for the merchant: "Added to bag from Curtain", and the size on the order line

Founder, 9 Dec 2026 (roadmap, "go on"): the strongest argument for a shop is that Curtain leads to purchases in the right size.

1. **Counted.** "Add size M to bag" in the popup reports the size label once per try link (`POST /v1/try/:token/bag`:
   the resolving device and its intent token only, first press wins, never billed). The dashboards show "Added to bag
   from Curtain (30 days)" and how many of those were in the advised size (`try_sessions.bag_added_at`, `bag_size`).
2. **On the order line.** On that same press only, the SDK adds the size to the theme's cart form for the moment the
   theme reads it: Shopify `properties[_Curtain fit]` (the underscore hides it in the cart and checkout; the merchant
   sees it in the order), WooCommerce `curtain_fit`, which the plugin stores as order item meta "Curtain fit", shown in
   the order screen and hidden from the shopper's e-mails and account. A size label only, never a measurement.
3. **D3 holds**: the size reaches the shop through the shopper's own press, as with "Choose size M".
4. **Not yet**: reading orders and returns back into Curtain. On Shopify that needs `read_orders` and approval for
   protected customer data; on hold until a real shop wants the returns report.

## D48 — The assistant says "Your size" for what goes with it

Founder, 9 Dec 2026 (roadmap step "assistant step 2", "ja, begin").

1. **Per suggestion, on the device.** Each "What goes with it?" suggestion carries that product's sizable garment data
   (`assistant.pairsWith[].garment`: the shop's own, public chart, as for the product itself). The popup works out the
   size with the same engine and the shopper's own preference and shows "Your size: M (estimate)" under the name.
   Measurements never leave the device; nothing about the suggestions is sent back.
2. **No size where it cannot be told**: an incomplete product, nothing that fits well, no fit point the profile can
   score, and never for a men's item (no size without the 3D view, D20).
3. **The link stays bare.** The size is not put in the suggestion's URL: the shop would see it before the shopper chose
   anything (D3).
4. **SDK budget stays 10 KB** (gzip). Shopify suggests at most 10 KB compressed JS for a theme app extension. The SDK
   was at 10,062 B; dropping tsup's extra rollup tree-shake pass (esbuild already tree-shakes) brought the script-tag
   build to 9,713 B (ESM 9,998 B) with the same behaviour (checked in `pnpm demo`). The next feature on the shop page
   still makes room first, instead of raising the budget.


## D49 — A calm popup: one main action per screen, details one tap away

Founder, 9 Dec 2026: "make the Try it on popup much cleaner; you don't want to see too many inputs and buttons at once
… the assistant too, cleanly, because it is installed on all kinds of themes and sites."

Grounded in: progressive disclosure (Nielsen Norman Group: show the few most important options first, the rest behind
one clearly labelled control, no more than two levels), reducing cognitive load in forms (NN/g: only what the current
step needs, optional fields marked), "one thing per page" (GOV.UK Design System), modals kept short and narrowly focused
(Apple HIG, NN/g on modal dialogs), "one filled button per screen" (common mobile guidance), and Baymard's apparel
research (a size finder complements the size chart, it does not replace it). Before: about 22 controls on the result,
two coral buttons, the size stated twice.

1. **One coral button per screen**, and it is the shop action: "See my size" on step 1, "Add size M to bag" (or "Choose
   size M") on the result. Optional tools ("See it on me") use the dark or outline style; "Only select size M" is a
   text button.
2. **Step 1 asks only what is needed**: height, weight (and a garment's required field), how you like it to fit.
   Body type and known measurements sit together behind one "Add more detail (optional)". Units are a quiet text switch.
3. **The answer once, first**: "We recommend M", one line under it (fit score, "estimate", Edit). The fit card with
   confidence and the engine's notes, the size chart and the units, and the size-ring explanation move into one
   "Size chart and details" section, closed by default. When no size fits, the fit card stays in view.
4. **No tabs**: the figure and "How size M fits you" are always shown; the size chart is in the details section.
*(D74, 16 Dec 2026: the assistant is the result's middle column, a conversation; this point is superseded.)*
5. **The assistant is one neutral card, full width**: "Ask about this item", the three questions as one row of short
   choices (My size · Colours · Goes with it), one answer under them, "Hide" kept (D46). Cream, ink and white only, no
   shop or theme colours, so it reads the same on every theme.
6. **A quieter footer**: "Remember me" with "Forget me" on one line, the saved note and "Fit by Curtain" on the
   next. The "Get the Curtain app" link leaves the popup: a shop's fitting room is not the place to send its shoppers
   away (NN/g: no non-essential asks in a modal).
7. **Unchanged**: every estimate label (AGENTS.md), the privacy line, the men's gate (D20), the size marks on the page
   (D45), and the popup in its own frame, so no theme CSS reaches it.

## D50 — The avatar's figure is the shopper's own, never the garment's

Founder, 9 Dec 2026: "I made an avatar of myself and it turned into a woman; the clothes stayed sharp." Cause: "See it on
me" took the figure (and the AI prompt's wording) from the garment's audience, so on a women's item every avatar was
made with a women's figure, the shopper's face included.

1. **From the shopper**: the consent step always asks "Your avatar's figure: Women's figure · Men's figure", with
   "Body type" from About you preselected; "Yes, use my face" waits for an answer. Never guessed from the garment or
   from the face. Always shown because a stored "Body type" can be a sizing habit: the live check found a man's own
   profile on "Women's sizing" (the label read as "I buy women's sizes"). The Body type options are renamed to
   "Women's figure" / "Men's figure" for the same reason.
2. **Kept with the avatar**: once made, the avatar's own figure is used for every garment put on it, and the bottoms
   offered with a top (D44) follow that figure.
3. **Old avatars**: one kept on the device whose figure contradicts "Body type" is not shown; the next one made
   replaces it ("New avatar" does so at any time). Nothing else on the device is deleted.
4. **The drawn figure follows too** (founder, 10 Dec: "ja, doe maar"): the 2D figure on the result, the size peek on the
   product page and the hero render's person image draw the male figure for "Men's figure" and today's figure
   otherwise (`figureOf`). D20 still holds: a men's product with its required 3D view always draws the male figure, and
   a men's product never shows a 2D figure only. The 3D view of a women's product stays on its women's body (the
   drape is made on it).
5. **Found on the way**: the "Size L is not drawn" sentence riding above the bar lay under the figure's label track,
   so "Body from your answers" showed through it (on both figures). It now lies above the labels, under the bar.

## D51 — The popup's order: your size, then your avatar, then the bag

Founder, 10 Dec 2026: "research the right flow so it is as logical as possible; making your avatar is tucked away far
too far."

What the research says. Give value before asking for effort ("gradual engagement"): the size comes from two numbers,
the avatar asks a selfie, so the size goes first and the avatar right after it, never at the end. Google's try-on
(selfie, then a full-body you, then every item on it) and other try-on studies: one clear route from making the avatar
to seeing the item on it; a privacy screen before the camera. NN/g on wizards: label the steps and show where you are;
Baymard: a progress indicator only for the real steps (the avatar is optional, so no 1-2-3 bar over the result).

Before: "Make the avatar look like you" on the drawing only changed its skin colour, and the real avatar ("See it on
me") sat at the very bottom, under the details and the estimate line: two things called avatar, the real one hidden.

1. **One avatar, where the eye is.** When the shop offers "See it on me", the chip on the figure says "Make my avatar"
   (with a kept avatar: "See it on my avatar"). It scrolls to the avatar card and opens its first step (the privacy
   screen with "Your avatar's figure").
2. **The avatar card right after the fit.** "See it on me" sits next to "How size M fits you" on a wide popup and
   straight under it on a phone: before the assistant, the details and the estimate line.
3. **The drawing's skin colour stays one tap away** for shoppers who do not want a selfie: "No selfie? Colour the
   drawing" under the card opens the colour sheet. A shop without "See it on me" keeps today's chip and sheet.
4. **The order on the result**: the answer (size, one line) → compare sizes → figure with "Make my avatar" and the fit
   → the avatar card → ask about this item → size chart and details → the estimate line → Add to bag.

## D52 — The avatar on the device leads; it is never hidden

Founder, 10 Dec 2026: "again it does not remember my avatar: it goes from a dark man to a white woman". Cause: D50
hid a kept avatar whose figure disagreed with "Body type"; the founder's profile still said "Women's figure", so his
man's avatar was hidden and the popup drew the default figure (a woman, default skin).

1. **A kept avatar is always shown** (`SeeItOnMe`), whatever the profile says.
2. **The avatar's figure becomes "Body type"** for avatars made since the figure question was always asked
   (`figureChosen`: made at or after 2026-12-09T16:13:25Z, the D50 follow-up 07660d4): at the start of the popup and
   when a new avatar is made (`withFigure`). A profile from the form is estimated again with that figure; one from the
   camera scan keeps its measurements. Older avatars change nothing.
3. **The skin goes with the avatar**: the face scan's colour is stored on it (`Avatar.skinHex`), and without a colour
   of the shopper's own the drawing takes the nearest Monk swatch (`lookForAvatarSkin`, marked "photo").
4. Still per shop (D42) and apart from /status. One avatar for every Curtain shop is the founder's call (privacy, counsel).

## D53 — The result uses the popup's width

*Amended by D74 (16 Dec 2026): the frame is up to 1040px and the result has three columns from 900px (figure, assistant, data); the side-by-side fit and avatar card from 860px holds only with the assistant hidden or off.*

Founder, 10 Dec 2026: "make the content of the popup wider". The SDK's sheet is up to 1040px; the content was 560px.
The frame is now up to 960px. The result uses it: from 760px the figure is 17rem, and from 860px the fit and the avatar
card sit side by side next to it. Questions and messages (About you, errors) keep a 560px column. Phones unchanged.

Comparison with /status and the plan: `docs/research/avatar-route-2026-12-10.md`.

## D54 — The figure that is sent is shown, and can be adjusted, before the yes

Founder, 10 Dec 2026, comparing /status (sliders and a 3D figure first) with the plugin (the figure made unseen from
the size advice). Both send the same two things (D31.4): a still of the 3D figure and the head cut-out; neither sends
a body. /status is more faithful (nine measurements, a figure the shopper sees); the plugin asks less (two numbers).
Best of both (`docs/research/avatar-route-2026-12-10.md`):

1. In the avatar step, under "Your avatar's figure", a small 3D view of the very figure that is sent (same view and
   options as the still, `FigurePreview`), with "This figure and a cut-out of your head are all we send. No numbers,
   no photo of your body." Without WebGL2: the sentence only.
2. "Adjust my figure" opens four sliders (shoulders, chest, waist, hips), started from the size advice (shoulders from
   the mannequin's table at that chest). They shape the avatar only; the size advice is unchanged (said under them).
   In the shopper's units.
3. The adjusted figure is the one sent (`snapshot`), and its chest and waist give the bust word.

## D55 — The shopper's avatar among the product photos (northstar phase E, prototype)

Founder, 10 Dec 2026 ("begin fase E"): the avatar in the garment shows up as a product photo, the shop picks its place.

1. **Where.** The SDK asks `GET /v1/sdk/shop`; for a shop that offers the avatar (server switch and operator switch,
   D42) it answers `avatarSlot` (1–4). Only then the SDK loads `/sdk/look.v1.js` (its own budget, 3 KB gzipped; the
   SDK itself stays under 10 KB). That script finds the theme's gallery — `[data-curtain-gallery]` first (the
   merchant's own mark), then Horizon/Dawn (`.media-gallery__grid`, `slideshow-slides`, `.product__media-list`) and
   WooCommerce (`.woocommerce-product-gallery__wrapper`), the first one on screen — and adds one item at that place, a
   copy of the theme's first item (its tag and classes, without active/selected state) holding Curtain's frame
   `/embed/look`, filling the theme's photo box (2:3 without one). A JS slider owns its track (WooCommerce's
   flexslider breaks on an added slide; Horizon's slideshow draws no arrows for one photo): there the picture goes
   right under the slider, the place does not apply. No gallery: nothing is added.
2. **Privacy (D3, D42).** The picture never enters the shop's page: the frame draws it from the shopper's own device
   storage (the avatar and the garment pictures kept under "Remember me"). The frame's one request is the peek's
   read-only lookup. The page hears one message, `curtain:look-show`, to the shop's own allowed origin, and stays
   hidden otherwise; it learns that this visitor has an avatar here, nothing else. Without an avatar kept in the
   browser the frame loads no React and no request.
3. **What it shows.** The avatar in this garment when "See it on me" made it before, else the avatar alone with
   "See this on me" (opens the fitting room, the peek's `curtain:peek-open`). Always labelled "You · AI estimate, not
   a photo" and "Only you see this" (AGENTS.md rule 3).
4. **Setting.** `avatarPhotoSlot` 0–4 (0 = not shown, absent = 2) in the console and the Shopify admin, under "After
   the size advice", shown only where the avatar is offered.
5. **Not yet.** Rendering the picture for a garment the shopper has not opened (phase E proper needs a server pass per
   product, paid); a phone slideshow that already scrolled; one avatar across shops (founder/counsel decision).

## D56 — The avatar in your size: switch sizes on the picture, the advice and the picture say the same

Claude, 10 Dec 2026, on the founder's standing go-ahead for the northstar ("in their own size … switches S, M and L,
and the advice and the picture always agree"). Before this the garment went on the avatar with no size at all.

1. **The size on the picture.** Under the garment on the avatar the fitting room offers the advised size and the one
   below and above it (chart order; a size picked further away in the advice is added). The first picture is the
   size the advice shows. A pick is one new picture (the 20 per visit of D32 point 3 count it); a picture made before
   comes back from the device. The caption names the size; the label stays (AGENTS.md rule 3).
2. **The fit in words, from the advice.** With the garment the page sends the size label and the fit engine's own
   band for that size per girth (shoulders, bust, waist, hips, thighs: tight, snug, good, roomy or loose) and whether
   the length is short or long. Never a number or a measurement, as the bust word (D32 point 1); computed on the
   device (rule 4), processed in memory, never stored or passed to the merchant. The wording tells the model "this
   is size M on him, and it fits him like this: …; show exactly this fit". The shape check still refuses a picture
   that slims the figure.
3. **One size in the popup.** A size picked on the picture becomes the popup's size (its advice, "How size M fits
   you", the bag button); a size picked in the advice moves the picture: from the device when made before, else the
   button names the size and waits for a press (no picture is made unasked).
4. **The gallery (D55) shows the advised size.** Its picture keeps the plain product key on the device; other sizes
   are kept under `<product>@<size>`.
5. **Limits.** The bands are coarse: two sizes with the same bands get the same words, and the model draws them
   alike; the picture is an estimate of the advice, not a measured drape (that is phase C, B2). Without a scored
   point (no fit data) no size is named.

## D57 — Three fit levels the shopper can tell apart: Too tight, Tight, Good fit

Founder, 10 Dec 2026 ("Maak Te strak, Strak en goed"), after D56.

1. **The words.** The fit engine's bands keep their names; what the shopper reads changes: `tight` is "Too tight"
   (the size does not fit there), `snug` is "Tight" (close to the body, it fits), `good` stays "Good fit"; "Roomy" and
   "Loose" are unchanged. One catalogue (`fit.bands`) feeds the badges, the size rings, the fit notes and the peek, so
   every place says the same.
2. **On the avatar.** Each size under the picture carries its level ("S · Too tight", "M · Tight", "L · Good fit"), in
   the advice's colours. A size's level is its strictest girth: too tight before tight before loose before roomy.
3. **In the picture.** The three levels get wording the model draws differently: too tight strains, stretches and
   creases and rides up ("make that unmistakable"); tight lies flat against the body without strain; a good fit has a
   little ease and falls smoothly. One closing sentence names the level of the whole size. Words only (D56 point 2).

## D58 — Turn around: the avatar in the garment from the side and from behind, with a check per side

Claude, 10 Dec 2026, on the founder's standing go-ahead for the northstar ("turns it around"; plan phase D point 1,
B1: "checks per angle"). Before this the picture had one side: the front.

1. **Front, Side, Back.** Under the garment on the avatar the fitting room offers "Turn around". A side is one new
   picture (the 20 per visit count it), made once and kept on the device under `<product>[@size][~bottom]^side|^back`;
   after that it comes back at once, and a swipe on the picture moves between the sides that are on the device (a
   swipe never makes a picture). A new size, bottom or avatar starts at the front again. Twelve garment pictures are
   kept per shop (was eight).
2. **What is sent** (`POST /v1/renders/turn`): the front picture the shopper already saw (our own output) and our 3D
   figure turned 90° or 180°, drawn on the device from the figure the avatar was made from (kept with the avatar on
   the device since this decision; older avatars use the advice's measurements). The fit words of D56 go with it. No
   new kind of data: no photo, no face crop, no number. The api adds up to three of the shop's own photos, fetched by
   the api. Guards, limits, the ledger line and the label are those of `/v1/renders/wear`.
3. **The wording.** The same person in the same outfit, standing like the turned figure, the fit unchanged. The
   shop's photos are used only for how the garment looks from that side; where none shows it the model must continue
   fabric, colour and pattern plainly and invent no print, text, logo, pocket or zip.
4. **A check per side, on the device; a picture that fails is never shown** (three tries, then the front stays with
   one line saying why):
   - *Back*: the outline is the front's mirror, so it is held to the avatar's own waist and hips (not narrower than
     0.92), and no face may be found in it: a face means the person was not turned.
   - *Side*: the front measure cannot read a profile (it finds the shoulders by width). A profile measure
     (`profileBandsOfMask`) reads the depth at the waist and hips and the deepest row above the waist, against our
     figure from the same side: not thinner than 0.9, and not more than 1.6 of the figure above the waist. Measured
     on our figures: a front view is 2.5 times a profile there, a view 30° off profile about 2, so a picture that
     did not turn is refused.
5. **Said plainly.** The caption of the back says it is drawn from the shop's photos where they show it and is a
   guess where they do not. Every picture keeps the AI-estimate label (AGENTS.md rule 3).
6. **Not yet.** A turn you can drag smoothly (that needs the 3D drape of phase C or many more pictures); a measured
   check that the side picture shows the size's fit; the turned pictures in the shop's own gallery (D55).

**D58 follow-up, 10 Dec 2026 (found on the live demo).** The first live turn answered "this browser cannot draw the 3D
figure". Cause, older than D58: the men's figure v2 stopped at about one stature in fifteen (167.5, 174.5, 180.5 cm
and more). The top torso station and the last arm section were computed one float step past the part's range, where
the body has no section. For those men the figure preview (D54) stayed empty, "New avatar" could not be made and no
side could be turned. Fixed at the source (`stations` ends on the range's end exactly; the arm and torso lookups of
`maleV2.ts` no longer assume a section) with a test over every stature from 150 to 210 cm; 4,808 bodies of both
families built without a failure.

## D59 — A second picture model when the first one stands still (10 Dec 2026)

**What happened.** During the first live turn (D58), every avatar picture on the live demo ended after 100 s with
"That did not work this time". Measured from the API container: fal's queue for Nano Banana 2 stood at place 223 to
262 and did not move for half an hour, while fal's status page said "operational", BiRefNet answered in 3 s, and the
two sister models answered in 16 s (Nano Banana) and 27 s (Nano Banana Pro).

**Decision (Claude, on the founder's standing go-ahead; founder may reverse).** `FalAvatarProvider.edit` asks Nano
Banana Pro (`fal-ai/nano-banana-pro/edit`) when the first model fails, or as well when it has not answered after 40 s;
the first picture wins and the other request is dropped. After that the second model is asked first for 10 minutes,
so a shopper waits about half a minute instead of 100 s for nothing. A declined picture and an empty balance are not
asked again. Same inputs, same wording, same `X-Fal-Store-IO: 0`, same checks on the device.

**Why Pro and not the older Nano Banana.** Pro keeps the face and the garment better; the older one is cheaper
(0.039 USD) but weaker on likeness, and the checks on the device would refuse more pictures. Quality first.

**Cost.** Pro is 0.15 USD per picture against 0.08 (read 10 Dec 2026), only while the first model is down. The route
records the model that made each picture in the privacy ledger (`model`) and its price in `usage_events`, and adds
the difference to the day budget (`AVATAR_USD_PER_DAY`). Not known: whether fal still bills a dropped request that was
waiting in its queue; if it does, a picture made during the first 40 s of an outage costs 0.23 USD once per 10 minutes.

**Off switch.** `new FalAvatarProvider({ fallback: false })` (no env switch yet; add one if the founder wants it).

**Checked.** Five provider tests (first model answers; fails; slow; both fail or hang; declined, balance and off) and
one route test (ledger and usage carry the second model and its price).

**D58 and D59, live check (10 Dec 2026, late).** On the Woo demo, cropped hoodie, size S, a man's avatar: Side and
Back were each made at the first seed (one picture each; the counter went 20, 19, 18) and passed the checks on the
device. Side: the same man in profile, the cropped hem and the jeans kept. Back: the hood and the hem as on the
front, no print invented. Kept pictures switch at once between Front, Side and Back. By then fal's queue for the
first model moved again (16 s), so both pictures were made by Nano Banana 2 (0.08 USD each in `usage_events`): the
second model's path is proven by the tests and by a direct call from the API container (27 s), not yet by a live
shopper picture. One garment and one body is not a calibration: the limits of `profileKept` stay as measured on our
figures until more pictures are seen.

**D58 calibration (11 Dec 2026).** 27 pictures of three bodies, made from the API container with the live wording and
models on our own turned figures and three made-up faces (no shopper, no shop data): a slim woman with long hair in
the cropped hoodie, a full woman in a slip dress, a heavy man in the denim jacket; for each the avatar, the garment,
and three sides and three backs. Looked at one by one: every side is a true profile of the same person in the same
garment, every back is right, nothing invented.

- **The width limit of 10 Dec does not separate.** The heavy man's profiles in the open jacket are 1.46 to 1.53 times
  as deep above the waist as our figure (limit 1.6); the full woman seen from the front or behind, arms at her sides,
  is only 1.67 to 1.70. A thicker coat would have been refused, a full figure not turned nearly kept.
- **The feet do.** In all 9 profiles the feet reach 0.039 to 0.047 of the body's height forward of the shins; in all
  18 fronts and backs 0.002 at most. `profileBandsOfMask` now reads this (`lean`) and `profileCheck` asks 0.02 the
  figure's way; the width stays as a wide guard (1.8) and as the test where a hem hides the feet (1.3).
- **One side in nine faced the other way.** The wording now names the edge to face. On the device such a picture is
  `mirrored`: one more try, and it is shown when that try is no better (never mirrored by us: a print would read
  backwards).
- **The back check held.** The full woman's slip dress came out 13 % narrower at the hips than her avatar in the
  front picture and in two of three backs; those are refused (0.92), as slimming should be. A full figure in a
  narrow garment will therefore see "could not keep your shape" more often than others; that is the rule working,
  and phase C (the measured garment) is the real answer.
- **Not measured by the side check:** slimming hidden behind an arm or a loose garment (they add depth), and fit.
- Cost: 3 faces, 3 avatars, 3 garments, 18 turns at 0.08 USD = 2.16 USD; outlines free. The 24 measured pictures
  are a test in `packages/avatar/src/shape.test.ts`; the script is `scripts/turn-calibration.mjs`.

## D60 — The turned pictures among the product photos, and the tile follows the fitting room (11 Dec 2026)

D55 put the avatar in this garment among the shop's product photos; D58 made the side and the back.

1. **What.** Where the shopper turned the picture in the fitting room, the tile (`/embed/look`) shows those sides too:
   two arrows, three dots and a swipe move between the pictures kept on this device for the advised size with the
   first bottom (`<product>`, `<product>^side`, `<product>^back`). The tile never makes a picture and never asks the
   server for one; turning is a paid picture and stays a choice in the fitting room.
2. **Labels (AGENTS.md rule 3).** Front "You · AI estimate, not a photo", side "Your side · AI estimate, not a photo",
   back "Your back · AI estimate, partly a guess" (the alt text says where the guess is: D58).
3. **It follows the fitting room.** The fitting room and the tile are two pages of the embed with the same storage in
   this browser. The tile listens to `storage`: a first picture of this garment, a new side, a new avatar or "Delete
   my avatar" shows at once, without a reload and without a request. After "Delete my avatar" the tile is empty.
4. **Privacy.** Unchanged from D55: the page hears `curtain:look-show` once and nothing when the shopper turns the
   picture; the pictures never leave the frame.
5. **Not done.** A phone slideshow that already scrolled (D55 point 5) still stands; so does the picture for a
   garment the shopper has not opened.

**D58 calibration and D60, live check (11 Dec 2026).** Live = 26accc5. Woo demo, a man's avatar: the cropped hoodie's
tile under the product photos shows three dots and two arrows and turns front, side, back with its own label per
side. On the denim jacket (no picture yet) the fitting room made the front and the side (the new check, first seed,
28 s); after closing the popup the tile showed the jacket on the avatar with arrows, without a reload.

## D61 — The figure is a shop mannequin in 3D, one for women and one for men (11 Dec 2026)

Founder, 11 Dec 2026, passing on feedback from a first reader of the app: the drawn figure of the size advice should be
a 3D mannequin, "an image everybody knows", fully anonymous, one for men and one for women, that takes the shopper's
proportions; the women's model of the status page may be the base.

1. **What.** Wherever the browser has WebGL2, the figure of the size advice is a 3D shop mannequin
   (`apps/web/src/embed/Mannequin3D.tsx`, `finish: 'mannequin'` of `mountFigureView`): the whole figure in one matte,
   light stone colour, with no skin, no eye colour, no hair and no face of anyone. It is built on the device from the
   same numbers the size advice uses and changes with them. The drawn 2D figure stays where 3D cannot be drawn (no
   WebGL2, the viewer fails to load), in the size peek next to the shop's button, and as the hidden input of the hero
   render.
2. **Two mannequins.** Women: the realistic body of the status page (the CC0 MakeHuman base mesh, fitted to the ring
   table on the device), in the mannequin finish, with its base layer (D30) in a shade of the same colour. Men: see
   the note under this decision. The shopper's choice of figure (D50) picks the mannequin; nothing is guessed.
3. **From the first step.** "About you" shows the mannequin next to the fields. It stands as the family's standard
   figure, grows with the height as it is typed and takes its girths once height and weight are both numbers in range:
   the same estimate the advice will start from (`liveFigureBody`), typed girths as typed. A switch under it, "Woman |
   Man", is the form's own body-type field (until now only under "Add more detail"); it sets the mannequin and the
   prior, as that field always did.
4. **Size rings in 3D.** The rings of the 2D figure (the garment's girth per point, from the fit engine's own output)
   hang round the mannequin as real rings (`figureRings.ts`): a ring wider than the body stands off it, a narrower one
   cuts in and stays faintly visible through the body. Neighbouring sizes are thin dashed ghosts; an estimated girth is
   dashed. The chips with the words ("Good fit · about 4 cm room") follow their rings as the figure turns, and the
   sentences for screen readers are unchanged. Nothing new is measured or scored (AGENTS.md rule 4).
5. **Turning.** Drag sideways, or the arrow keys. The viewer's own orbit controls are off here: no zoom, and a finger
   or a wheel moving up or down still scrolls the popup. Over the mannequin only the chip "Make my avatar" opens the
   avatar; over the drawn figure the whole figure still does (D19).
6. **Label (AGENTS.md rule 3).** The mannequin always carries "Estimate · not measured"; on the result also "Body from
   your answers".
7. **Colour.** The mannequin is the plain mannequin colour. Only a shopper who picked a skin colour by hand (D19) gets
   the mannequin in that colour; a colour read from a face photo (D52) colours the drawing and the avatar, never the
   mannequin. It stays a mannequin either way: one colour, no face.
8. **Privacy.** Nothing leaves the device: the body asset is a static file of the app, the numbers stay in the page.
9. **Fixed with it.** The shop's figure for the avatar (D54, the still that is sent) named an address for the women's
   body that only the marketing site serves, so in the shop it silently fell back to the lofted body. It now uses the
   app's own copy of the asset, as the status page does.
10. **Not done.** The garment itself on the mannequin (that is the 3D view of a product with a 3D asset, and phase C);
    the small figure of the size peek (done in the second round below); a language other than English.

**D61, the men's mannequin (11 Dec 2026).** First release (957008a): the lofted men's figure (shape v2) with a head
without features. Same day: the men's body from the same CC0 MakeHuman source and the same bake as the women's
(`assets/realistic-body/male-v1.crb`, `bake-realistic-body.ts --family=male`, sources pinned by hash in the script,
PROVENANCE.md and docs/LICENSES.md), fitted on the device to the men's ring table (v2). The women's file is
byte-identical after a re-bake with the final script.

- **What holds.** 625 bodies (stature 160 to 200, chest 86 to 130, waist 70 to 125, hip 85 to 125): neck, chest,
  underbust, waist, hip, knee, calf, ankle, upper arm and wrist within 0.02 % of the table's girth; every mesh closed,
  upright, floor and top within 0.001 cm; about 0.6 s per fit.
- **What did not (first release; fixed in the second round below).** The shoulder ring is not a girth of this one-skin mesh (the men's table counts the torso without
  the arms there), so it is not fitted (`girthFitted`); the breadth over the deltoids comes from the arm frames and is
  0.9 to 3.4 cm wider than the table's. The thigh ring is up to 2.9 % off where a narrow seat (hip 85) meets a waist
  of 84 or more (80 of the 625 bodies); the test holds it to 3.5 % there and to 0.5 % elsewhere. The thighs touch or
  cross by up to 1.2 cm on normal sizes, as the women's do on large ones.
- **Judgement calls.** The men's weight slider is solved from chest, waist and seat together, not from the seat alone
  (the table's M would otherwise be a lean torso with a widened waist). Neck and chin are knots of the vertical warp
  for the male asset only. The base layer was the women's cut on the men's body (a men's cut since the second round).
- **Where it is used (first release; since the second round everywhere a body is drawn).** The mannequin of the size advice only. The figure that is sent for the avatar (D54) and the
  marketing site's men's figure stay the lofted one: the turn-around check (D58) was calibrated on it, and the site
  copies only the women's file. The lofted men's figure with the featureless head still stands in when the asset
  cannot load.

**D61, second round (11 Dec 2026, founder: "fix what does not hold yet").**

- **A plain face.** The mannequin kept the sculpted average face of the body asset, which is nobody's but is a face.
  Its head is now smoothed on the device before it is drawn (`mannequinHead.ts`, part of the lazy body chunk): the eye
  sockets are filled (the eye spheres are not drawn at all), the inside of the mouth and the nostrils are drawn flat
  between their rims, a relaxation takes out lids, lips and ear folds, and the head is brought back to its own size
  with the crown at the stature. What stays is a skull, a brow, the ridge of a nose and a chin. Nothing under the head
  moves. About 80 ms per figure. The avatar's figure and the status page keep the full face (they are not mannequins).
- **A men's base layer.** On the men's body the base layer (D30) is trunks with a short straight leg and a waistband
  six tenths of the way from the hip ring to the waist, and a singlet that reaches the waistband (`baseLayer.ts`, by
  the asset's family). The women's cut is unchanged.
- **The men's body everywhere a body is drawn.** The figure that is shown and sent for the avatar (D54,
  `avatarFigure.ts`, `FigurePreview.tsx`) and the marketing site's figure (`figure3d.ts`; the build copies both
  assets to `/models/`) use the men's baked body with its skin, as the women's do. The lofted men's figure remains
  only as the stand-in when the asset cannot load. The turn-around check (D58) looks at the picture that comes back,
  not at the figure that goes out.
- **The mannequin in the size peek.** The thumbnail next to the shop's button is the same mannequin, as a still
  picture (it takes no pointer and no focus), with the short "Estimate" chip. It loads the viewer only for a shopper
  who already has a profile on this shop (the peek's gate, unchanged); the height the page sees is unchanged. The
  drawn figure stands in without WebGL2 or when the viewer fails. It no longer shows the garment drawn on the figure.
- **The turn-around check (D58) with the baked bodies.** Re-run the same evening with the figures the shop now sends
  (same three made-up people and garments, live wording and model, 24 pictures, about 2 USD): all 9 profiles kept and
  facing the right way, all 9 views from behind and the 6 from the front refused as profiles, and from the front the
  avatar and the worn picture pass `snapshotKept` and `garmentKept` against the baked figure's own outline. The baked
  figure's feet point forward more than the lofted one's (0.040 to 0.053 of the height against 0.018), its profile is
  a little slimmer; no limit changes. The measures are a test in `packages/avatar/src/shape.test.ts`.
- **Shoulders and thighs of the men's body.** The shoulder ring stays not girth-fitted; the fit now holds the breadth
  over the deltoids (`deltoidBreadthCm`, the number the men's shoulder ring was set for) by scaling the shoulder band's
  width only: 0.00 cm off on all 625 bodies (it was 1.2 to 2.9 cm wide), no pit over the collarbone. The thigh: which
  leg a vertex belongs to is now read before the legs move to the table's centres (MakeHuman's man stands with his legs
  apart, and read after the move the inner thigh counted as the other leg's), and under the crotch each leg's skin is
  held on its own side of the midline, so the thighs meet flat. Thigh ring within 0.008 % on all 625 bodies (was 2.9 %),
  the narrow-seat exception is gone from the test, and no leg crosses the midline by more than 0.07 cm (was 3.8). No
  other bound changed; the female fit computes the same positions and neither asset was re-baked. Known: at the
  joints' height the lofted figure is narrower than `deltoidBreadthCm` (45.2 against 48.6 cm for M) and 2 cm lower a
  little wider than this body; the table's number is the one held.

## D62 — The northstar includes the merchant's cost (12 Dec 2026)

Founder, 12 Dec 2026: "Ook is onderdeel van de northstar dat de garment engine kostenefficiënt is." The northstar now
reads: a shopper sees themselves wearing the garment in their own size, rotates it, switches S, M and L, and the advice
and the picture always agree — **at the lowest cost to the merchant**.

What follows (Claude, from the render-cost plan of 3–5 Dec 2026, `docs/reports/claude/render-cost-plan.md`):
1. **Two numbers are steered on**, next to fit and look: the cost per shown picture (target 0.04–0.06 USD, estimated
   about 0.15 today) and the cost of preparing one garment (its pictures on standard figures, later its 3D estimate).
   A step that makes the picture better but either number worse needs the founder's yes.
2. **Measure before steering.** `usage_events` records the price of each call, not whether its picture passed the
   device's shape check or which try it was, so the cost per shown picture is not known. The device reports per try
   only passed or refused (no picture, nothing about the shopper); the merchant overview shows cost per shown picture.
3. **What costs nothing stays the default**: the size advice, the 3D mannequin and the drawn figure. A paid picture is
   made only on the shopper's tap (D32) and is reused on avatar + garment + size + colour.
4. **The paths that cost more are counted, not hidden**: the turned views (D58, two pictures per garment) and the
   second model during an outage (D59, 0.15 USD) are on a tap only and show in the cost per session.
5. **The end state is 3D on the phone** (phase C/D): a view of the garment on the shopper's figure, in every size,
   costs nothing; the generated photo is the finish on request. Work on the 3D garment is therefore also cost work, and
   the garment pipeline is judged on its cost per garment as well as on its pass rate.


## D63 — Measuring the cost per shown picture, and two tries where a garment passes (12 Dec 2026)

Founder, 12 Dec 2026: "Ja, begin" (to measure per try and take the free savings of D62). Built:
1. **One row per paid picture** (`render_tries`, migration 0013, additive): shop, product, kind (`avatar`, `wear`,
   `turn_side`, `turn_back`), the try number the device sends (1 to 3), model, price, and the outcome. No device, no
   picture, nothing about the shopper. Each picture's answer carries its `tryId`.
2. **The device reports once per try** whether its picture passed its shape check and was shown
   (`POST /v1/renders/outcome {tryId, shown}`, device token, 1 KB, 60 a minute). Only an unknown, decided or
   more-than-an-hour-old try is ignored; the answer is the same either way. The report is sent on the side and never in
   the way of the picture; a side view that faces the other way is reported once it is known whether it was shown
   after all. The status page's proxy gives no `tryId` and is not counted.
3. **Two tries where measured, not a blanket cut**: a garment and kind whose first tries passed in at least 80 % of at
   least 10 decided first tries gets `maxTries: 2` in the answer; else 3. The avatar always gets 3 (each face is new).
   A garment that starts failing again goes back to 3 by itself.
4. **The merchant sees it** (`GET /v1/merchant/usage` → `pictures`; console "See it on me: pictures"): pictures made,
   shown and refused, the cost per shown picture, the first-try pass rate, and the period's allowance (D35) with a
   warning from 80 %. Over the allowance the shopper keeps the size advice and the 3D figure; the picture waits.
5. **Reuse was already there**: a picture is kept on the device per avatar, garment, size, bottom and side (D56/D58,
   `avatarStore`), and never made twice there. The popup has no colour choice: the picture is made from the shop's
   product photos, so a colour variant under the same product id shares one picture (to revisit with colour switching).

## D64 — A 3D garment is shown on the shop mannequin (12 Dec 2026)

When a product has an approved 3D bundle (`settings.garment3d`, none in production today), the 3D view now draws it on
the same shop mannequin as the size advice (D61) instead of the skin figure: the baked women's body with a plain head
(no face, eyes or hair), one matte stone colour (a hand-picked skin colour replaces it; a face-photo colour does not),
the base layer a shade of it, and a fabric at least 0.8 opaque drawn solid (`MountOptions.finish: 'mannequin'`,
`mannequinFinish.ts`). Men's garments keep the procedural men's body, in the same colour. Cloth, fit and sizes are
unchanged. The realistic-skin preview switch (`VITE_VIEWER_BODY=realistic-spike`) still shows the skin figure.

Seen locally on the size-chart loft shirt dress: the sizes differ visibly (L closer than XL), but the loft's open body
tube and separate sleeve tubes give pointed shoulder corners and a square neckline. That shape is not good enough to
show brands; it is a builder problem (a sewn yoke and neckline), not a viewer one. No demo shop gets 3D garments from
this decision.

## D65 — Speed goes with cost: measure the wait, and stop paying for waiting (12 Dec 2026)

The founder, 12 Dec 2026: cost reduction must go hand in hand with speed; a picture with one article takes too long; later
a shopper tries several items from one shop, so not everything should go to the AI. Research and three designs:
`docs/reports/claude/speed-cost-outfits.md`. The rule from it: browsing (sizes, items, combinations) stays on the phone,
free and at once; the AI makes only the one look the shopper asks for. This decision is its first step.

1. **The wait is measured per try** (migration 0014, additive). Each row of `render_tries` keeps the api's own times
   (`edit_ms` the picture at fal, both models when the second was asked; `outline_ms`; `server_ms` from the handler's
   start, after the upload, until the picture was booked) and, with the device's verdict, `try_ms` (its request to its
   verdict: upload, picture, download, check) and `tap_ms` (the shopper's tap to this verdict, every try before it
   included). Times only: no picture, nothing about the shopper.
   The merchant console shows the median `tap_ms` of shown pictures next to the cost per shown picture.
2. **Nano Banana Pro goes first only after a real failure, for 5 minutes** (amends D59). Before, one slow answer of Nano
   Banana 2 that still won sent every picture for ten minutes to Pro first: 0.15 instead of 0.08 USD and about 27
   instead of about 16 s. Now the hold starts only when Nano Banana 2 failed, lost the race to Pro, or was slower than
   the 40 s hedge twice within the 5 minutes. Failed means the model itself: a 5xx from fal (fal's docs put every model
   and runner failure there) or the call's own time running out. A 4xx (a declined picture, an input fal will not take,
   an empty balance, fal's busy 429), a dropped connection or a device that left say nothing about the model; Pro is
   still asked at once for that one picture. During the hold the two swap places: Pro is asked first and Nano Banana 2
   is the way out; a picture from Nano Banana 2 ends the hold.
3. **fal's start limit for the model asked first**: it must start within 15 s (`X-Fal-Request-Start-Timeout`). A request
   stuck in fal's queue (the D59 outage) comes back as a 504 then, which fal does not charge, and the other model is
   asked at once instead of after the 40 s hedge: a stalled picture takes about 15 + 27 s instead of about 40 + 27 s.
   The other model is the last resort and gets no start limit, so during a hold a Pro that does not start still leaves
   Nano Banana 2. With the second model switched off there is no start limit either: waiting beats failing then.
4. **The outline waits 12 s, with one more try** (not for a declined picture, not once stopped), instead of up to 100 s
   (it answers in about 3 s). An edit has 80 s in all (both models), a picture request 105 s from its arrival, under
   the device's 120 s.
5. **Nothing is waited for nobody**: when the device has gone (the popup closed, or its own time ran out), the request's
   time is up, or the request failed, its calls to fal are stopped at once and no other model is asked; a stopped call
   says nothing about the model. A figure outline that fails while the picture is still being made now stops that
   picture too (before, it ran on for nobody and could even ask Pro).
6. **A picture fal made is always counted** (closes a D63 gap). Once fal has answered 200 the picture is made and
   charged, so its answer is read to the end (10 s at most) whatever stops meanwhile. When the device leaves during the
   outline, or the outline fails after the picture was made, the picture still counts towards the shop's images and
   the day's budget, as a try without a verdict (`outline_ms` empty), and it is in the ledger. Before, it was paid at
   fal and counted nowhere. Counting never costs the shopper the picture: the shop's count, the try and the ledger line
   are each written whatever happens to the others, a failure is logged, and the picture is shown (without a try when
   that could not be written; how many tries the garment gets is read apart, so a read that fails costs no try). A
   shopper who erases their data ("Forget me") while the picture is made, seen at the count or at the ledger line, is
   not brought back: the picture counts without the device, with no ledger line (the device's ledger went with it) and
   no try to report (nobody is left to give a verdict). On the device, Forget me first stops every picture underway:
   its request is cut (so the api stops fal too), and nothing more is sent, reported or kept for it. Before, the next
   try or the verdict registered a new device and could make one more paid picture for it. No picture is made until
   the forget is done either: a card opened while the server is still asked gets the same ended signal, and a second
   press on "Forget me" meanwhile changes nothing (one request to the server).
7. **The device says when each verdict reached the shopper** (`at`, on its monotonic clock): a side view kept back and
   shown at the end keeps its own try time, and the shopper's wait runs to the moment it is shown. When the try after a
   kept-back side view fails at the service or cannot be checked, the kept-back view is shown instead of the error
   (made and paid for).
8. Not done here, on purpose: `X-Fal-No-Retry` (fal retries queue requests only; a direct request is never retried).
   Whether fal bills a dropped direct request is not documented (fal names it 499 client_disconnected): to be compared
   with fal's invoice once the ledger has a month of it. When both models finish within a moment of each other (the
   time one picture takes to arrive), the losing picture is paid and not counted: rare, and it would need a second
   booking path. After a rollback of the api to before D65, a device that sends its times gets a 400 for its verdict
   (the schema is strict): that verdict is lost, the shopper sees nothing of it. "Forget me" stops the pictures of its
   own tab only: a picture underway in another tab of the same shop goes on, and that tab continues as a new device
   (as it did for everything before D65). Rare; it needs one signal between the tabs that also empties the other tab.

## D66 — "Forget me" and "Remember me" cover the avatar kept on the device (13 Dec 2026)

Found while checking "Forget me" for D65. The avatar of "See it on me" (D42), the pictures of garments on it and its
undertone are kept in the browser's storage of the embed, apart from the profile. "Forget me" emptied the profile store
and never this one: the footer said "Nothing about you is stored here any more" while the avatar was still there and came
back at the next visit. Switching "Remember me" off left them in storage too, under "Nothing is saved".

1. **"Forget me" removes every avatar, every picture of it and its undertone**, from the page's memory and from storage,
   for every shop kept there, before the server is asked (so they are gone whatever the server answers, and also when
   the popup is closed meanwhile). The result no longer offers "See it on my avatar", and the shopping assistant hears
   that the undertone is gone. The gallery tile (D55) empties by the browser's own storage event.
2. **"Remember me" off takes them out of storage.** They stay in this window's memory until it closes (as a picture
   made with it off), so no picture has to be made and paid again in the same visit; storage's copy is the one taken
   along (another tab may have made a newer one). **On again** stores what the window holds. A picture or an avatar
   that arrives after the switch is kept as the switch says then, not as it stood at the tap (a picture takes up to
   half a minute): the store itself follows the last switch in the page, also for a card that was closed meanwhile.
3. **A visit with "Remember me" off removes what an earlier version left in storage**, and takes nothing from it.
4. **"Forget me" empties the device before the server is asked**, not after: the measurements, the units, the colour,
   the face and the hair go with the avatar at the press. Before, they went only once the server had answered, so
   closing the popup in between (up to 15 s on a bad connection) left the measurements and the device in the browser
   and the next visit opened on them. Only the device's key stays, in the page's memory, to ask the server with; it
   goes when the server has answered. That request is sent with `keepalive`, so it still reaches the server when the
   popup is closed right after the press.
5. **The size peek on the product page goes with it.** It showed the size and the figure of the forgotten profile until
   the page was loaded again. "Forget me" now tells the other pages of the embed in this browser (one
   `BroadcastChannel` message that carries nothing about the shopper; nothing is stored for it): a peek that is shown
   closes, and one that was still reading the profile shows nothing.
6. In builds with the face photo or the realistic body (review flags, off in production): a face photo still being read
   at the press is dropped when its reading ends, and the hair choice leaves the figure too.
7. Not done: an avatar left behind by "Forget me" before this fix cannot be told from one kept on purpose, so it stays
   until the shopper presses "Forget me" or "Delete my avatar" again (the avatar is live on the demo shops only). The
   count of pictures shown in a visit (D32) stays through "Forget me": it is the visit's limit, not the shopper. Other
   tabs: as D65 point 8. Measurements filled in again while the server is still asked are kept again until it answers
   (then they go too); closing the popup in exactly that moment leaves them. Nothing on screen says that the forget is
   underway until the server has answered. With "Remember me" switched off, a peek already on the page stays until the
   page is loaded again (a new load shows none). A browser without `BroadcastChannel` empties the peek at the next
   load, as before.

## D67 — "Forget me" erases the shopper's own device, and nothing comes back while the server is asked (13 Dec 2026)

Found in the last review round of D65 and D66, and points 10 to 16 in an independent review of this round (14 Dec).
Each point was first shown by a test that failed on the code before it.

1. **The shopper's own device is erased when another page of the embed rotated its key.** Pages of the embed in one
   browser share the stored key (AUTH-1), and the server erases a device only for its newest key. D66 emptied the
   device before the server was asked, so a popup that still held the older key could no longer find the newer one: it
   made a new device, erased that one and said "Forgotten", while the shopper's device stayed on the server with
   everything under it. The wipe now takes the stored key along into the window's memory (with "Remember me" on), in
   the same transaction that empties the rows. A popup that holds no key of its own erases the stored device too.
2. **A request refused for a key the page no longer holds is asked again with the key it holds now** (`ApiClient`, so
   for every request of the app and the embed). The client handled such an answer as if the key it held now was
   refused: it waited for a newer one that never came, dropped the good key and registered a new device. Point 1 ran
   into this whenever the server's answer came after the stored key was taken along. It also happened without "Forget
   me": two requests underway with a rotated key, answered one after the other, left the browser with a new device and
   the shopper's own on the server for good. The request is asked again once; if that key is refused too the caller
   hears it and the key is kept.
3. **A press the server could not be reached for is finished by pressing again.** The key had been dropped, so a second
   press asked nothing and said "Forgotten". The key of a device the server did not erase now stays in the window's
   memory (never on the device), and the next press asks again, also for a device made since. The footer line says so:
   "Press “Forget me” again in a moment, before you close this window."
4. **Nothing is written to the device, or read from it, while the server is asked.** The popup stays usable in that wait
   (up to 15 s on a bad connection: one request; 30 s when the key had already expired and is rotated first). Units
   switched, measurements filled in, a colour, a face or hair chosen, or
   "Remember me" switched in that wait were stored again, and stayed when the popup was closed then. From the press
   until the forget is done the store works in memory only, and what it held in memory meanwhile goes when the forget
   is done. Only the opt-out row is written, when "Remember me" is switched off in the wait. This replaces the gap named
   in D66 point 7 ("Measurements filled in again while the server is still asked").
5. **The rows go in the turn of the press itself.** A browser drops a database transaction that was not told to commit
   when its frame is taken away. A shop page can close the popup in the same instant as the press (a hand is not that
   fast; a script of the page is), and the measurements and the device's key then stayed while the avatar was gone. On
   the live demo shop this happened in stock Firefox 151 and in Chrome 158. The wipe now runs in one transaction that
   is committed (`IDBTransaction.commit()`) before the turn of the press ends. Measured with the popup's frame removed 0
   to 3 ms after the press: no row left in 6 of 6 runs in Firefox, and none in Chrome; with the order of D66, and with
   the new transaction without `commit()`, Firefox kept every row in 6 of 6 runs each. Through the real popup against
   a local api, with the page closing it in the same instant: nothing left in either browser.
6. **The footer line goes when it stops being true.** "Forgotten. Nothing about you is stored here any more." stayed in
   the footer after the shopper went on, while the measurements were stored again (with "Remember me" on). It goes the
   moment the page keeps something again: a device made after "Try again", units switched on the first screen, the
   next result. The "could not reach" line asks the shopper to press again: it stays until the next result.
7. **The shopping assistant's "hide" choice follows both.** `curtain.assistant.hidden` was the one key in the embed's
   storage that "Forget me" and "Remember me" did not cover. "Forget me" removes it, and one made while the server is
   asked is not stored; with "Remember me" off it lasts for the window and is not stored; a visit with it off removes
   what an earlier version left.
8. **Avatar storage that is full or cannot be read.** A picture that could not be stored (storage full) was replaced by
   storage's older copy when "Remember me" went off: the window now keeps the newer one. A key that cannot be read
   still leaves storage.
9. In face photo builds (review flag): a face photo chosen while the server is asked is dropped when its reading ends,
   as one chosen before the press already was.
10. **The popup's own requests end with the press.** Only the pictures were tied to the press (D65 point 6). A size
    counted, "Add to bag", the try link, or a 401 for any of them answered after the server erased the device made the
    client register a new device, unasked: stored under "Forgotten", or, when it came in the wait, left on the server
    with its key nowhere. The popup's client is retired at the press (`ApiClient.retire`): it sends nothing more, and a
    401 to it is final. A registration whose request had already left is waited for, and its device is erased with the
    rest; a 401 of another request read meanwhile no longer makes the client lose track of it (which also kept a second
    registration from starting without Web Locks). Device work that began before a 401 changed the key is not joined
    by the request asked again after it (a rotation that fell back to the still-valid key on a 503 handed it the refused
    key); new work starts once that one is done, so the two never register a device each. A rotation in flight does
    not hold the erase back when the page holds a key: the erase leaves at once with it (see point 15). When device
    work of the retired client gave the page a key after the erase had left (without Web Locks: a registration
    answered last, while the page still held its refused key), that device is erased too: the client tells which key
    an erase was carried out with (`erasedWith`), and a key no erase used is asked with before the forget ends (a first
    visit still registering at the press is erased the same way). The page goes on with a new client once the forget is done; a try link that was being asked
    at the press (a first visit still loading, or "Try again" pressed in the wait) is asked again by that client, like
    a new visit.
11. **A device of another page whose key was stored here is erased too.** Two pages of the embed that each went on
    after a forget hold two devices. The wipe took the stored key of the other one as this page's own, and one of the
    two stayed on the server with its key gone. The stored key of another device is now kept apart and erased with the
    page's own. One found while the server is asked (point 12) is kept past the plain forget: the footer then says the
    server could not be reached for everything, and the next press erases it.
12. **"Remember me" off keeps the newest key in the window.** The switch deleted the stored key, which may be the only
    copy of a key another page rotated; a later "Forget me" then erased a new device and left the shopper's own. The
    switch now reads the stored key in the transaction that deletes the rows, as point 1 does, also when "Forget me" is
    pressed before the switch's job has run. Of the page's own device only a newer key is taken (a rotation always moves
    the expiry on, as long as the api's `DEVICE_TOKEN_TTL_DAYS` (30) is longer than the week in which the client
    rotates; the env allows 1): the stored row can be an older one when the write of the page's newer key was refused, and taking
    it made the next press erase a new device instead of the shopper's.
13. **After a failed erase the newest key is kept.** When the erase failed before the wipe had read the
    stored key (the network error in the same instant), the older key was kept for the next press, which then erased a
    new device instead of the shopper's. The failure now waits for that read.
14. **The wipe is tried after an earlier failure of the database.** One refused write put the store in memory-only
    mode for the rest of the page, and "Forget me" then deleted nothing on the device and still said "Forgotten". The
    wipe is now always tried, on a new connection if the first fails. When it cannot be done the footer says so: "We
    could not delete what is saved in this browser. Press “Forget me” again, or clear this site’s data in your
    browser." Also when the database failed for the whole visit: rows of an earlier visit may be there. Only storage
    the browser does not let the embed use at all (no IndexedDB, opening it refused for security or in a private
    window, or Chrome's "The user denied permission to access the database." when its settings block the site's
    storage) counts as empty.
15. **The wait is bounded.** The time limit of a request ended when its answer's first bytes came in; an answer whose
    body stalled kept the forget underway for good (no further press, nothing stored, no line). The body now has a
    limit of its own, on silence (`ApiClient`, every request): it is cut once nothing more has come for the request's
    limit, while a large answer that keeps coming on a slow line is read in full, and the client's own ledger write
    between head and body does not count. A 401 whose body did not arrive whole leaves the key as it is. And the erase
    leaves at once with a key that is still valid, also in its last week or while a rotation of it is underway, instead
    of after the rotation: in the turn of the press, with keepalive.
16. **"Remember me" switched on as the server answers** brought the forgotten measurements back from the switch's own
    closure into the store, and in one timing onto the device. They are not saved again.
17. Not done:
    - Closing the window after the server could not be reached drops the key, and that device can then no longer be
      erased from this browser. The key is not kept on the device for a later visit: after "Forget me" nothing is
      stored. The device's pictures leave the server after 24 hours; its rows stay.
    - A device whose newest key reached no page (the answer to a rotation was lost), or whose key expired longer ago
      than the rotation grace (210 days without a visit, with the defaults), cannot be erased from a browser either:
      the client makes a new device and erases that one. The footer then says "Forgotten", which is true of the
      browser only. Since D68 the server erases devices which can never sign in again, once their newest key is dead
      (212 days with the defaults); that closes both, though not at once. Since D69 the erase takes the newest key
      whatever its age, and a key the api refuses to rotate is used to erase its device before a new one is made, so
      only the first case (a key that reached no page) remains.
    - Other tabs of the embed that are open at the press (as D65 point 8): a popup in another tab keeps its own memory
      and stores again as it is used. Pressing "Forget me" again, in either tab, erases what was stored since, on the
      device and on the server.
    - Nothing on screen says that the forget is underway while the server is asked.
    - With storage full, the older picture stays in storage for the next visit; the newer one lives in the window.
    - Safari was not measured (no WebKit build on the machine the check ran on). `commit()` is in Safari 15 and later;
      without it the transaction ends by itself, as before.
    - An erase the server carried out but whose answer was lost (or stalled) reads as "could not reach"; the next press
      then makes a new device and erases that one (no harm, one row made and gone).
    - A size peek that is still loading on the same product page at the press has a store of its own: it can store a
      new device as it finishes. It shows nothing (the profile is gone) and the next press erases that device.
    - A size shown after "Forget me" for a try link that was resolved before it is not counted: the api unbinds the
      erased device from the try session (`set null`) and does not bind the new one (fit-shown answers 409
      `not_resolved`). In the merchant's favour; changing it is an api change of its own.
    - "Remember me" switched off while the plain forget runs (the last moment of the wait) deletes a stored key of
      another device without taking it: the page holds no key by then to tell own from other.

## D68 — The server erases devices that can never sign in again (14 Dec 2026)

Elmer's yes on 14 Dec 2026, after D67 point 17: devices that no browser or app can reach any more were kept for good.
Points 2 to 6 were sharpened after two independent review rounds (each finding verified); each fix has a test that
failed before it.

1. **Which devices.** A device signs in with its newest key only: rotation refuses every older one. That key works for
   `DEVICE_TOKEN_TTL_DAYS` (30) after it was handed out and may still rotate for `DEVICE_TOKEN_ROTATE_GRACE_DAYS` (180)
   past that. After that nothing can use the device: not the embed, not the app, not `DELETE /v1/me`. The hourly prune
   (`prune-renders`) now erases such a device two days later (`DEAD_DEVICE_MARGIN_DAYS`, for clock differences), as
   `DELETE /v1/me` does (`eraseDevices`, `services/devices.ts`): render files, fit signature, pairings, swipes,
   wardrobe, render jobs and ledger. Try sessions and usage counts the shop is billed for stay, without the device. With
   the defaults a device goes 212 days after its newest key was handed out (its last visit that renewed the key).
2. **By the key's own expiry, not today's setting.** New column `devices.token_expires_at` (migration 0015): the expiry
   of the newest key, stored at register and rotate before the key is signed; the key's `exp` is that moment rounded
   down to the second, so never later. A device with a stored expiry is dead once that expiry + grace + margin has
   passed. Lowering `DEVICE_TOKEN_TTL_DAYS` later therefore takes no device early: a key handed out with 30 days keeps
   its device for 30 + 180 + 2. A shorter grace later takes devices sooner, which is right: the auth code reads the same
   grace, so their keys can no longer rotate either.
3. **When the expiry is not known, the longest possible life.** Devices from before 0015 have no stored expiry, and an
   api from before D68 (still serving while a deploy switches over, or after a rollback) rotates a key without storing
   it. The trigger `devices_token_expiry_guard` (migration 0015) sets the column back to null whenever `token_version`
   changes without it, so a stored expiry always belongs to the newest key. For null the prune waits until
   `last_seen_at` + `DEVICE_TOKEN_TTL_MAX_DAYS` (365, the upper bound of the setting) + grace + margin: 547 days. The 28
   devices in production on 14 Dec are in this group; a visit that rotates the key makes the expiry exact again.
4. **The deck billing key carried the device id.** Deck sessions are billed once per
   `deck:<device>:<shop>:<item>:<day>` (`usage_events.idempotency_key`), and that key stayed after an erase, also after
   "Forget me". After every erase, and in every hourly prune, a key of a device that is gone (`device_id` null) becomes
   `erased:<row id>` (still unique; the device can never swipe again). The hourly pass also takes keys left by an erase
   of an api from before D68 (during a deploy or after a rollback). A partial index holds only such rows, so the pass is
   a lookup. The key of a try session (`intent:`) holds no device id and keeps deduplicating. Production had no deck keys
   on 14 Dec.
5. **Cheap, quiet and safe against a request underway.** 500 devices per batch, at most 20 batches a run (10,000 an
   hour); the rest waits for the next hour. Each erase (prune and `DELETE /v1/me`) first locks the device rows in its
   transaction: a request of the device that is underway, such as a swipe that bills a deck key in another tab, finishes
   first, and a later one fails on the missing device. The prune checks the condition again on the locked rows. New
   partial indexes on `try_sessions.device_id` and `usage_events.device_id`: erasing sets those to null, and without an
   index every erased device scanned both tables. Indexes on `devices.last_seen_at` and `devices.token_expires_at` for
   the select. The log has counts only, never a device id, and a failed query is replaced by an error with the database
   error code only: pg-boss keeps a failed job's error, and the query's message and parameters hold the batch's ids.
6. **No picture outlives its device.** "Forget me" while a hero render (`POST /v1/renders/hero`) was being made left
   the finished picture on the volume: the job wrote it after the erase, its row was gone, and the 24-hour clean-up works from rows.
   The same for "Forget me" in another tab between the job row and its person picture. Both now see that their row is
   gone and remove the file (the request answers 401 `invalid_token`), and a job whose device was erased before it
   started calls no provider, so nothing is paid for it.
7. **What it closes from D67 point 17.** A device whose key no browser holds any more (the window was closed while the
   server could not be reached, a rotation answer was lost, or the key expired past the grace) is erased once that key
   is dead, plus the margin. Not at once: the server cannot tell a dropped key from one a shopper still keeps.
8. In production on 14 Dec: 28 devices, the oldest made on 8 Dec 2026, none with a stored expiry; the first can go in
   June 2028 at the earliest unless its key is rotated. Nothing is erased now.
9. Not done:
   - The embed with "Remember me" off makes a new device on every open and drops its key when the window closes. Those
     devices stay until their key is dead (212 days). Done in D69: such a device now gets a 24-hour key and goes about
     four days after its last visit.
   - Merchant numbers of a closed month are frozen at their first read (analytics snapshots). A month first read more
     than about seven months after it closed no longer counts the swipes and wardrobe of devices erased since.
   - The privacy text is still a draft (`docs/legal/privacy.md`, not in force); its note on retention now describes
     this rule. The retention period itself stays a decision for the founder and counsel.

## D69 — A browser that does not keep the device key gets a short one (14 Dec 2026)

Elmer's yes on 14 Dec 2026, after D68 point 9: devices of the embed with "Remember me" off were kept for 212 days,
although no browser keeps their key once the window closes. Two independent review rounds followed (each finding
verified, each fix with a test that fails without it); points 2 to 7 carry what they changed.

1. **The ask.** `POST /v1/devices` and `POST /v1/devices/rotate` take `remember: false` (optional, `@curtain/schema`).
   The api then hands out a key of `DEVICE_TOKEN_SHORT_TTL_HOURS` (24) instead of `DEVICE_TOKEN_TTL_DAYS` (30). Absent
   or true: the 30-day key, as before, so the app, an older embed and every existing device change nothing. Each
   rotation hands out the kind asked for then: switched on, a short key becomes a long one; switched off, the other way.
2. **Short belongs to the key, not to the device.** New column `devices.short_key_version` (migration 0016, null for
   every existing device): the `token_version` that was handed out as a short key. The newest key is short only while it
   equals `token_version` and the expiry is stored (`hasShortKey`, `auth/device.ts`). An api that does not know the
   column (D68, still serving while a deploy switches over, or after an automatic rollback) bumps the version when it
   rotates and hands out a 30-day key that the browser may keep; that device is then under the long rules again,
   without a trigger. (A first version kept a `remember` flag on the device; the review showed that a D68 rotation left
   it standing on a 30-day key, which the prune then took three days after expiry.)
3. **A short grace.** A short key may rotate for `DEVICE_TOKEN_SHORT_GRACE_HOURS` (24) past its expiry, not 180 days
   (`shortKeyPastGrace`: 401 `invalid_token` after that). The dead-device prune of D68 takes such a device that long plus
   the margin (2 days) after the key's expiry: four days after the last visit that renewed the key. Both read the same
   row, so they agree whatever setting was in force when the key was handed out; an unknown expiry (null, the D68
   trigger) follows the long rules, short or not. The clause compares two columns, so it has a partial index of its
   own (`devices_short_key_expires_idx`, migration 0016); without it the hourly pass read the whole table, as every
   long key in its grace lies in its range (a test asks the planner). When `DEVICE_TOKEN_ROTATE_GRACE_DAYS` is set shorter than a day, that
   one holds for short keys too, in both places. A test asks twin devices at every edge (short, long, unknown expiry,
   rotated by a D68 api), one to rotate and one to be pruned: the prune never takes a device whose twin could still
   rotate, and takes it once the margin has passed.
4. **"Forget me" with a key of any age.** `DELETE /v1/me` now takes the device's newest key whatever its age
   (`requireDeviceForErase`: signature, device and version checked, expiry not). A popup left open for two days holds a
   short key that can neither sign in nor rotate, while the prune keeps its device two days more; without this, "Forget
   me" registered a new device, erased that one and said "Forgotten". An older key is refused as before
   (`token_rotated`), and the erase sends the key it holds as it is, also when expired; only an api from before D69,
   which answers `token_expired`, makes it rotate first and ask again. When another request comes first, the renewal
   of that key is refused (`invalid_token`) and the client would make a new device and drop the key; it now first
   sends `DELETE /v1/me` with the refused key (`eraseDead`, not waited for), so the dead device goes at once instead of
   two days later by the prune, and a later "Forget me" reaches all there is. The refused key leaves the page at once
   too: a "Forget me" pressed while the new device is being made waits for it and erases it, instead of asking with the
   refused key and making a device of its own (which, without Web Locks and answered last, pushed the other one's key
   out of the store; a test found it in the third review round). With an older key, an unknown device or a forged key
   that erase is refused and does nothing. The client also offers a key past the rotation grace by its
   own clock for rotation now (it used to register at once): the api's clock decides.
5. **The client.** The embed tells the `ApiClient` whether "Remember me" is on (`remember: () => store.remember`). Off:
   it registers and rotates with `remember: false`. A key it asked for as short is judged by its age on the page's own
   clock only, never by `expiresAt`: renewed once 12 hours old (half its life), and used as it is when a renewal fails
   while it is younger than 24 hours. A page clock that is a day off therefore renews once per 12 hours, not on every
   request; the server's `token_expired` still has the last word. Any other key is renewed at once as a short one. On:
   a key asked for as short (also one an older api answered with a 30-day key) is renewed at once as a long one; other
   keys by the 7-day rule as before.
6. **The switch.** Switching "Remember me" renews the key right away (`matchRemember`), not at the next request: the
   shopper may close the page first. It waits for device work already underway (a registration or rotation asked for
   under the switch as it was) and then checks the key; each switch calls it again, so the last one decides. Without a
   key it sends nothing, nor does a client that has sent an erase (the clients of "Forget me": a device they make
   exists only to be erased; following the switch there registered a device after the erase). A renewal that fails
   (offline) is left to the next request, which renews such a key too.
7. **Forget me and its stores of its own.** The in-memory store "Forget me" uses for a key it holds apart from its own
   keeps nothing, so a device it has to register to erase now has a short key. "Remember me" off takes the newest
   stored key along (D67) and now renews it as a short one at once; "Forget me" then erases that same device with it.
   The D67 tests run with the client wired as in production; the test server can model the api's expiry rules.
   Which stored key of the page's own device is the newer one is now decided by the token version the key names (its
   `ver` claim), not by its expiry: a rotation to a short key moves the expiry back by weeks, and a newer short key
   another tab stored was passed over by "Forget me" and by the switch.
8. **Checked:** api tests (24-hour key and kinds per rotation, the real auth path with a fake clock through the four
   days, the twin test, the erase with a key of any age, a long grace below a day, the prune's plan, the published
   numbers), client tests (renewal times, a page clock a day ahead, an older api, offline, the switch during a
   registration and during a renewal, the erase as it is, a refused renewal erasing the dead device, an erasing client
   ignoring the switch, the app unchanged), the store's key order, the production wiring of the embed's client, and
   embed tests through the fitting room (off → short, on → long and stored, off → short and gone from the device;
   after 49 hours "Forget me", a request or the switch first, each leaving no device; the switch during "Forget me").
9. Not done:
   - Merchant numbers count a closed month at its first read. The swipes and wardrobe of a shopper with "Remember me" off
     are erased with the device after about four days, so a month read after it closed no longer holds them; their try
     sessions stay, without the device, and only count as rows of a hidden group. This follows from erasing the device,
     as the shopper asked; numbers that outlive the device would need counts made before the erase.
   - "Remember me" switched and "Forget me" pressed straight after, and the popup closed within one round trip: the
     erase leaves with the key of before the switch's renewal, the server has rotated it already (`token_rotated`), and
     the erase is asked again with the new key only while the page is still open (D67 accepts the same for any rotation
     underway). The device then goes by the prune: within four days after a switch to off, 212 after a switch to on.
   - Switched on while the renewal cannot get through (offline) and the popup closed before any other request: the
     browser keeps the short key. A visit within two days renews it as a long one; a later visit gets a new device, and
     the old one goes by the prune.
   - Two tabs of one browser with "Remember me" on in one and off in the other: the tab that switched off renews the
     shared key as a short one and does not store it, so the other tab's next request finds its key rotated and
     registers a new device.

## D70 — Honest waiting, and free work before the tap (15 Dec 2026)

Elmer, 15 Dec 2026: "ga verder met northstar": step 2 of `docs/reports/claude/speed-cost-outfits.md` ("Honest waiting
and free prefetching"). Founder: nothing; it costs nothing and neither D62 number gets worse. Nothing paid starts
without a tap (D62), nothing new leaves the device, and "about 20 seconds" stays until real phones have reported their
waits (`render_tries` had no production rows on 15 Dec). One independent review (four angles, each finding checked by a
second agent: 11 confirmed, none on cost or privacy) and a check of the fixes; every fix has a test that fails without
it (mutants run).

1. **The wait line says what happens now, and nothing else.** A garment picture and a turn now report the same phases
   as the avatar (`wearOnAvatar` / `turnOnAvatar` take `onPhase`, `@curtain/avatar`): drawing when the request is out
   ("Putting the Linen Dress in size M on your avatar…", the size the request is made in), checking once its answer is
   in and this device checks it ("Checking the picture against your figure, on this device…"), "One more try…" only as
   a new request goes out. While our 3D figure is still being drawn on the device the line says so ("Drawing your 3D
   figure on this device…"); the avatar's "about 20 seconds" shows only once its request is out. The service's own
   steps (the second model, the outline) are not shown: the device cannot see them, and no line switches on a timer.
   "three times" left the two refusal lines: since D63 a garment can get two tries. One live region (`role=status`)
   stands before the tap, so the first phase is announced too.
2. **Our figure is drawn ahead, on the device only.** The front figure once the face is read (it is still sent only on
   "Build my avatar"), the side and back once a worn picture is shown; one at a time, in idle time, never while a paid
   picture is being made. In memory, at most four, keyed by everything they are drawn from (family, skin, turn and
   every `FigureBody` field), so another body or "Adjust my figure" draws anew; size and garment are no input. Forget
   me and "Delete my avatar" drop them, and one finished after Forget me is not kept. A tap joins a figure still being
   drawn; one that then ran out of time is drawn once more from the tap with a full wait of its own (only while the tap
   still wants it), before the shopper is told.
3. **A figure that was not drawn is not sent (a cost bug).** The figure snapshot waited at most 12 s for the realistic
   body and then took the still anyway: an empty frame, which passes the api's checks and was paid for. It is now
   refused (`FigureSlowError`), with its own true line ("Your 3D figure took too long to draw on this device. Try
   again."), apart from a browser that cannot draw it at all. Every snapshot lets its WebGL context go at once, also
   when the mount fails, and so does the result's mannequin when it leaves the page.
4. **Something true stays on screen while a picture is made.** For a turn: the front picture, dimmed, with its estimate
   label; no size or side chip is live (a second paid tap). For a garment on a narrow popup (under 500 px; wider, the
   result's mannequin stands next to the card already): the shop mannequin in the size being made, with its rings and
   its estimate badge, captioned as such; never the picture of another size, and nothing where the 3D mannequin is not
   in use (no WebGL2, or it failed).
5. **A picture is shown under its own size only (found in review; older than D70).** When the popup's size changed
   while a garment picture or a turn was made, the picture of the old size was shown under the new size's caption and
   chip, and a turn could store it under the new size. Now a picture is kept under the size it was made in (it was paid
   for: shown free when the shopper picks that size again), and the card shows what the popup shows for the size on
   screen. A turn whose size left the screen while its figure was drawn sends nothing.
6. **Forget me (found in review; partly older than D70).** A figure refused after Forget me brought the erased picture
   back with a note; a working wait (with the new dimmed picture) stayed until the server erase ended; a face read
   during Forget me brought the selfie back; a tap after it hung on a wait line. Now Forget me leaves any wait at once,
   and nothing after it is drawn, asked, shown or noted. A card opened while the server is asked still reads a face,
   as before, but builds nothing.
7. **The shop photo is fetched once.** The popup header already loads the product photo through the media proxy when the
   popup opens (`GET /v1/sdk/media`); the picture routes now read those bytes (`ctx.media`, keyed by shop and address)
   instead of fetching the photo from the shop again, and wait for a download already underway. They never write into
   the proxy's cache (the proxy checks the allowlist and the image type only on a miss). A photo is made once at a
   time (`PhotoCache`), and in `wear` it is made while the avatar picture is checked. No new route, no client or SDK
   change, nothing paid. The api logs where each photo came from: `kept`, `shared`, `fetched`, or `joined` (waited for
   another request's), so each `shared` or `fetched` is one read or one fetch.
8. **The times stay as D65 defines them; no new column.** `tap_ms` still runs from the tap (`tapped()`, after the
   kept-picture and visit-limit checks, before the figure is awaited) to the verdict; a figure still being drawn at the
   tap stays inside it, one drawn ahead adds nothing. On first tries `tap_ms − try_ms` is the wait for our figure (about
   0 for a garment, which is the baseline), and `server_ms − edit_ms − outline_ms` holds the shop photo. Rows of the
   avatar and turns from before this deploy are not comparable on that difference.
9. Not done:
   - A "taking longer than usual" line: we do not know "usual" yet.
   - Warming the turn's other shop photos (its second and third) after a garment picture.
   - Stopping the tries when the shopper leaves the card ("Edit"): the picture is kept on the device and shown free on
     return; the tries already asked for are paid, as before.
   - A picture shown when Forget me is pressed stays on screen until the server erase ends and the card is removed (as
     before D70); nothing is asked or kept meanwhile.
   - On a wide popup with a long fit list, the result's mannequin can be above the visible part during the wait.
   - Phones are not measured: drawing a figure ahead costs the phone 2–3 figure fits per avatar (about 0.6 s each,
     measured off-phone), free for the merchant.

## D71 — The outfit board: a free look on the phone (16 Dec 2026)

Elmer, 15 Dec 2026: "ga verder met de northstar": step 3 of `docs/reports/claude/speed-cost-outfits.md` ("A free look
board on the phone"). The report left two things to the founder: the look UI and sizing for men's items. Both are
decided conservatively here under the founder's standing authority, and the board is switched on for our demo shops
only, so the founder sees it there before any other shop gets it. It costs nothing: no AI call, no request, nothing
stored, and neither D62 number gets worse. One independent review (four angles, each finding checked by a second agent:
14 confirmed, 1 refuted, 2 unsure and fixed anyway; none on privacy, one on cost: the product photos, below) and a check
of the fixes; every fix has a test that fails without it (mutants run).

1. **What the shopper sees.** Under the figure on the result, "Your outfit": this item in its size, then "Wear it with"
   the shop's own suggestions (D46) that can be worn with it, each with the size we advise for it on this device (D48).
   "Add" puts one on the mannequin in that size, with its own size chips (the advised size and its neighbours); the
   cross takes it off. A tap re-draws the rings on this device; no picture is made and nothing is sent. Keyboard focus
   goes to the new row's size after "Add" and back to the item's "Add" after the cross; the advised size is read out
   with "Add". No product photos on the board: they load through our media proxy (and from the merchant on a miss) on
   every result, before any tap, and a photo that failed was asked for again on every add; "What goes with it?" still
   shows them, on request.
2. **What goes with what.** By the closed garment category only (`outfitSlotOf`, `@curtain/schema`): a top, a bottom, a
   dress or a jacket. The same part twice, or a dress with a top or a bottom, cannot be worn together (D44.2); adding one
   takes the other off and the status line says so. Shoes and accessories have no size rings and are not on the board.
   Cardigans and knitwear are tops in the catalogue mapping, so one cannot be layered over a top yet.
3. **One ring per level.** Every item keeps its own rings from its own fit (`ringOverlayFor`, the shopper's body and
   height as for this item); where items meet one ring is drawn (`mergeOutfitRings`): a bottom's from the waist down
   (its waistband and seat sit there whatever is worn over it); elsewhere the item sized or added last, then this
   page's item. Each ring names its item for screen readers, each row says at which levels its rings are, the legend
   says "Each level shows one item's ring; the list under the figure says whose", and the ghosts are those of the item
   in focus at its own levels. Nothing is scored anew (rule 4). With "Hide size rings" the board and the figure's name
   say nothing about rings. The wait figure of a picture being made (D70.4) keeps this item's rings and name: the
   picture is of this item alone. With an outfit on the result's figure, the card shows that figure at every width (on
   a wide popup D70.4 showed none, as the result's figure stood next to the card; with an outfit it no longer shows the
   item being pictured).
4. **Men's items: no outfit.** No board on a men's page or beside a required 3D view, and a men's suggestion is never
   added (it carries no garment, D48/D20). The founder's question on men's sizing stays open.
5. **On by hand, demo shops only.** Operator switch `settings.outfitBoard` (not in the merchant's settings), only with the
   assistant on; the try answer then carries `assistant.board: true` and lists what can be worn with the item first,
   one part at a time, the ones the popup can size first (`orderForOutfit`). Off, the list and its order are as before.
   Switched on for woocommerce.curtain.fit and the Shopify demo store with
   `UPDATE shops SET settings = settings || '{"outfitBoard": true}' WHERE domain IN (…)`; the local demo seed has it.
6. **Page memory only.** The outfit lives in the popup's memory (`EmbedApp`), so "Edit my measurements" keeps it (an
   item that no longer fits the new body leaves the board and is never named as taken off); it is never stored or
   sent, nor posted to the shop's page, "Forget me" drops it, and "Remember me" off has nothing to clear. "Add to bag", "Choose size"
   and "See it on me" are for this item only, and choosing a size closes the fitting room, so the outfit is not kept:
   the board says so.
7. Not done:
   - A paid picture of the outfit: the `items[]` route, after the model test (step 4, ≤ $18, Elmer).
   - Keeping the outfit across product pages (the IndexedDB look cache, with the D66/D67 hooks).
   - Several items into the bag at once.
   - A 3D garment of a suggestion (D64: none in production).
   - "Under 1 s" per switch is not measured on a phone.

## D72 — The size rings follow the body as drawn (16 Dec 2026)

Founder, 16 Dec 2026, after checking the Shopify demo: "De ringen verspringen per meetplek (borst, zij en heup)."

1. **Cause.** Each 3D ring (D61) was an oval round the lofted figure's own section, while the figure on screen is the
   baked body fitted to the same girths. Their sections differ: the baked waist sits 0.4 to 1.4 cm forward of the
   lofted axis, the hips 0.5 to 0.7 cm back, and a man's chest is far flatter (half-depth 12.2 cm against 15.4 cm for
   104 cm). So a ring at the body's own girth stood 3 cm off a man's chest front and back and cut into his sides, sat
   forward of the waist and behind the hips: the same room read differently at each level.
2. **Now.** At chest, waist and hip the ring is the drawn body's own outline there (the convex hull of the mesh's
   horizontal section, where a tape lies), read off the mesh on screen once per body and only when a ring at a body
   level is drawn (`bodySectionsOf`, 3 to 7 ms). On the shop mannequin the outline is taken on the vest and briefs
   drawn over the skin (`BASE_LAYER_OFFSET_CM`, 0.30 and 0.28 cm), so a ring with no room lies on what the shopper
   sees. Every point moves the same distance along its ray from the outline's middle, then the path is scaled so it is
   exactly the ring's room (garment girth minus body girth) longer than the outline. The ring shows the room, not the
   tape: at the hip the outline is up to 6 cm shorter than the body's girth (the skin runs into hollows the tape
   bridges), so a ring of the garment's own length would stand off the hips at an exact fit.
3. **Kept as the oval:** a hem (it hangs free), and a level whose section cannot be read: no closed loop round the
   body's middle, or a tape more than 2 % longer than the body's girth. That happens when a chest far wider than the
   hips (bust 170, hip 75) merges with both arms in one loop; a tape round the torso alone is never longer than its
   girth (largest 0.999 of it over 270 test bodies).
4. **Checked** on the baked bodies of both families: on the skin, a ring of the body's own girth lies within 0.25 cm
   of the body all round; on the shop mannequin it runs through the vest and briefs (median within 0.1 cm); 8 cm of
   room is 1.27 cm of gap at the front, back and both sides of every level (spread under 0.15 cm); 6 cm short cuts in
   all round. Nothing is scored anew (rule 4): girths, colours and words still come from the fit engine.

## D73 — Every size of the chart to compare (16 Dec 2026)

Founder, 16 Dec 2026: the shop sells XS to 3XL, but in the popup "Compare sizes" offered only S, M and L.

1. The row held the advised size and its direct neighbours (STANDALONE §1.3.4–5). It now holds every size of the
   shop's chart, in chart order, each with its score. On a W/L chart (axes from the engine, or from the chart's own
   rows on a women's or unisex chart, which the engine does not split) it holds every waist at the advised leg; when
   the engine named a waist but could not check the leg, every leg of that waist (its note asks the shopper to choose
   their usual leg). The size picked on the shop page is always in the row, also on another leg.
2. **On a phone** (popup under 500 px wide) the row is one line that scrolls sideways and keeps the size on screen in
   its middle (the row scrolls, never the shop's page); wider, the chips wrap. The row is one Tab stop; the arrow keys,
   Home and End move along it (the radio group pattern).
3. Unchanged: the advice itself, the ghost rings (neighbours of the size on screen) and the outfit board's rows
   (advice and neighbours, so a look stays compact on a phone).

## D74 — The result in three columns, with an assistant that talks (16 Dec 2026)

Founder, 16 Dec 2026: "3 kolommen in de popup. Met zowel boven als onder nog ruimte voor tekst. Links het 3d model, in
het midden de shopping assistent (een chatbox die tegen je praat … en waartegen je kunt terugpraten in normale
mensentaal) en rechts alle data." Then, after the trade-off below: "Ja, bouw het".

1. **Layout.** Text above (the advice, the score, Compare sizes) and below (the estimate disclaimer, the 3D garment, the
   choose bar) spans the popup. Between them, by the popup's width: from 900 px three columns — the figure (17rem, with
   the rings and the outfit board), the assistant, the data (the fit per point, the picture card, "Size chart and
   details"); from 600 px the figure stands next to the assistant with the data under it; on a phone one column in that
   order. The frame may now be the SDK sheet's full 1040 px (was 960). Hiding the assistant gives the figure and the
   data the room again (two columns; the fit and the picture card side by side from 860 px, as in D53). Supersedes
   D53's widths, D49.5 ("one neutral card, full width") and D70 §4's breakpoint: the card's own figure while a picture
   is made is left out from 600 px, or from 900 px with the assistant open (from 600 px the chat stands between the
   figure and the card). On a phone the conversation grows under the sticky choose bar: while the shopper is in the
   chat, the popup's own page moves so the field stays above the bar (never the shop's page).
2. **The assistant talks, on the device.** It opens with the advice for the size on screen in plain words ("My
   estimate: size M is the one for you. It sits close at the waist and has room at the hips.") and answers chips or a
   typed question in English or Dutch: which size, more room or a closer fit, another size, a body part, length,
   fabric and stretch, how it runs, colours (after the face scan), what goes with it, why, privacy, measurements.
   `talk.ts` reads the question with word lists and answers only from what the fit engine already worked out
   (AGENTS.md rule 4), reusing the data column's own sentence sources so the two never disagree. It never says a
   percentage, every fit answer says it is an estimate, and a question it cannot answer (delivery, returns, price)
   gets an honest "I can't answer that here". Supersedes D46.1's three fixed questions; the colour and "goes with it"
   answers (D46, D48) are the same.
3. **No language model, nothing sent.** In December 2026 no on-device model is usable for phone shoppers (Chrome's
   Prompt API is desktop only, Apple gives web pages no access to its model, a downloaded model is too slow or too weak
   on a phone), and a hosted model (about $0.001 per conversation) would send the fit result and the typed text off
   the device, which breaks "your measurements stay on this device". So what the shopper types lives in the chat's
   memory only: never stored, logged, sent to the api, posted to the shop page or put in a URL, and gone when the popup
   closes (test). The one thing kept is the choice to hide the assistant (D67 rules, `assistantChoice.ts`). Escape in
   the field with text empties it instead of closing the popup. The field has the browser's spell check off: a cloud
   spell check ("enhanced" spell check, writing assistants) would otherwise send what is typed off the device.
4. **Later, not now:** a real language-model chat as an option per shop, off by default, with the shopper's explicit
   yes, a privacy-ledger line and counsel's review first (the D42 pattern). The marketing site's privacy ledger has
   no row yet for "what you type to the assistant stays on this device" (public content: the founder's call).
