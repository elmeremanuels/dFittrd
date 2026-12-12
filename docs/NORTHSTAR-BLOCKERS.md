# Northstar blockers

The northstar (HANDOFF §1, status page "the dot on the horizon"): *a shopper sees themselves wearing the garment in
their own size, rotates it, switches S, M and L, and the advice and the picture always agree — at the lowest cost to
the merchant.* (Cost added by the founder, 12 Dec 2026, D62: every step is also judged on the cost per shown picture
and the cost of preparing one garment; plan in `docs/reports/claude/render-cost-plan.md`.)

The realism-picture slice toward it is built and live-proven: the per-shop picture cap (D35), the first live fal
render via the TS adapter (A1, docs/reports/claude/photo-real-finish-test.md), size separation enforced only where the
grade is renderable (D36), and an honest "not size-specific" note in the embed. What is left is blocked on things only
the founder or external resources (a GPU, counsel, a validation budget) can provide. Each blocker below names what it
holds up, why it is blocked, the approach to clear it, and what I do the moment it is cleared.

| # | Holds up (northstar piece) | Why blocked | Status |
| --- | --- | --- | --- |
| B1 | The picture rotates | Front-view-only export + fidelity checks; side/back is unsolved R&D + paid validation | blocked (R&D + budget) |
| B2 | The picture shows the right size on every body | GPU/Blender re-bake + a domain judgment (OI-55/OI-54) | blocked (GPU + judgment) |
| B3 | Plans & image allowances in the product | Founder pricing/structure + Shopify billing (D34 §8) | blocked (founder) — structure ready (D35) |
| B4 | "Sees themselves" — the face route (D19) | Counsel copy + privacy policy for the face-photo exception | blocked (counsel) |
| B5 | Turn it on + the look is good enough | Founder ops decision (`AI_REALISM` on) + taste reviews | blocked (founder) |

## Approach per blocker

### B1 — the picture rotates
**Why.** `exportPasses` captures the **front** camera only (`packages/garment-viewer/src/mount.ts:205`), and the whole
fidelity check is defined on a front view: "front width" at the waist/hip and the size-separation features have no
meaning at 90°. Showing an AI render at an angle the checks cannot verify would break the guarantee that every render
is checked or refused (hard rule 3).
**Approach.** (a) let `exportPasses` use the current orbit azimuth; (b) make `checkFidelity` angle-aware — at
side/back enforce only the angle-agnostic checks (silhouette IoU, garment IoU, colour, hem) and skip width /
size-separation; (c) **live-validate** that the real model holds fidelity at side/back (costs generation $) and decide
the product shape (smooth multi-view vs. on-demand single angle, and the per-angle image cost against the cap).
**When cleared** (green light + a small validation budget): build (a)+(b) behind a flag, fake-provider-tested, then
spend the budget on the live angle validation.

### B2 — the right size on every body (OI-55 + OI-54)
**Why.** Advice and the 3D gate run the same `pullOnCheck` on different body numbers: advice on hip circumference
(114 cm), the gate on `widestBelowWaistCm` (~117 cm). That ~3 cm is mostly a convex-hull artifact bridging the
avatar's splayed legs, not real anatomy (OI-55, `docs/OPEN-ISSUES.md`). The reconciliation (size the gate on the
hip-ring girth, no change to the pure fit engine) is pure logic, **but** actually drawing AU 16 at hip 114 needs a
re-baked Blender drape (GPU, git-ignored bakes) and a domain judgment that the 3 cm is not real — confirmed against a
real body.
**Approach.** With a GPU/Blender: apply the measure change in `bakeGate.ts` + the server planner, re-run
`drape_blender.py`, add a regression test. Full detail and file/line references live in OI-55.
**When cleared** (GPU available + the 3 cm confirmed artifact): do the logic fix + re-bake together.

### B3 — plans & image allowances in the product
**Why.** D34 §8 explicitly defers "the plans in the product itself"; the plugin still bills the single D17 plan. The
numbers (Start/Groei/Schaal, 50/150/400 images, $0.35/extra) and the structure are a founder/pricing decision, and
wiring them needs Shopify billing lines.
**Approach.** The cap is now **plan-aware** (D35 §4 updated): `imageCap()` reads `planInfo(shop).includedImages` when
set, else the server default — so the founder's per-plan numbers slot into `PLAN_SPECS` with no further plumbing. What
remains is the founder's numbers + the billing lines.
**When cleared** (numbers decided): fill `PLAN_SPECS.includedImages` and add the billing line; the enforcement already
works.

### B4 — "sees themselves": the face route (D19)
**Why.** D19 is the one exception to hard rule 1 (a head-and-neck face photo may leave the device, opt-in, in memory,
never stored). It cannot be built without the consent copy, the privacy policy and the terms (counsel, D20.4). Today
only the build flag `VITE_AVATAR_FACE_PHOTO` exists; no session endpoint accepts a face (OI-57, OI-58).
**Approach.** With counsel's text: build the opt-in face capture (head/neck, Web Worker, `apps/web/src/features/
capture/`) and the in-memory session route per D19 — processed and deleted when the result returns, never stored,
logged or passed to a merchant.
**When cleared** (consent/privacy copy in hand): build the route and the capture flow.

### B5 — turn it on + the look is good enough
**Why.** Turning `AI_REALISM` on in production is a founder ops decision; whether the avatar "looks like them" well
enough (male shape v2, skin v2, lighting) is the founder's taste judgment (STATUS "waits on the founder").
**Approach.** I provide the go-live checklist and the look-review artefacts; the founder decides and flips the flag.
**When cleared:** nothing more from me is required to switch it on; I pick up any follow-ups the review raises.

---
References: `docs/OPEN-ISSUES.md` (OI-54, OI-55, OI-57, OI-58), `docs/DECISIONS.md` (D34, D35, D36),
`docs/reports/claude/photo-real-finish-test.md`, `docs/STATUS.md`.
