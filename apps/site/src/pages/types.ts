import { type SafeHtml } from '../lib/html.ts';
import { type PageMeta } from '../lib/layout.ts';

/**
 * A page of the public site. `meta` and `body` are drawn once per language: the builder sets the language first
 * (`lib/i18n.ts`), and the texts pick theirs with `L(en, nl)`. `meta.path` is always the English address.
 */
export interface Page {
  meta: () => PageMeta;
  body: () => SafeHtml;
  /** Excluded from sitemap.xml (404, OG card). */
  hidden?: boolean;
  /** Built once, in English only, at `file` (the 404, which carries both languages, and the OG card). */
  single?: boolean;
  /** Output file relative to dist; defaults to <path>/index.html. */
  file?: string;
}
