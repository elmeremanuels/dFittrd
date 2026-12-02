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
