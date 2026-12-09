import { defineConfig } from 'tsup';

// One entry, two formats:
//   dist/sdk.v1.js      IIFE  — the merchant <script> tag; auto-inits from data-* attributes.
//   dist/sdk.v1.esm.js  ESM   — for bundlers (Shopify theme app extension, Woo plugin build).
// Both are minified, target es2019, no runtime dependencies. Budget: < 10 KB gzipped (scripts/check-size.mjs; Shopify
// suggests at most 10 KB compressed JS for a theme app extension, D48).
export default defineConfig({
  entry: { 'sdk.v1': 'src/index.ts' },
  format: ['iife', 'esm'],
  outExtension: ({ format }) => ({ js: format === 'iife' ? '.js' : '.esm.js' }),
  target: 'es2019',
  platform: 'browser',
  minify: true,
  sourcemap: true,
  dts: true,
  clean: true,
  // esbuild already tree-shakes a bundle; tsup's extra rollup pass (`treeshake: true`) re-emits the minified code and
  // cost ~350 B gzipped on the IIFE (D48).
  treeshake: false,
  legalComments: 'none',
});
