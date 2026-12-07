import { describe, expect, it } from 'vitest';
import { auOf, sizeLine, toneLine } from '../client/assistant.ts';
import { escapeHtml } from './html.ts';
import { EXAMPLE_BODY, EXAMPLE_DRESS, EXAMPLE_TONE, exampleConversation, fittingRoom } from './fitting-room.ts';

describe('the fitting room on the home page', () => {
  it('lets the assistant say only what the assistant code says', () => {
    const answers = exampleConversation().filter((m) => m.who === 'assistant').map((m) => m.text);
    expect(answers).toEqual([sizeLine(auOf(EXAMPLE_BODY), EXAMPLE_DRESS), toneLine(EXAMPLE_TONE)]);
  });

  it('puts those answers on the page, with every picture labelled an estimate', () => {
    const page = fittingRoom().value;
    for (const m of exampleConversation()) expect(page).toContain(escapeHtml(m.text));
    expect(page).toContain('AI-enhanced estimate');
    expect(page).toContain('not a real person');
    expect(page).toContain('Not a photo, not a guarantee of fit.');
  });
});
