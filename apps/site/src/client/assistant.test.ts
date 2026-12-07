import { describe, expect, it } from 'vitest';
import { auOf, colourPicks, greeting, morePicks, sizeLine, toneLine, toneOf, type AssistGarment } from './assistant.ts';

const g = (id: string, min: number, max: number, suits: AssistGarment['suits']): AssistGarment => ({ id, name: id, kind: 'dress', min, max, colours: '', suits, also: '', why: '' });
const rail = [g('a', 8, 16, ['rosy']), g('b', 8, 14, ['warm']), g('c', 8, 16, ['warm', 'olive']), g('d', 8, 16, ['rosy']), g('e', 8, 16, ['warm'])];

describe('shopping assistant example', () => {
  it('reads the AU size from chest, waist and hips', () => {
    expect(auOf({ bust: 85, waist: 67.5, hip: 94 })).toBe(8);
    expect(auOf({ bust: 95, waist: 77.5, hip: 104 })).toBe(12);
    expect(auOf({ bust: 105, waist: 87.5, hip: 114 })).toBe(16);
    expect(auOf({})).toBe(12);
  });

  it('says which size to pick, or that the garment stops below the shopper’s size', () => {
    expect(sizeLine(12, rail[0]!)).toContain('pick 12');
    expect(sizeLine(16, rail[1]!)).toContain('goes up to AU 14');
    expect(sizeLine(6, rail[0]!)).toContain('pick 8');
  });

  it('finds the undertone in the scan’s skin words, and nothing without a scan', () => {
    expect(toneOf('fair skin with a rosy, pink undertone, blue eyes')).toBe('rosy');
    expect(toneOf('tan skin with an olive undertone')).toBe('olive');
    expect(toneOf('light skin with a warm undertone, brown eyes, warm blonde hair')).toBe('warm');
    expect(toneOf('')).toBeNull();
    expect(toneOf(null)).toBeNull();
    expect(toneLine('warm')).toContain('tend to');
  });

  it('suggests garments for the undertone, in the shopper’s size first', () => {
    expect(colourPicks('warm', 16, rail).map((x) => x.id)).toEqual(['c', 'e', 'b']);
    expect(colourPicks('rosy', 12, rail).map((x) => x.id)).toEqual(['a', 'd']);
  });

  it('offers what was not tried yet and comes in the size', () => {
    expect(morePicks(16, rail, new Set(['a'])).map((x) => x.id)).toEqual(['c', 'd', 'e']);
    expect(morePicks(16, rail, new Set(['a', 'c', 'd', 'e']))).toEqual([]);
  });

  it('greets with the size and how much of the rail comes in it', () => {
    expect(greeting(12, rail)).toContain('Every garment here');
    expect(greeting(16, rail)).toContain('4 of the 5');
    expect(greeting(22, rail)).toContain('Nothing on this rail');
  });

  it('answers in Dutch on the Dutch pages', () => {
    expect(sizeLine(12, rail[0]!, 'nl')).toBe('Je zit het dichtst bij AU 12. Deze jurk is er in AU 8 tot 16: neem 12.');
    expect(sizeLine(16, rail[1]!, 'nl')).toContain('gaat tot AU 14');
    expect(toneLine('olive', 'nl')).toContain('olijfkleurige ondertoon');
    expect(greeting(16, rail, 'nl')).toContain('4 van de 5');
  });
});
