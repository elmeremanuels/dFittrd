# Speed, cost and outfits (12 Dec 2026)

Founder, 12 Dec 2026: cost reduction must go hand in hand with speed; a picture with one article takes too long; later a shopper tries several items from one shop, so not everything should go to the AI engine. Research (4 readers), three designs (speed-, cost-, outfit-first) and a judge; read-only. The judge's report follows unchanged.


I checked four facts in the repo. The paths below are relative to /Users/intothesource_elmer/curtain/deploy-vps:
- **The Pro hold bug is real.** `holdUntil` is set as soon as Nano Banana 2 is slow, even when it still wins (packages/tryon-providers/src/avatar/provider.ts:184). After that, every picture goes to Pro first (:162).
- **D64 exists** (commit 4333071, docs/DECISIONS.md:1143). An approved 3D bundle is now drawn on the shop mannequin. No bundle is in production, and the loft shape is not good enough for brands. This makes the brief out of date where it says "garment on mannequin not done".
- **`garmentKept` is a narrow check.** It only refuses a picture whose waist or hip is narrower than the figure's (packages/avatar/src/shape.ts:96-100). It cannot see a wrong, missing or swapped garment, or a changed face.
- **`render_tries` stores no timing** (apps/api/drizzle/0013_render_tries.sql). The D63 week will give pass rates and cost, but no waiting times.

### Scores (1–10)

| Design | (a) Latency | (b) Cost | (c) Outfits | (d) Feasibility | (e) Honesty | Total |
|---|---|---|---|---|---|---|
| 1 Speed-first | 8 | 7 | 7 | 7 | 6 | 35 |
| 2 Cost-first | 7 | 9 | 7 | 7 | 8 | 38 |
| 3 Outfit-first | 7 | 8 | 9 | 8 | 7 | **39** |

**Design 1 (speed-first)**
- Strengths: it covers the most speed levers: a fal queue-aware fallback, the outline drawn on the phone (with the figure's outline from our own 3D render), and an optional one-tap flow for new shoppers. It keeps the first model test on fal only.
- Weaknesses:
  - The 6–10 s target rests on vendor claims.
  - It says two pictures at once (parallel candidates) need no founder yes.
  - It calls the first week "free", but steps 1–5 add up to about 8–11 days.
  - The outfit route only comes at step 10.

**Design 2 (cost-first)**
- Strengths, mostly cost discipline:
  - Shared standard-figure pictures use the plain-head D61 mannequin, so they hold no shopper data.
  - The phone downloads all 3 and picks the nearest figure itself, so the server never learns the shopper's size.
  - Pictures are prepared lazily, not for the whole catalogue.
  - Two pictures at once only on a model of 0.02 USD or less.
  - The second half of work package 4: no AI picture for garments that rarely pass the check.
  - The fal call stops when the phone disconnects.
  - It caught D64 and the privacy error in the models research.
- Weaknesses: the outfit picture comes late (step 9, 2–3 weeks), with no cheap test before building it.

**Design 3 (outfit-first)**
- Strengths:
  - It answers the founder's question directly: the number of AI pictures follows the looks a shopper asks to see, not the combinations they browse.
  - Day one stores the milliseconds of each try.
  - An outfit test of 3 USD or less (work package 8) comes before any build.
  - Slot rules: a top goes with a bottom, a dress takes no bottom.
  - Its model test scores whether each item is actually in the picture.
  - It names the `garmentKept` blind spot.
- Weaknesses: it claims "0.6 s for every item, size and angle" in the end state, and it puts Pruna in the model test.

### Claims the brief (or the repo) contradicts

1. **D1: 6–10 s per shown picture, and 6–8 s with two at once.** Not supported.
   - Nano Banana 2.1 was measured at about 15 s at medium thinking.
   - FLUX 3.1 Fast's 3–4 s is a vendor claim.
   - Our own Nano Banana 2 shows how far vendor claims run off: 4–10 s claimed, 10–16 s measured (DECISIONS:950; photo-real-finish-test:128). The roughly 3 s outline and the round trip come on top.
2. **D1: "the first week of steps is free".** The listed effort is about 8–11 days.
3. **D1 step 8: two pictures at once need no founder yes.** On the same model, two at once always cost more per shown picture than tries one after another. The saving comes from the cheaper model, not from running two. D62 (DECISIONS:1107-1109) needs a yes for any step that makes a number worse. D2 has this right.
4. **D1 and D3: the "about 20 seconds" copy is wrong because 36–41 s was measured.** That 36–41 s was measured in a test browser with a slow software renderer (photo-real-finish-test:197-204). The time on a real phone is not measured. Measure first, then fix the copy.
5. **D3 step 12: "every item, size and angle in about 0.6 s".** The 0.6 s is the fit of one realistic body (DECISIONS:1049). The brief says the speed for two layered garments is unknown.
6. **All three: the outline on the phone saves "about 3 s per try".**
   - That rests on one 3 s BiRefNet measurement during the D59 outage (DECISIONS:924).
   - The phone's own segmentation time is not measured, so the net gain is under 3 s and unproven.
   - D1's "the multiclass segmenter has a clothes class" is not in the brief and is untested against the 0.92 limits.
7. **All three: a route deadline, or skipping `count()`, means "nobody pays for pictures nobody sees".** Only the merchant's count changes. Whether fal bills a dropped or aborted call is the open D59 question (DECISIONS:938), so Curtain may still pay fal.
8. **D1 and D2: the shape-check pass rate as the main quality score in the model test.** `garmentKept` cannot detect a wrong garment or a changed face (shape.ts:96-100). People must also score whether the garment is right and whether the face still matches.
9. **The models research, takeaway 4: cache pictures on our server or a CDN, keyed per avatar.** This conflicts with D19 (DECISIONS:129): results live on the device, and the ledger sets `retentionHours: 0` (avatar.ts:201,241,282). All three designs reject it, correctly.
10. **D3: Pruna and Google batch.**
    - Both are outside fal, so both are new data processors.
    - Pruna would receive the avatar, which is derived from the face, so it needs the D19 lawyer review first.
    - Leave both out of the first test.
11. **D2: standard-figure pictures made at a product's first popup open.** That is a paid step without a tap, against D62.3 "no picture made unasked", unless the founder agrees. DECISIONS:290 ("prepared once") supports it. D2 does flag it as needing a yes.

### Synthesized recommendation

Design 3 is the backbone, with the cost discipline of D2 and the plumbing of D1 grafted on.

#### (1) Answer to the founder

**English**

Yes, it is in line with the cost plan, and more than that: here speed and cost leak in the same two places.
1. Refused tries. Every try is a full chain of about 15–20 s and 0.08 USD, at about 1.9 tries per shown picture. Getting it right the first time cuts both, from about 30 s and 0.15 USD to about 20 s and 0.10 USD (estimate).
2. Sending the AI things the phone can show for free: every size, every item, every combination.

The rule: browsing (sizes, items, combinations) stays on the phone, free and instant. The AI makes only the one look the shopper asks for, with all its items in one call, so 3 items cost about what 1 does. Speed and cost only pull apart when we buy speed with extra calls (two tries at once, the Pro backup). We do that only on a model cheap enough to stay at 0.05 USD or less per shown picture.

**Nederlands**

Ja, het past in het kostenplan. Sterker nog: snelheid en kosten lekken bij ons op dezelfde twee plekken.
1. Afgekeurde pogingen. Elke poging is een volledige keten van ongeveer 15–20 s en 0,08 USD, met gemiddeld ongeveer 1,9 pogingen per getoonde foto. In één keer goed scheelt dus allebei: van ongeveer 30 s en 0,15 USD naar ongeveer 20 s en 0,10 USD (schatting).
2. Dingen naar de AI sturen die de telefoon gratis kan laten zien: elke maat, elk item, elke combinatie.

De regel: rondkijken (maten, items, combinaties) blijft op de telefoon, gratis en direct. De AI maakt alleen de ene look waar de klant om vraagt, met alle items in één aanroep, dus 3 items kosten ongeveer wat 1 kost. Snelheid en kosten gaan alleen tegen elkaar in als we snelheid kopen met extra aanroepen (twee pogingen tegelijk, Pro als reserve). Dat doen we alleen op een model dat goedkoop genoeg is om op 0,05 USD of minder per getoonde foto te blijven.

#### (2) Target architecture

| Layer | Runs where | Latency | Cost per view |
|---|---|---|---|
| **L0 Browse, free** | Phone | Under about 1 s. Mannequin fit 0.6 s and plain head 80 ms, both measured. | 0 |
| **L1 Look cache** | Phone only (D19), never the server | About 0 s on a hit | 0 |
| **L2 Shared prepared work, non-personal** | Server, made once, served immutable | About 0.3–1 s download (estimate) | 0 per view; preparation about 0.05–0.31 USD per product, model-dependent (estimate) |
| **L3 Live AI finish, on a tap only** | Phone, then api, then fal; check on the phone | See below | See below |
| **L4 Provider plumbing** | api | See below | See below |
| **L5 End state (phase C/D)** | Phone, after a one-time GPU bake per garment | Multi-garment speed unknown | 0 per view |

- **L0 Browse, free.**
  - Size advice per item from the fit engine, with `pairSize` for paired items.
  - The D61 mannequin with the rings of all items in the look merged.
  - The D64 3D garment where an approved bundle exists.
  - S/M/L switching and building a look of 2–4 items all happen here, never in the AI.
- **L1 Look cache.** IndexedDB on the phone, with a key that ignores item order: avatar + sorted(item@size) + bottom + view.
- **L2 Shared prepared work.**
  - Now: shop photos fetched and resized, plus a slot per product.
  - Later, only after demand and a founder yes: the plain-head mannequin wearing the product photo, 3 figures per audience, front view. The mask ships with the picture, the phone picks the nearest figure and checks the picture again, and it is labelled an estimate.
- **L3 Live AI finish.**
  - One edit call per look: the avatar plus 1–3 shop photos, front view only. Side and back views each need a further tap.
  - Checked on the phone, and shown only if it passes.
  - Today: about 15–20 s per try, about 30 s on average, about 0.15 USD per shown picture (estimates).
  - After fewer refused tries on Nano Banana 2: about 20 s and 0.10 USD.
  - After a cheaper model passes our own test: 0.04–0.05 USD. Its speed is unmeasured.
  - A look costs one call, not one per item. Its pass rate is unmeasured.
- **L4 Provider plumbing.**
  - The Pro hold only after a real failure, an outline timeout of about 10 s, a route deadline of about 60 s, and no automatic retries on fal's side.
  - Later: a fallback that watches fal's queue, and a cheap fallback model instead of Pro at 0.15 USD.
- **L5 End state.** Layered 3D outfits on the phone. This needs a GPU and better builders first (D64), and remains blocked until then.

#### (3) First 5 steps

For one developer-agent, about 2.5–3.5 weeks in total.

**Step 1. Measure the wait and fix the timing bugs.**
- Effort: 1–1.5 days.
- What:
  - Store model, outline and route milliseconds in `render_tries`.
  - Have the phone report tap-to-shown milliseconds through `/v1/renders/outcome`. No personal data is involved.
  - Set `holdUntil` only after a real failure (provider.ts:184), or shorten the hold and keep racing Nano Banana 2.
  - Outline timeout about 10 s instead of 100 s (provider.ts:90,207).
  - Route deadline about 60 s.
  - Stop the fal call when the phone disconnects.
  - Send `X-Fal-No-Retry`.
- Speed: worst case drops from 120 s to about 60 s. In hold windows a try drops from about 27 s to about 16 s.
- Cost: about −0.07 USD per picture in hold windows.
- Founder: nothing. Record it as an amendment to D59.

**Step 2. Honest waiting and free prefetching.**
- Effort: about 2 days.
- What:
  - Show phases on the spinner (build.ts:230,256): drawing, checking, one more try.
  - Keep the mannequin in the chosen size on screen while the picture is made.
  - Warm `photoOf` when the popup opens.
  - Render the figure snapshots ahead of time (SeeItOnMe.tsx:313,368).
  - Fix the "about 20 seconds" copy only after step 1 has measured real phones.
- Speed: −0.3 to −5 s per tap (estimate), and a shorter perceived wait.
- Cost: 0.
- Founder: nothing.

**Step 3. A free look board on the phone.**
- Effort: 3–5 days. It runs during the week the D63 data comes in.
- What:
  - `AssistantPair` gets a productId and a slot (packages/schema/src/api.ts:268-283).
  - Pairs are picked by slot (apps/api/src/services/products.ts:300-338).
  - "Add to look" next to the link (AssistantTips.tsx:126-143).
  - The merged rings on the mannequin, plus the D64 3D garment where it exists.
- Speed: an item or size switch drops from 15–30 s to under 1 s.
- Cost: 0 per switch.
- Founder: approve the look UI in the popup, and decide on sizing for men's items (not available today).
- Done 16 Dec 2026 as D71 (docs/DECISIONS.md), differently from the plan above:
  - No productId or slot on the wire: the board works from the garment each pair already carries (D48), and its part
    comes from the garment category (`outfitSlotOf`, packages/schema/src/outfitBoard.ts).
  - Pairs are ordered by part only with the operator switch `settings.outfitBoard` (apps/api/src/services/products.ts,
    `assistantPairs`); off, the order is as before.
  - "Your outfit" sits under the figure (apps/web/src/embed/OutfitBoard.tsx), not in the assistant card.
  - The merged rings only (apps/web/src/render/outfitRings.ts): no D64 3D garment exists in production.
  - The founder's two questions were decided conservatively: the board is on for our demo shops only, and men's
    items get no board.

**Step 4. One model test (work packages 5 and 8 together).**
- Effort: 3–5 days, at most 18 USD of test spend.
- What:
  - On fal only: Nano Banana 2, Nano Banana 2.1 or 3 with minimal thinking, FLUX 3.1 Fast, and Seedream 5 Flash.
  - Inputs: 5 test figures × about 6 garments, plus looks of 2–3 items in one call.
  - Scores: the shape-check pass rate, people's own scores for garment fidelity (all items present and correct) and for identity, p50/p95 seconds measured with step 1's timing, and USD per shown picture.
- Speed: unknown until measured.
- Cost: 0.015–0.04 USD per call instead of 0.08 (list prices).
- Founder: the test spend, a judgement on how the pictures look, the model choice (D62.1), and staying on fal only for this round.

**Step 5. Fewer refused tries on the chosen model (work packages 2, 3 and the rest of 4).**
- Effort: 2–4 days, at most 10 USD of test spend.
- What:
  - Read a week of D63 data plus the timings from step 1.
  - Calibrate the check, starting with the open waist case at 0.89 against the 0.92 limit.
  - Wording per garment type in prompts.ts.
  - It comes after step 4 so the wording is not tuned twice.
- Speed: about 30 s to about 20 s on average (1.9 to about 1.2 tries, estimate).
- Cost: about 0.15 to about 0.10 USD per shown picture on today's model; less on a cheaper one.
- Founder: a week of real shop traffic. A yes or no on hiding the AI picture for garments under 7 of 10 first-try passes. A yes or no on two tries at once, and only if the chosen model costs 0.02 USD or less.

**Next, in this order:**
1. The outfit route, `items[]`, if step 4 passes. Founder: how a look counts against the 20 per session, the cap of 50 a month and the plan allowances.
2. The outline on the phone. Gate: the same verdicts on the 24 calibration pictures.
3. The fallback that watches fal's queue. First confirm that `X-Fal-Store-IO: 0` still holds in queue mode.
4. The IndexedDB look cache.
5. Lazy standard-figure pictures. Founder: the preparation cost (D62.1).
6. Sizes with the same fit sharing one picture. Founder, because it touches "advice and picture always agree".
7. The fitting room next to the cart. Founder: when a paid picture starts.
8. Phase C/D.

#### (4) Stop, or do not build

- **Stop the 10-minute Pro-first hold** after a slow answer that still succeeded. Do not keep Pro (0.15 USD) as the first fallback once the model test finds a cheaper one.
- **No AI call** on a size switch, on adding an item, or after the avatar passes its check, unless the founder says yes (D32, D62.3).
- **No N×M outfit pictures.** Do not chain single-garment try-on models, and do not draw the top first and add the bottom in a second call.
- **Do not cache or share shopper pictures** on our server, a CDN, fal webhooks or other storage (D19).
- **Do not move the shape check to the server** with the avatar's body bands; body measurements would leave the phone.
- **No two tries at once on Nano Banana 2** (about 0.14 → 0.18 USD per shown picture).
- **Do not pick a model from vendor claims or leaderboards.**
- **No providers outside fal** (Pruna, Google direct) before a D19 data-processor review.
- **No Google batch for live taps**, and no 2K pictures in the popup.
- **Do not prepare standard-figure pictures for the whole catalogue** up front.
- **No image generation on the phone or in the browser.**
- **Do not show brands today's loft or tape 3D garments** (D64).

Paths checked: /Users/intothesource_elmer/curtain/deploy-vps/packages/tryon-providers/src/avatar/provider.ts, /Users/intothesource_elmer/curtain/deploy-vps/packages/avatar/src/shape.ts, /Users/intothesource_elmer/curtain/deploy-vps/apps/api/drizzle/0013_render_tries.sql, /Users/intothesource_elmer/curtain/deploy-vps/apps/api/src/routes/avatar.ts, /Users/intothesource_elmer/curtain/deploy-vps/docs/DECISIONS.md (D19 at line 129, D64 at line 1143), /Users/intothesource_elmer/curtain/deploy-vps/apps/web/src/embed/strings/en.ts:1049.
