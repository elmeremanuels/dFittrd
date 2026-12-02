# Realism v2 bake-off harness (2 Dec 2026)

Scripts used to choose the photo-real pipeline of "Render on my figure" (infra/hostinger/api/render.php). They call
fal.ai with the placeholder `Key proxy-injected`: in a Claude Code cloud session the network proxy puts the real key in;
elsewhere set it yourself. No key and no test photo is in this folder; test images stay outside the repository.

- `edit.py <nano|seedream|kontext> <out> "<prompt>" <image> [image …]`: one reference-image edit.
- `seg.py <image> <mask.png>`: person outline (BiRefNet).
- `iou.py <reference-mask> <mask> …`: outline overlap after scaling to the same height, plus the torso band ratio.

Result: docs/reports/claude/photo-real-finish-test.md, "Pipeline v2".
