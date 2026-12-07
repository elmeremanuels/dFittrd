import { afterEach, describe, expect, it } from 'vitest';
import { auOf, sizeLine, toneLine } from '../client/assistant.ts';
import { escapeHtml } from './html.ts';
import { setLang } from './i18n.ts';
import { EXAMPLE_BODY, EXAMPLE_DRESS, EXAMPLE_TONE, exampleConversation, fittingRoom } from './fitting-room.ts';

describe('the fitting room on the home page', () => {
  afterEach(() => setLang('en'));

  it('lets the assistant say only what the assistant code says, in both languages', () => {
    for (const l of ['en', 'nl'] as const) {
      setLang(l);
      const answers = exampleConversation().filter((m) => m.who === 'assistant').map((m) => m.text);
      expect(answers).toEqual([sizeLine(auOf(EXAMPLE_BODY), EXAMPLE_DRESS, l), toneLine(EXAMPLE_TONE, l)]);
    }
  });

  it('puts those answers on the page, with every picture labelled an estimate', () => {
    const page = fittingRoom().value;
    for (const m of exampleConversation()) expect(page).toContain(escapeHtml(m.text));
    expect(page).toContain('AI-enhanced estimate');
    expect(page).toContain('not a real person');
    expect(page).toContain('Not a photo, not a guarantee of fit.');
  });

  it('says the same in Dutch', () => {
    setLang('nl');
    const page = fittingRoom().value;
    for (const m of exampleConversation()) expect(page).toContain(escapeHtml(m.text));
    expect(page).toContain('met AI verfijnde inschatting');
    expect(page).toContain('geen echt persoon');
    expect(page).toContain('Geen foto, geen garantie op pasvorm.');
  });
});
