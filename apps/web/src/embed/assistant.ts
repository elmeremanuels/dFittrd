/**
 * The shopping assistant (text only): at most three short tips under the size result, and only when the shop switched
 * the assistant on (`TryResolveResponse.assistant`). The size tip comes from the fit engine's own result on this device;
 * the "goes well with" tips are the shop's own product links. Nothing here leaves the device or invents a product.
 */
import type { AssistantPair, GarmentPayload } from '@curtain/schema';
import type { FitResult } from '@curtain/fit-engine';
import { neighbourSizes, pointLabelFor, usablePoints, type SizeAdvice } from './aboutYou';
import { embedStrings } from './strings';

export type AssistantTip = { kind: 'size'; text: string } | { kind: 'pair'; name: string; url: string };

export interface AssistantInput {
  fit: FitResult;
  advice: SizeAdvice;
  selected: string;
  audience?: GarmentPayload['audience'];
  pairsWith: readonly AssistantPair[];
}

const MAX_PAIRS = 2;

export function assistantTips({ fit, advice, selected, audience, pairsWith }: AssistantInput): AssistantTip[] {
  const t = embedStrings().assistant;
  const tips: AssistantTip[] = [];
  const size = advice.size;
  if (size && !advice.noPoints) {
    if (selected !== size) tips.push({ kind: 'size', text: t.looking(selected, size) });
    else tips.push({ kind: 'size', text: t.yourSize(size) });
    const around = neighbourSizes(fit, size);
    const i = around.findIndex((s) => s.size === size);
    const points = usablePoints(around[i]);
    const close = points.find((p) => p.band === 'snug');
    const room = points.find((p) => p.band === 'roomy' || p.band === 'loose');
    const bigger = around[i + 1];
    const smaller = around[i - 1];
    if (close && bigger?.wearable) tips.push({ kind: 'size', text: t.closeAt(pointLabelFor(close.point, audience).toLowerCase(), bigger.size) });
    else if (room && smaller?.wearable) tips.push({ kind: 'size', text: t.roomAt(pointLabelFor(room.point, audience).toLowerCase(), smaller.size) });
  }
  for (const p of pairsWith.slice(0, MAX_PAIRS)) if (p.url.startsWith('https://')) tips.push({ kind: 'pair', name: p.name, url: p.url });
  return tips;
}
