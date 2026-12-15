/**
 * D71: the size rings of an outfit on one figure. Every item keeps its own rings, from its own fit on this device
 * (`ringOverlayFor`); where items meet, one ring per level is drawn, so the figure never shows two girths at one
 * height. A bottom's rings hold the waist and everything below it (its waistband and seat sit there whatever is worn
 * over it); elsewhere the item sized or added last wins, then this page's item. Nothing here measures or scores: it
 * only picks whose ring to draw (AGENTS.md rule 4). Kept free of the 3D viewer (check-viewer-chunk.mjs).
 */
import type { OutfitSlot } from '@curtain/schema';
import { embedStrings } from '@/embed/strings';
import type { Ring, RingKey, RingOverlay } from './rings';

export interface OutfitPart {
  id: string;
  name: string;
  slot: OutfitSlot;
  /** This page's item. */
  main: boolean;
  /** Its rings in the size it is shown in (null: none can be drawn). */
  overlay: RingOverlay | null;
}

export interface OutfitRings {
  /** One ring per level, each with its `owner`; the ghosts of the item in focus at its own levels. Null: no ring at all. */
  overlay: RingOverlay | null;
  /** The levels each item's rings are drawn at (empty: none of its rings is drawn). */
  levels: Record<string, RingKey[]>;
  /** The item whose neighbouring sizes are the ghosts (null: no ghosts). */
  ghostsOf: { name: string; sizes: string[] } | null;
}

const LEVELS: readonly RingKey[] = ['bust', 'waist', 'hip', 'hem'];

export function mergeOutfitRings(parts: readonly OutfitPart[], focus: string | null): OutfitRings {
  const mainId = parts.find((p) => p.main)?.id ?? null;
  const focusId = focus !== null && parts.some((p) => p.id === focus) ? focus : mainId;
  const rank = (p: OutfitPart, key: RingKey): number => {
    if (key !== 'bust' && p.slot === 'lower') return 0;
    if (p.id === focusId) return 1;
    if (p.main) return 2;
    return p.slot === 'full' ? 3 : p.slot === 'upper' ? 4 : 5;
  };
  const levels: Record<string, RingKey[]> = Object.fromEntries(parts.map((p) => [p.id, [] as RingKey[]]));
  const rings: Ring[] = [];
  for (const key of LEVELS) {
    let best: { part: OutfitPart; ring: Ring } | null = null;
    for (const part of parts) {
      const ring = part.overlay?.selected.rings.find((r) => r.key === key);
      if (ring && (!best || rank(part, key) < rank(best.part, key))) best = { part, ring };
    }
    if (!best) continue;
    levels[best.part.id]!.push(key);
    rings.push({ ...best.ring, owner: { id: best.part.id, name: best.part.name, size: best.part.overlay!.size } });
  }
  if (rings.length === 0) return { overlay: null, levels, ghostsOf: null };

  const focusPart = parts.find((p) => p.id === focusId && p.overlay && levels[p.id]!.length > 0) ?? null;
  const own = focusPart ? levels[focusPart.id]! : [];
  const ghosts = (focusPart?.overlay?.ghosts ?? []).map((g) => ({ ...g, rings: g.rings.filter((r) => own.includes(r.key)) })).filter((g) => g.rings.length > 0);
  const drawn = parts.filter((p) => levels[p.id]!.length > 0);
  // Each item's notes say where its own numbers come from; with more than one item drawn, each note names its item.
  const notes = drawn.flatMap((p) => (p.overlay?.notes ?? []).map((n) => (drawn.length > 1 ? embedStrings().outfit.noteOf(p.name, n) : n)));
  const size = focusPart?.overlay?.size ?? drawn[0]!.overlay!.size;
  return {
    overlay: { size, selected: { size, rings }, ghosts, notes },
    levels,
    ghostsOf: focusPart && ghosts.length > 0 ? { name: focusPart.name, sizes: ghosts.map((g) => g.size) } : null,
  };
}
