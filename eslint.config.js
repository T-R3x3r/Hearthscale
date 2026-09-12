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
      // A bundled app's page, built by Vite beside its manifest.
      'bundled/*/ui.js',
      // electron-vite's build output, the landing's prerender output, and the
      // client's staged resources tree (links to built output and copied
      // programs, filled by tools/release/stage-resources.mjs).
      'apps/desktop/out/**',
      '**/dist-ssr/**',
      'apps/desktop/resources/**',
      '**/*.timestamp-*.mjs',
      'apps/desktop/electron.vite.config.*.mjs',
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
    // App backend halves and the forked app host: plain CommonJS that Node
    // loads directly — no bundler, no TypeScript.
    files: ['bundled/*/backend.js', 'examples/*/backend.js', 'packages/platform/host/*.cjs'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'commonjs',
      globals: { ...globals.node },
    },
    rules: {
      '@typescript-eslint/no-require-imports': 'off',
    },
  },
  {
    // App client halves: ES modules a realm document imports.
    files: ['bundled/*/ui.js', 'examples/*/ui.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: { ...globals.browser },
    },
  },
  {
    // The CLI's bin wrapper and its bundle step, the scaffolder and the
    // release tools: plain Node ES modules.
    files: ['apps/*/bin/*.mjs', 'apps/*/build.mjs', 'tools/*/*.mjs'],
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
