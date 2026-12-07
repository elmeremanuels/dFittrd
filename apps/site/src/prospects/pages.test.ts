import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { strings } from '../data/strings.ts';
import { linked } from '../lib/html.ts';
import { garmentReview, milestones, returnsProjection } from '../pages/status.ts';
import { type BrandContent, type InvestorContent } from './content.ts';
import { STATUS_SOURCES, brandLanding, foundingLanding, investorLanding, when } from './pages.ts';
import { type Shared } from './shared.ts';

const here = dirname(fileURLToPath(import.meta.url));
const fixtures = join(here, '..', '..', 'fixtures');
const load = <T>(path: string): T => JSON.parse(readFileSync(join(fixtures, path), 'utf8')) as T;
const shared = (): Shared => ({ pricing: load('pricing.json'), founding: load('founding.json'), evidence: load('evidence.json'), offer: load('offer.json') });
const brand = (): BrandContent => load('prospects/fixture-brand.json');
const investor = (): InvestorContent => load('prospects/example-fund.json');
const statusPage = readFileSync(join(here, '..', 'pages', 'status.ts'), 'utf8');

describe('what the pages repeat from the status page', () => {
  it('has a Dutch name for every step of the road', () => {
    for (const m of milestones) expect(strings.nl.milestones[m.title], m.title).toBeTruthy();
  });

  it('names the sources of the returns figures as the status page does', () => {
    for (const s of Object.values(STATUS_SOURCES)) expect(statusPage, s.url).toContain(s.url);
    // The figures themselves, word for word as on that page.
    for (const figure of ['24.4 of 100 online apparel orders', 'about 19 of 100 for all online sales', 'half of all items at Europe’s largest fashion platform', '53% of apparel sellers']) expect(statusPage, figure).toContain(figure);
  });

  it('tells the 3D review as it went: five garments, two passed, two rejected, one running again', () => {
    // The sentence is fixed text (strings.threeDText). When the review moves, this fails and the sentence is rewritten.
    expect(garmentReview).toEqual({ total: 5, passed: 2, rejected: 2, rerun: 1 });
  });

  it('writes the dates of the status page in the language of the page', () => {
    expect(when('January 2027', 'nl')).toBe('januari 2027');
    expect(when('Mid-May 2027', 'nl')).toBe('medio mei 2027');
    expect(when('Mid-May 2027', 'en')).toBe('mid-May 2027');
    expect(when('Before May 2026', 'nl')).toBe('vóór mei 2026');
  });
});

describe('a brand page', () => {
  const page = (lang: 'nl' | 'en', s = shared(), c = brand()): string => brandLanding(c, lang, s).value;

  it('labels the goal, the projection and every market figure, and says who measures what', () => {
    const nl = page('nl');
    expect(nl).toContain('Curtain is in pilot. Doel voor de eerste live shop: januari 2027.');
    expect(nl).toContain('3D bij shops: maart 2027');
    const one = (n: number): string => n.toFixed(1).replace('.', ',');
    expect(nl).toContain(`Van ${one(returnsProjection.from)} naar ${one(returnsProjection.to)} retouren`);
    expect(nl).toContain('Van 24,4 naar 18,3 retouren');
    expect(nl.match(/tag--outline">Marktcijfer</g)?.length).toBe(strings.nl.problem.length + shared().evidence.market.figures.length);
    // Under each of the two blocks of market figures.
    expect(nl.match(/Curtain meet eigen resultaten vanaf de eerste live shop\./g)?.length).toBe(2);
    expect(page('en').match(/Curtain measures its own results from the first live shop\./g)?.length).toBe(2);
  });

  it('gives every market figure its source', () => {
    const tiles = page('nl').match(/<li class="pp-tile">.*?<\/li>/gs) ?? [];
    expect(tiles.length).toBeGreaterThan(4);
    for (const tile of tiles) expect(tile).toMatch(/Bron: <a href="https:\/\//);
  });

  it('does not name the other provider or compare with it', () => {
    const nl = page('nl');
    expect(nl).not.toContain('pp-table--compare');
    expect(nl.replace(/<a [^>]*>.*?<\/a>/g, '')).not.toContain('Example Sizing Co');
  });

  it('links the demo button to the status page, and no longer to the founding page (D39)', () => {
    expect(page('nl')).toContain('<a class="btn btn--primary" href="/status/"><span>Probeer de demo</span></a>');
    expect(page('nl')).not.toContain('/founding');
    expect(page('en')).not.toContain('/founding');
  });

  it('is written to the founder by name, with their logo behind the password', () => {
    expect(page('nl')).toContain('<p class="kicker">Voor Fixture Founder, Fixture Brand</p>');
    expect(page('en')).toContain('<p class="kicker">For Fixture Founder, Fixture Brand</p>');
    expect(page('nl')).toContain('<img src="/p/fixture-brand/logo.png" alt="Fixture Brand logo"');
    const plain = page('nl', shared(), { ...brand(), founder: undefined, logo: undefined });
    expect(plain).toContain('<p class="kicker">Voor Fixture Brand</p>');
    expect(plain).not.toContain('pp-hero__logo');
  });

  it('shows their own words verbatim, with source and date, a translation in the other language, and never as an endorsement', () => {
    const nl = page('nl');
    const en = page('en');
    const [q1, q2] = brand().quotes ?? [];
    if (!q1 || !q2) throw new Error('the fixture brand needs two quotes');
    // The Dutch quote stands as said on both pages; the English page adds our translation, and the other way round.
    for (const p of [nl, en]) {
      expect(p).toContain(`<blockquote lang="nl"><p>“${q1.text}”</p></blockquote>`);
      expect(p).toContain(`<blockquote lang="en"><p>“${q2.text}”</p></blockquote>`);
      expect(p).toContain(`<a href="${q1.source.url}" rel="noopener">${q1.source.label}</a>, <time datetime="${q1.date}">`);
    }
    // The date as people write it, in the page's language.
    expect(nl).toContain(`<time datetime="2026-11">november 2026</time>`);
    expect(en).toContain(`<time datetime="2026-11">November 2026</time>`);
    expect(nl).toContain(`<time datetime="2026-10-02">2 oktober 2026</time>`);
    expect(en).toContain(`“${q1.translation}”`);
    expect(en).not.toContain(`“${q2.translation}”`);
    expect(nl).toContain(`“${q2.translation}”`);
    expect(nl).toContain('Over het probleem, niet over Curtain: jullie hebben ons niet aanbevolen.');
    expect(en).toContain('About the problem, not about Curtain: you have not recommended us.');
    // Every quote's source is in the list at the foot of the page.
    expect(nl).toMatch(new RegExp(`pp-sources.*${q2.source.url}`, 's'));
    expect(page('nl', shared(), { ...brand(), quotes: [] })).not.toContain('pp-quotes');
  });

  it('makes the offer from the shared files: the plan for the term at a discount, and the picture packs', () => {
    const nl = page('nl');
    // fixtures: Groot at USD 44, 20% off for 18 months: USD 35 a month, USD 630 in all, USD 162 saved
    expect(nl).toContain('Groot voor 18 maanden, <em>20% korting.</em>');
    expect(nl).toContain('<span class="pp-offer__amount">USD 35</span>');
    expect(nl).toContain('<s>USD 44</s>');
    expect(nl).toContain('18 maanden: USD 630 in totaal, USD 162 minder dan tegen de lijstprijs.');
    expect(nl).toContain('<th scope="row">900</th><td data-label="Prijs, eenmalig">USD 180</td><td data-label="Per beeld">USD 0,20</td>');
    expect(nl).toContain('Beeldgeneratie staat bij shops uit tot wij hem aanzetten');
    expect(page('en')).toContain('<th scope="row">400</th><td data-label="Price, once">USD 100</td><td data-label="Per picture">USD 0.25</td>');
    // Above the largest plan: the same terms on a price made to measure, and no monthly amount.
    const custom = page('nl', shared(), { ...brand(), pricing: 'custom' });
    expect(custom).toContain('Een prijs op maat, <em>20% korting.</em>');
    expect(custom).not.toContain('pp-offer__amount');
    expect(custom).toContain('Per beeld');
  });

  it('counts in the reader\'s currency and starts from the shared values', () => {
    const aud = page('en', shared(), { ...brand(), currency: 'AUD' });
    expect(aud).toContain('data-roi-currency="AUD"');
    expect(aud).toContain('Online revenue per month (AUD)');
    expect(aud).toMatch(/data-roi-out="year">AUD\s114,000</);
    expect(page('nl')).toMatch(/data-roi-out="year">€\s114\.000</);
  });

  it('shows the plans on two meters, the picture column as planned, or a price to measure', () => {
    const nl = page('nl');
    expect(nl).toContain('Maatadvies-gebruikers per maand');
    expect(nl).toContain('Beelden inbegrepen per maand <span class="tag tag--outline">Gepland</span>');
    expect(nl).toContain('<td data-label="Per maand">USD 11</td><td data-label="Maatadvies-gebruikers per maand">tot 100</td>');
    expect(nl).toContain('boven 900');
    const custom = page('nl', shared(), { ...brand(), pricing: 'custom' });
    expect(custom).toContain('Een prijs <em>op maat.</em>');
    expect(custom).not.toContain('USD 11</td>');
  });

  it('shows no response time of the dev team until one is filled in', () => {
    expect(page('nl')).toContain('<a href="https://example.com/software" rel="noopener">Example Software</a>');
    expect(page('nl')).not.toContain('Reactietijd');
    const s = shared();
    s.founding.urgentResponseTime = { nl: 'binnen een werkdag', en: 'within a working day' };
    expect(page('nl', s)).toContain('<strong>Reactietijd:</strong> binnen een werkdag');
    expect(page('en', s)).toContain('<strong>Response time:</strong> within a working day');
  });
});

describe('an investor page', () => {
  const page = (lang: 'nl' | 'en'): string => investorLanding(investor(), lang, shared()).value;

  it('names the other provider, compares honestly and takes our prices from the plans', () => {
    const en = page('en');
    expect(en).toContain('pp-table--compare');
    expect(en).toContain('Made-up figures from Example Sizing Co');
    expect(en).toContain('USD 11, 22 and 44 a month');
    expect(en).toContain('Where Example Sizing Co is stronger');
    expect(en).toContain('What our privacy choice costs');
    expect(en).toContain('The founding programme, with 8 places.');
  });

  it('carries the dev team in the team section, and no table of projections', () => {
    expect(page('nl')).toMatch(/pp-team__dev.*Example Software/s);
    expect(page('nl')).not.toMatch(/prognose|forecast/i);
  });
});

describe('the founding page', () => {
  const page = (lang: 'nl' | 'en', s = shared()): string => foundingLanding(lang, s).value;

  it('reads every amount and term from the two files', () => {
    const s = shared();
    const nl = page('nl', s);
    expect(nl).toContain('Verzonnen statusregel. Doel voor de eerste live shop is januari 2027.');
    expect(nl).toContain('Nog 6 van de 8 plekken');
    expect(nl).toContain('Tot 400 gebruikers en 30 beelden per maand voor USD 11 per maand, in plaats van USD 22. 10 maanden vooruit betaald: USD 110. Daarna 20% korting.');
    // "What you commit to": three lines, from termMonths, exitAfterMonths, priceLockMonths and discountAfterLock.
    expect(nl).toContain('<li>Je doet 10 maanden mee.</li><li>Na 2 maanden mag je stoppen. Je krijgt de resterende maanden dan terug.</li><li>De prijs staat die 10 maanden vast. Daarna krijg je 20% korting op de lijstprijs zolang je klant blijft.</li>');
    Object.assign(s.founding, { termMonths: 12, exitAfterMonths: 3, priceLockMonths: 12, discountAfterLock: 0.25, placesLeft: 4 });
    const changed = page('nl', s);
    expect(changed).toContain('<li>Je doet 12 maanden mee.</li><li>Na 3 maanden mag je stoppen.');
    expect(changed).toContain('Daarna krijg je 25% korting');
    expect(changed).toContain('Nog 4 van de 8 plekken');
    expect(changed).toContain('12 maanden vooruit betaald: USD 132.');
  });

  it('has the plans with both meters, the dev team and no response time while that is empty', () => {
    const en = page('en');
    expect(en).toContain('Size-advice users per month');
    expect(en).toContain('Pictures included per month');
    expect(en).toContain('Example Software');
    expect(en).not.toContain('Response time');
  });
});

describe('linked', () => {
  it('links an https address and escapes everything else', () => {
    expect(linked('Met [Een <b>naam</b>](https://example.com/a?b=1&c=2), *echt*.').value).toBe('Met <a href="https://example.com/a?b=1&amp;c=2" rel="noopener">Een &lt;b&gt;naam&lt;/b&gt;</a>, <em>echt</em>.');
    expect(linked('[x](javascript:alert(1)) [y](http://example.com/)').value).not.toContain('<a');
  });
});
