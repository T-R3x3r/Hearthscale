import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

export default tseslint.config(
  {
    // `.ds-sync/` is the design-sync converter staged from the skill bundle,
    // and `.design-sync/` holds its inputs; neither is ours to lint.
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/target/**',
      // electron-vite's build output and the client's staged resources tree
      // (links to built output and copied programs, filled by
      // tools/release/stage-resources.mjs).
      'apps/desktop/out/**',
      'apps/desktop/resources/**',
      '**/*.timestamp-*.mjs',
      'apps/desktop/electron.vite.config.*.mjs',
      '.ds-sync/**',
      '.design-sync/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // Node developer scripts in the pnpm workspace (e.g. `pnpm dev:session`).
    files: ['scripts/**/*.mjs', 'apps/*/scripts/**/*.mjs', 'packages/*/scripts/**/*.mjs'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: { ...globals.node },
    },
  },
  {
    // The forked app host and the iroh worker: plain CommonJS entries that
    // Node loads directly, outside the daemon's bundle.
    files: ['apps/hearthp/host/*.cjs'],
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
    // The CLI's bin wrapper and its bundle step, and the tools folder's
    // scripts: plain Node ES modules.
    files: ['apps/*/bin/*.mjs', 'apps/*/build.mjs', 'tools/*.mjs', 'tools/*/*.mjs'],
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
