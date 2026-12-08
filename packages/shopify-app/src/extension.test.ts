/**
 * Static checks on the theme app extension: the Liquid block, snippet, locales and the schema
 * contract with the SDK (data attributes, no secrets, disclaimer wording).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { parse } from 'smol-toml';
import { describe, expect, it } from 'vitest';
import { BLOCK_HANDLE, EXTENSION_HANDLE } from './deepLinks';

const root = new URL('../extensions/try-button/', import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), 'utf8');
const block = read(`blocks/${BLOCK_HANDLE}.liquid`);
const snippet = read('snippets/curtain-try-button.liquid');

function flattenKeys(o: unknown, prefix = ''): string[] {
  if (typeof o !== 'object' || o === null) return [prefix];
  return Object.entries(o).flatMap(([k, v]) => flattenKeys(v, prefix ? `${prefix}.${k}` : k));
}

describe('theme app extension', () => {
  it('shopify.extension.toml is a theme extension with the documented handle', () => {
    const toml = parse(read('shopify.extension.toml')) as Record<string, unknown>;
    expect(toml.type).toBe('theme');
    expect(toml.handle).toBe(EXTENSION_HANDLE);
    expect(typeof toml.name).toBe('string');
  });

  it('block schema: app block (target content), product template only, documented settings', () => {
    const schema = JSON.parse(/{% schema %}([\s\S]*?){% endschema %}/.exec(block)![1]!) as { target: string; enabled_on: { templates: string[] }; settings: Array<{ id?: string; type: string; default?: unknown }>; stylesheet: string; javascript?: string };
    expect(schema.target).toBe('content');
    expect(schema.enabled_on).toEqual({ templates: ['product'] });
    expect(schema.stylesheet).toBe('curtain-try.css');
    expect(schema.javascript).toBeUndefined(); // we load the SDK ourselves so data-shop/data-api are set
    const ids = schema.settings.map((s) => s.id).filter(Boolean);
    expect(ids).toEqual(['label', 'alignment', 'mode', 'size_option', 'show_hint', 'show_size', 'unstyled', 'shop_key', 'api_url']);
    const mode = schema.settings.find((s) => s.id === 'mode') as unknown as { options: Array<{ value: string; label: string }>; default: string };
    // STANDALONE.md §3: standalone (embed) is the default, the Curtain app is opt-in.
    expect(mode.options.map((o) => o.value)).toEqual(['embed', 'app']);
    expect(mode.default).toBe('embed');
    const sizeOption = schema.settings.find((s) => s.id === 'size_option') as unknown as { type: string; default: string };
    expect(sizeOption.type).toBe('text');
    expect(sizeOption.default).toBe('Size');
  });

  it('renders data-mode (embed unless the merchant chose app) and data-size-option (default Size)', () => {
    expect(block).toContain("setAttribute('data-mode', {{ pk_mode | json }})");
    expect(block).toContain("setAttribute('data-size-option', {{ pk_size_option | json }})");
    expect(block).toMatch(/if pk_mode != 'app'\s+assign pk_mode = 'embed'/);
    expect(block).toMatch(/if pk_size_option == blank\s+assign pk_size_option = 'Size'/);
    // the old app-only values are gone from the block
    expect(block).not.toMatch(/"value": "(auto|redirect|modal)"/);
  });

  it('size peek: "Show the shopper\'s size" setting (default on) renders data-peek, data-app and the per-button opt-out', () => {
    const schema = JSON.parse(/{% schema %}([\s\S]*?){% endschema %}/.exec(block)![1]!) as { settings: Array<{ id?: string; type: string; default?: unknown }> };
    const showSize = schema.settings.find((s) => s.id === 'show_size')!;
    expect(showSize.type).toBe('checkbox');
    expect(showSize.default).toBe(true);
    expect(block).toMatch(/assign pk_peek = 'on'\s+if block\.settings\.show_size == false or pk_mode == 'app'\s+assign pk_peek = 'off'/);
    expect(block).toContain("setAttribute('data-peek', {{ pk_peek | json }})");
    expect(block).toContain("setAttribute('data-app', {{ pk_app_url | json }})");
    expect(block).toContain('app.metafields.curtain.app_url');
    expect(block).toContain("replace_first: '//api.', '//app.'");
    expect(block).toContain('peek: pk_peek');
    expect(snippet).toContain(`{%- if peek == 'off' %} data-curtain-peek="off"{% endif %}`);
    type S = { curtain: { settings: { show_size: Record<string, string> } } };
    const enS = JSON.parse(read('locales/en.default.schema.json')) as S;
    expect(enS.curtain.settings.show_size.label).toBe("Show the shopper's size on product pages");
    expect(enS.curtain.settings.show_size.info).toMatch(/cannot read/);
  });

  it('locales: Experience + Size option name settings', () => {
    type S = { curtain: { settings: { mode: Record<string, string>; size_option: Record<string, string> } } };
    const enS = JSON.parse(read('locales/en.default.schema.json')) as S;
    expect(enS.curtain.settings.mode.label).toBe('Experience');
    expect(enS.curtain.settings.mode.embed).toBe('On the product page (no app needed)');
    expect(enS.curtain.settings.mode.app).toBe('Curtain app');
    expect(enS.curtain.settings.size_option.label).toBe('Size option name');
  });

  it('hint: standalone wording by default, app wording only in app mode', () => {
    const en = JSON.parse(read('locales/en.default.json')) as { curtain: { try_button: Record<string, string> } };
    expect(en.curtain.try_button.hint).toMatch(/this device/i);
    expect(en.curtain.try_button.hint).not.toMatch(/app/i);
    expect(en.curtain.try_button.hint_app).toMatch(/Curtain app/);
    expect(snippet).toContain("assign pk_hint_key = 'curtain.try_button.hint'");
    expect(snippet).toContain("assign pk_hint_key = 'curtain.try_button.hint_app'");
    expect(snippet).toContain('{{ pk_hint_key | t }}');
  });

  it('renders the SDK contract: data-curtain-product={{ product.id }}, asset_url sdk.v1.js, data-shop + data-api, single load guard', () => {
    expect(snippet).toContain('data-curtain-product="{{ product.id }}"');
    expect(snippet).toContain('type="button"');
    expect(block).toMatch(/\{%-? render 'curtain-try-button'/);
    expect(block).toContain("{{ 'sdk.v1.js' | asset_url | json }}");
    expect(block).toContain("setAttribute('data-shop'");
    expect(block).toContain("setAttribute('data-api'");
    // D21: the SDK and the embed are told the locale of the storefront locale file Shopify
    // picked (its own `curtain.interface_locale`), so the hint, the modal and the overlay are
    // always in one language. Only English is shipped, so that is "en" on every shop; the shop's
    // language is never passed on as such.
    expect(block).toContain("setAttribute('data-locale', {{ 'curtain.interface_locale' | t | json }})");
    expect(block).not.toContain('request.locale');
    expect(block).not.toContain('localization.');
    expect(block).toContain("document.querySelector('script[data-shop][data-curtain-sdk]')");
    // Through `.value`: api_url / app_url are `url` metafields, and the metafield object itself
    // reached the SDK as data-api="[object Object]" on the first real store (aalter-studio, 8 Dec).
    expect(block).toContain('assign pk_shop_key = app.metafields.curtain.public_key.value');
    expect(block).toContain('assign pk_api_url = app.metafields.curtain.api_url.value');
    expect(block).toContain('assign pk_app_url = app.metafields.curtain.app_url.value');
    expect(block).not.toMatch(/app\.metafields\.curtain\.(public_key|api_url|app_url)\s*$/m);
    expect(block).toContain('{{ block.shopify_attributes }}');
    expect(block).toContain('request.design_mode');
  });

  it('prints the button wrapper hidden when the SDK will load, so a paused shop shows no button at first paint (D25 point 5)', () => {
    // With a key and an api: hidden until the SDK shows it. Without them there is no script, so it is not hidden.
    expect(block).toContain(`<div class="curtain-try curtain-try--{{ block.settings.alignment }}"{% if pk_shop_key != blank and pk_api_url != blank %} hidden{% endif %} {{ block.shopify_attributes }}>`);
    // The block's own stylesheet sets display on the wrapper; this rule keeps `hidden` in charge.
    expect(read('assets/curtain-try.css')).toContain('.curtain-try[hidden] { display: none !important; }');
  });

  it('never references a secret key, an external origin or storage', () => {
    for (const f of [block, snippet, read('assets/curtain-try.css')]) {
      expect(f).not.toMatch(/sk_(live|test)_/);
      expect(f).not.toMatch(/https?:\/\//);
      expect(f).not.toMatch(/localStorage|sessionStorage|document\.cookie/);
    }
  });

  it('locales: English only is shipped (D21), estimate wording, D1 button copy', () => {
    // Shopify deploys every file in locales/: a pack is added by putting its file here and in
    // this list. The Dutch drafts wait in translation-packs/ (not shipped, not reviewed).
    const files = readdirSync(new URL('locales/', root)).sort();
    expect(files).toEqual(['en.default.json', 'en.default.schema.json']);
    const en = JSON.parse(read('locales/en.default.json')) as { curtain: { interface_locale: string; try_button: Record<string, string> } };
    expect(en.curtain.try_button.label).toBe('Try it on');
    expect(en.curtain.try_button.hint).toMatch(/estimate/i);
    // Every storefront locale file names its own locale, and that is the locale of its file name.
    for (const f of files.filter((n) => !n.endsWith('.schema.json'))) {
      const pack = JSON.parse(read(`locales/${f}`)) as { curtain: { interface_locale?: string } };
      expect(pack.curtain.interface_locale, f).toBe(f.replace(/(\.default)?\.json$/, ''));
    }

    const enS = JSON.parse(read('locales/en.default.schema.json'));
    // every t: key used by the schema exists in the schema locale
    const keys = flattenKeys(enS);
    for (const m of block.matchAll(/"t:([a-z0-9_.]+)"/g)) expect(keys).toContain(m[1]!);
    // every | t key used by Liquid exists in the storefront locale
    const sf = flattenKeys(en);
    for (const m of [...block.matchAll(/'([a-z0-9_.]+)' \| t/g), ...snippet.matchAll(/'([a-z0-9_.]+)' \| t/g)]) expect(sf).toContain(m[1]!);
  });
});
