/**
 * D70: what the "See it on me" card shows while a garment picture is made: the result's own shop mannequin, in the
 * size being made, with its rings and its estimate label. Given by the result screen, which draws that mannequin;
 * `null` from it (or no provider): nothing to show, as on a wide popup where the mannequin already stands next to the
 * card, or for a size other than the one on screen (never the picture of another size).
 */
import { createContext, type ReactNode } from 'react';

export const WaitFigure = createContext<((size: string | null) => ReactNode) | null>(null);
