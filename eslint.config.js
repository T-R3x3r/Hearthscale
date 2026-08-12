import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

export default tseslint.config(
  {
    // `**/target/**` is Cargo build output — Tauri generates JavaScript in
    // there, and linting a build directory is never right. `.ds-sync/` is the
    // design-sync converter staged verbatim from the skill bundle, and
    // `.design-sync/` holds its inputs (preview snippets compiled by that
    // converter, not by our build) — neither is ours to lint.
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/target/**',
      '**/*.timestamp-*.mjs',
      '.ds-sync/**',
      '.design-sync/**',
      'ds-bundle/**',
      // Design handoffs: prototypes authored in HTML, kept as the reference the
      // implementation was read from. Not source, and not ours to lint.
      '**/design_handoff_*/**',
      // The avatar rig, vendored byte-for-byte from its design tool (see
      // `.design-sync/NOTES.md`). A lint fix here would fork the file.
      'packages/ui/src/hearth-face.js',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // The desktop shell's onboarding UI. Plain browser script — no bundler, no
    // modules — so it needs its own globals; the block below only covers
    // TypeScript. `client/` is not a pnpm workspace member, but eslint and
    // prettier are repo-wide tools and do cover it.
    files: ['client/app/ui/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'script',
      globals: { ...globals.browser },
    },
  },
  {
    // Node developer scripts in the pnpm workspace (e.g. `pnpm dev:session`).
    files: ['apps/*/scripts/**/*.mjs', 'packages/*/scripts/**/*.mjs'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: { ...globals.node },
    },
  },
  {
    // Node build scripts inside the Cargo workspace (icon generation).
    files: ['client/app/scripts/**/*.mjs'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: { ...globals.node },
    },
  },
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: { ...globals.node, ...globals.browser },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  prettier,
);
