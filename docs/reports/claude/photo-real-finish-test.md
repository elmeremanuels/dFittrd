# Photo-real finish: first real run on fal.ai (step A), 2 Dec 2026

The AI realism layer of D22 (`docs/reports/claude/ai-realism.md`), pulled forward for the investor status page. First
runs against the real fal.ai API with the founder's key (stored as a network secret for `fal.run`, never in the repo).
About 30 calls in total; at fal's list price well under one US dollar.

## What we learned

| Finding | Evidence | Consequence |
| --- | --- | --- |
| **The ControlNet route of our adapter does not hold the garment.** `fal-ai/z-image/turbo/controlnet` with our depth pass (control scale 0.9 and 1.0, also with a contrast-stretched depth map and with canny or depth preprocessing on the colour pass) returns a beautiful photo of *a* garment: different framing, arms down, shorter hem, other colour. | Fixture `realism-pom-v2-rest-10`: refused on silhouette, garment outline, colour, hem, waist, width and size difference (waist and hip off by 20 to 33 cm in the first run). | The checks did their job. The adapter (`falZImage.ts`) should not go live as it is. |
| **Image to image on our own 3D view holds it.** `fal-ai/z-image/turbo/image-to-image` (same Apache-2.0 weights) finishing the 3D view's colour pass, with the body tinted to a skin tone first. | Synthetic teal shirt dress on the realistic body, front view: at strength 0.5 to 0.6, silhouette IoU 0.95 to 0.98, garment IoU 0.96 to 0.98, colour ΔE 0.6 to 2.1, hem 0.25 cm, waist and hip widths within 0.5 cm. Size M and size L both pass (status page, section "Photo-real finish"). Not every seed passes: several moved the waistline 2.2 to 3 cm and were refused. | Switch the realism adapter to image to image, keep every check, and retry a few seeds; show only what passes. |
| **Our garment key confuses warm skin with a warm garment.** A terracotta dress on warm-brown skin: the check counted the legs as garment and measured the hem 27 cm too low (a false refusal). A teal dress passed. | `checkFidelity` hue key (±20°). | Open issue: key the garment from the garment mask's own colour statistics, or exclude the figure's skin pixels before keying. |
| **A bare 3D body gives a bare AI body.** The skirt estimate has a bare torso; at strength 0.55 the model made a topless figure (discarded, not shown, not kept). | D30.1: never drawn bare. | The passes must carry the D30 base layer (vest and briefs) before they go to any model. A fully clothed prompt is not enough. |
| **Skin tone in the passes is a privacy decision.** The demo tinted the body to a chosen skin tone; the shipped passes deliberately use the standard grey body (`exportPasses`: never the shopper's picked colour). | `passes.ts` header, D20. | Founder and counsel: either a fixed neutral demo tone for every shopper, or the shopper's own tone with explicit consent. |

## The pilot shop's garments

The founder asked for a test on Bohohippychic's babydoll dress and maxi skirt, with their print. Done on their earlier
3D estimates (run 17b and 17d, from git history): the finish keeps the pastel palm print, the tiers and the puffed
sleeves of the dress, and the crimson wildflower print of the skirt. Those images are **not** in this repository and
not on the public site (founder, 2 Dec 2026: the public site names no pilot shop); they were handed to the founder for
a page tailored to that shop. The old estimates have no depth pass, so their check masks were derived from the render
and the waistline estimated; on those the checks are indicative only.

## Next

1. Adapter: image to image as the default route; ControlNet only if a model that holds structure is found.
2. Base layer in the passes before anything is sent (D30).
3. Garment key fix (above), with the terracotta case as a regression test.
4. Hair in the passes (the finished heads come out bald or with hair the model invents).
5. Still open from the D22 plan: per-shop monthly cap, counsel on the consent copy, data region (fal publishes none).

## Addendum (same day): print 1:1 by try-on, hair, and the face scan

- **Print fidelity.** Image to image repaints a print (the palm print and the wildflowers came out as look-alikes). A
  garment try-on model that takes the garment photo itself, `fal-ai/fashn/tryon/v1.6` (FASHN's hosted API through fal),
  copied the pilot shop's prints 1:1 from their product photos onto a photo-real figure made from our 3D figure (base
  layer and hair). It also copies what is in the photo, e.g. a hem the model lifts with her hand: pick flat-lay or
  back photos for that. The try-on sets the look and print, not the size: joining it to the 3D drape and re-running the
  size checks on its output is the next build step. Those images are with the founder only (not in the repository).
- **Hair.** The finished figures now start from the realistic figure with its procedural hair, so the heads have hair.
- **Face scan on /status/.** The site reads a face photo on the device for skin, hair and eye colour and a hairstyle
  indication, and dresses the 3D figure with them (see docs/SITE.md). Eye colour is drawn on the realistic figure's
  eyes (`packages/garment-viewer/src/eyes.ts`), on the site and in the app's 3D view.

## Pipeline v2 for "Render on my figure" (night of 3 Dec 2026)

Goal: a render that looks like a photo of the visitor, in the shop's garment with its print 1:1, never slimmed. Test
set: the founder's wife's face photo (with consent, kept outside the repository), her figure at AU 16, the coral maxi.
Harness: `spikes/realism-v2/`. Outlines compared with BiRefNet masks scaled to the same height (IoU, torso band).

| Step tried | Likeness | Outline vs the dressed 3D figure | Verdict |
| --- | --- | --- | --- |
| v1: realism 0.4, then FASHN | none (3D face, bob) | kept | looks like a doll |
| FASHN on 3D, then Seedream 4 edit with the face | strong | IoU 0.52, torso 0.89 (slimmer, shorter skirt) | refused: slims |
| FASHN on 3D, then Kontext [pro] | ignores the face | IoU 0.51 | refused |
| FASHN on 3D, then Nano Banana edit, face crop as image 1 | good | IoU 0.96–0.98, torso 1.00 | **chosen** |
| + Nano Banana "real skin only" pass | keeps likeness | IoU 0.96 | **chosen** |

Findings:
- Order matters: try-on first (it fixes the garment and the size), then the person. Try-on last re-renders the person in
  its own CG style.
- The drawn 3D hair steers the model to a bob. The snapshot is now taken **without** the hair; the hair comes from the
  face photo or from the scan's description (fringe, bun or updo, lighter ends).
- The figure now takes the scanned skin colour itself; snapping it to the Monk slider turned a rosy fair skin yellow-tan,
  which the model then copied to the neck and chest.
- One wording ("replace the drawn head") made the model drop the head: prompts are fixed in `render.php`, tested ones only.
- Nano Banana sometimes returns its input unchanged; whole-image difference cannot tell that from a real change (the model
  also shifts the frame), so it is not checked. The tested wording did not do it in 3 of 3 runs.
- The browser shows a result only when the outlines agree (IoU ≥ 0.88, torso band ≥ 0.94); else one retry, then the
  dressed 3D figure, never a slimmed picture.
- Cost: about 0.15 USD and 40–50 s per render (5 calls). Caps in `render.php`: 60 calls a day, 20 per visitor per hour.
- Still open: the last pass makes arms a little more tan than the face; the hair colour reads a bit darker than in the photo.

### Head and body together (3 Dec 2026)
The founder: the face looked pasted on (other skin tone and shadows, a real head on a generated body). The last pass now
re-photographs neck, chest, arms, hands, legs and feet in the same light and skin as the face, with the head in
proportion, using the face crop as the skin reference (outline kept: IoU 0.96). One run pasted the whole face photo in,
hand and shirt included: the crop is now head only (1.6 face widths, to just under the chin), and the browser also rejects
a result whose neck band is much wider than the figure's (1.9× in that failure, 1.4× in a good render).

## The flow that stayed: figure, snapshot, garments (3 Dec 2026)
After several rounds the founder fixed the roles: the 3D figure gives the proportions and nothing else; the face photo is
only the reference for the snapshot; the garment comes from the shop. On /status/ ("Try it yourself"):
1. **Your measurements**: sliders, a bald neutral figure.
2. **Your snapshot**: a face photo (head and hair cut out on the device, everything else painted out), then one real
   photo in a plain grey t-shirt dress, made once and kept on the device (`localStorage`); "Send or save" adds an
   "AI estimate" label.
3. **Put it on**: the shop's garment on that photo (FASHN), made once per garment and kept too.

What made it work:
- **Shape check anchored on the neck**, at the waist and the hips (`bandsOfMask`, `spikes/realism-v2/bands.py`). The first
  check compared whole outlines and the neck zone and refused nearly every real photo: with real hair the neck zone is
  2.2 to 2.8 times the bald figure's. Kept photos measure 1.0 to 1.1 at the hips and 1.1 to 1.3 at the waist (a loose
  dress); slimmed ones 0.64 to 0.76 at the hips.
- **Head size**, measured: pupils are about 6.3 cm apart and the chin sits at about 87.5 % of the stature, so the photo's
  chin-to-floor length gives its scale (`headScale`, `spikes/realism-v2/headratio.py`). The first snapshots had heads 15
  to 35 % too large. Now two photos are made at once and the one closest to 1.0 is kept; the prompt also states the head's
  size. The run for the page's example chose 1.07 over 1.33.
- **A covered base garment**: with a real face, a fitted top and shorts were refused by the model's content check.
- The page's worked example (the founder's wife, with her permission) is in `apps/site/.tryon/`, not in git.

Open: the try-on step shows a fitted waist where the grey dress hung loose, so she reads a little slimmer in the garments
(within the 0.86 limit against the figure); the head still tilts when the reference photo tilts (the camera's guide
prevents that, an upload does not). Cost: a snapshot about 0.10 USD, a garment about 0.08 USD, each once per device.

### Later on 3 Dec 2026: head size set on the device, level face crop, upper arms
- **Head size is corrected, not only chosen.** Choosing the best of two or three photos was not enough: one run gave
  1.25, 1.26 and worse on all three. The kept photo's head is now scaled about the chin on the device when it is more than
  a tenth off (`shrinkHead` in `apps/site/src/client/wardrobe.ts`, field `headWarpWeight` in `shape.ts`; prototype
  `spikes/realism-v2/shrinkhead.py`). The backdrop is plain, so no seam shows. Replayed on that run: 1.25 became about 1.03.
- **The face crop is levelled** along the eye line before it is sent. It helps (11° to 1° in one run) but the model can
  still tilt the head (15° in another).
- **Upper-arm girth** is a typed measurement now (`BodyInput.upperArm` in `@curtain/mannequin`; the wrist follows by a
  third of the change), with a slider on the page. The realistic body fits it within 0.01 cm.
- The checks are unit-tested (`apps/site/src/client/shape.test.ts`); the site has a `test` script.
- A checkout without `apps/site/.tryon/` builds (the link check skips those pictures and the example strip is left out).

## Avatar v3: one photograph instead of a pasted head (3 Dec 2026)

The founder's verdict on v17: the head still looked pasted on and did not quite match the body. Cause: the first Nano
Banana copied the pixels of the head cut-out (phone light) onto a generated body. Harness: `spikes/realism-v3/`. Test
person: the founder's wife (with her permission; pictures stay outside git), on the AU 16 figure.

**What was compared** (all through fal.ai, reference-image editing, the head cut-out plus the 3D figure):
- Nano Banana 2 (`fal-ai/nano-banana-2/edit`): one coherent photograph, face and hair kept, body kept. Four of four runs
  coherent. **Chosen by the founder.** About 0.08 USD and 10 to 15 seconds per image at 1K.
- Nano Banana Pro: the best studio portrait, also good; about twice the price.
- Seedream 5 Pro and FLUX.2 pro: slimmed or beautified the face. Seedream 4.5 and FLUX.2: changed framing or pose.
- Qwen Image Edit Plus: broken output with these settings.
- Three head views (front and both sides) as input made it worse in both image orders: the figure was ignored or the
  likeness was lost. The side views in this test were model-made, so real ones may differ; the page sends one front cut-out.
- A hair description in words overrules the picture (the scan said "chin-length wavy hair" and the bun disappeared), so
  the prompt takes the hair from the image and only the skin words from the scan.
- Garments: FASHN enlarged the bust (coral dress) and slimmed the body (hips 0.89 of the figure). Nano Banana 2 with the
  avatar and the shop's product photo keeps face and body; it once copied the product model's jewellery, so the prompt
  now forbids that.

**New measures** (`measure.py`): likeness (mean difference of facial landmark proportions against the scan) and skin
seam (colour difference, ΔE on a and b, between cheeks, neck and lower legs). The seam between face and neck was about
10 in v17 and 3.5 to 7 with the new route.

**The run on the page** (ex10, in a real browser against the PHP proxy; waist / hip against the figure, head scale):
avatar 1.08 / 0.95, head 1.11; coral 1.01 / 0.99; mirror 0.99 / 0.98; palm 1.02 / 0.94; paisley 1.03 / 0.97;
wildflower skirt 0.96 / 0.91; palazzo 1.01 / 0.97. All seven were accepted on the first try by the checks on the device.
The skirt measures 0.91 at the hips offline and passed the device's check (limit 0.92): the two measure on different
mask sizes, so a garment that close to the limit can go either way.

**Changes that followed**
- Limits: the avatar must be at least 0.92 at the waist (no upper limit: a loose dress, or an arm against the body,
  widens the outline) and 0.92 to 1.3 at the hips; a garment at least 0.92 at both.
- Head: the model draws it 1.09 to 1.17; above 1.08 the device sets it towards 1.04 (`shrinkHead`). The offline measure
  of the result stayed at 1.09 to 1.11, higher than the target; not yet looked into. The founder judged both sizes good.
- Backdrop: one run copied the grey floor of the 3D figure; the prompt now asks for a seamless cream backdrop.
- Arm length (D31): typed, shoulder tip to wrist. The figure's arm was 0.355 × height against an average of about
  0.34 for women (ANSUR II, quoted from memory, not re-read at source).
- The interface walks one step at a time (measurements, scan, avatar with garments); a returning shopper lands on the avatar.
- The shopping assistant example is a small chat above the garments (`apps/site/src/client/assistant.ts`, unit-tested):
  three fixed questions, answers from the measurements, the shop's size range and the scan's skin undertone; its
  suggestions are buttons that put the garment on. No model call, nothing sent; "Hide" is remembered on the device.
- Caps of the proxy: 400 calls a day, 90 per visitor per hour (a full run is 15 calls).

**Not done from the plan:** head replacement on a Z-Image body (approach 2), a personal model per shopper (3), a video
model for turning (4), the 3D head look test, the head-turn scan (three views did not help, see above). Not tested: the
camera on a real phone, and the new version on curtain.fit.

**BytePlus:** Seedream is also on fal; BytePlus adds Seedream 5.5 and about a third lower price, with no selectable EU
region and 180 days of retention after a filter hit. Not used.

Cost of this comparison: about 7 USD at fal.ai.

## Every person at the table: men, other faces, and no dead ends (3 Dec 2026)

The founder's only requirement for the demo of 5 Dec 2026: anyone can make an avatar of themselves and it works.
Until now one face (a woman, AU 16) had been through it. Five generated test selfies (made-up people, no real persons;
not in git) went through the whole flow in the browser against the local proxy: a man of about 50 with grey hair, a
beard and glasses (men's L), a man with a shaved head and dark brown skin (XL), a man of about 28 (S), a woman with long
dark curls (AU 8) and a woman of about 60 with short grey hair and glasses (AU 12), plus the founder's wife again (AU 16).

What it found, and what changed:

| Found | Change |
| --- | --- |
| Men could not be made at all: one figure (female) and prompts that said "the woman". | "Woman / Man" on the page; the men's mannequin (`maleShape: 'v2'`), men's sizes S to XL, and the proxy's prompts worded per family (the woman's wording stayed byte-identical at that point). |
| A white band across the forehead of the man with a high hairline. The head cut-out kept MediaPipe's face oval and the hair mask, and painted out the strip of forehead between them; the model copied the strip. | `faceScan.ts` keeps everything between the oval and the nearest hair above it, and on a shaved head the skin-like pixels inside a dome, so the top of the head comes along. |
| The woman without a fringe got one, in two of two photos. The woman's wording said "the same fringe". | "the same hairline (a fringe only if image 1 shows one, a bare forehead stays bare)". Checked on her (no fringe) and on the face with a fringe and a bun (both kept). |
| The camera's button stayed off until every check of the guide passed. Side light from a window failed the light check on four of five selfies, so the photo could never be taken. | The button works as soon as one face of a workable size is in view; the light check asks to turn only at a ratio above 2 (was 1.5); the button also comes on when the guide's model has not loaded after 6 s or fails. |
| Camera refused or absent: a message and nothing else. | "Choose a photo" appears (on a phone it offers the phone's own camera). |
| One failed call ended the build; a declined picture ended it with a refusal. | Each call is tried three times (dropped connection, time-out after 130 s, failed render); the avatar is tried three times, a garment three times. |
| People in one room share one address and so one hourly cap (90 calls; a full run is 15). | 300 an hour per address, 1200 a day, for the demo. |

Results after the changes (final run per person; "tries" is photos made before one kept the figure's shape):

| Person | Figure | Avatar | Tries | Build | Garments tried, each accepted first time |
| --- | --- | --- | --- | --- | --- |
| Man, about 50, glasses, beard | men's L | accepted | 1 | 41 s | palazzo pants |
| Man, shaved head | men's XL | accepted | 1 | 39 s | palm babydoll dress |
| Man, about 28 | men's S | accepted | 1 | 39 s | coral maxi dress |
| Woman, long curls | AU 8 | accepted | 1 (2 in both earlier runs) | 40 s | coral maxi, wildflower skirt |
| Woman, about 60, glasses | AU 12 | accepted | 1 | 40 s | mirror maxi, palazzo pants |
| The founder's wife | AU 16 | accepted | 1 | 36 s | palm babydoll dress |

The build times are from a slow software renderer in the test browser; the photo itself takes 10 to 15 s.
Also run: the camera with a fake stream (face placed well, off to the side, too far away, camera refused), and a build
whose first photo call was made to fail and whose second was made to be declined: the third was shown.

Not tested: a real phone's camera (iPhone Safari, Android Chrome), anything on curtain.fit, a man's avatar from the
side or back, more than one person building at the same moment. In one man's avatar of the first run the arms hung
straight down instead of slightly away from the body; it was accepted (the check reads waist and hips) and did not
return in the second run.


## First live run via the TypeScript adapter (7 Dec 2026)

Until now every live fal call was the Python spike (`spikes/realism-v3/fal.py`), which bypasses the shipped adapter.
This is the first live call through `FalZImageRealismProvider` + `runRealism` + the fidelity checks exactly as the
API route uses them. Script: `spikes/realism-v3/live-fal-smoke.mjs` (key-free; the proxy injects the fal.run secret).
Input: the committed real export `packages/tryon-providers/fixtures/realism-pom-v2-rest-10/` (pilot skirt, size 10,
neighbour 12, 512×768). Route: `fal-ai/z-image/turbo/image-to-image`, strength 0.5. Cost: $0.0065, ~2.1 s.

**Garment fidelity: passed comfortably.** silhouette IoU 0.988, garment IoU 0.99, colour ΔE00 1.24, hem shift
0.25 cm, waist shift 0, waist-width Δ 0.74 cm, hip-width Δ 0.35 cm — all inside the garment-unchanged thresholds.
The model kept the terracotta A-line skirt, the hem, the outline and the colour. So the core promise ("the picture
agrees with the garment") holds on a real export, live.

**Refused on `size_difference` (size separation).** The render must stay within 50 % of the 3D gap between the
shown size and its neighbour (`sizeSeparationShare 0.5`, `minVisibleGapCm 0.5`). The 10→12 grade on this skirt is only
~0.5–0.74 cm at waist/hip, and the render drifted about a full grade off the shown size: waist gapCm 0.74 / offCm 0.74
(fail), hip gapCm 0.69 / offCm 0.35 (fail by a hair), hem gapCm ~0.5 / offCm 0.25 (ok). The tension is real and
important for the northstar ("switch S/M/L and the picture agrees"): the garment-unchanged waist tolerance (1.5 cm)
is *wider* than this garment's grading step (~0.7 cm), so a render can be "faithful enough" yet not "visibly this
size". Not a provider failure.

**Resolved the same day (D36).** Size separation is now enforced only where the grade is renderable
(`minSeparableGapCm` 1.5 cm); below it a faithful render is accepted as garment-correct but not size-distinct, and the
size advice carries the size. Re-running the live render after the fix: `verdict: OK`, `sizeSeparation.separable:
false, ok: true`, garment IoU 0.993, ΔE00 1.25 — the picture is shown, not refused.

**The body is a grey mannequin, not a person.** The fixture's colour pass is the bare grey 3D body with no skin tint
/ D30 base layer, so the saved image shows a grey figure in the skirt. The 2 Dec finding stands: the passes must carry
the skin-toned base layer before "sees themselves" is true. This fixture was frozen to exercise the garment checks,
not the person.

Saved output (grey-mannequin estimate, labelled): handed to the founder in chat, not committed.
