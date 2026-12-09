# Realism v3: the avatar bake-off (3 Dec 2026)

Scripts used to choose how the avatar of "Try it yourself" is made (infra/hostinger/api/render.php). They call fal.ai
with the placeholder `Key proxy-injected`: in a Claude Code cloud session the network proxy puts the real key in;
elsewhere set it yourself. No key and no test photo is in this folder; test images stay outside the repository.

- `fal.py`: the models compared (`MODELS`) and one call, `edit(model, out, prompt, images, …)`. Set `FAL_LEDGER` to a
  file to keep a line per call with its list price.
- `prompts.py`: the wordings tried. The final ones are in render.php (`PORTRAIT_FACE`, `WEAR_DRESS`, `WEAR_BOTTOM`).
- `tryon.py`: the FASHN call the garment step was compared against.
- `seg.py <image> <mask.png>`: person outline (BiRefNet).
- `measure.py <figure-mask> <stature-cm> <reference-face> <photo,mask> …`: waist and hip against the figure, head
  scale, head tilt, likeness to the reference face and the skin seam between face, neck and legs. Needs Python
  `mediapipe` and the face landmarker model of `apps/site/.models/`.
- `sheet.py <out.jpg> <height> label=image …`: a contact sheet.

Result: docs/reports/claude/photo-real-finish-test.md, "Avatar v3"; decision D31.
