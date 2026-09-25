import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

/** A middle dot as a separator between values. */
const NO_MIDDLE_DOT = [
  {
    selector: 'Literal[value=/ · /]',
    message: 'Separate values with a word, a comma or their own spans, never " · ".',
  },
  {
    selector: 'TemplateElement[value.raw=/ · /]',
    message: 'Separate values with a word, a comma or their own spans, never " · ".',
  },
  {
    selector: 'JSXText[value=/ · /]',
    message: 'Separate values with a word, a comma or their own spans, never " · ".',
  },
];

/** A look set in a `style` prop, where no theme can reach it. Measured
 *  layout (position, size, transform) stays legal. */
const NO_LOOK_IN_STYLE = [
  {
    selector:
      'JSXAttribute[name.name="style"] > JSXExpressionContainer > ObjectExpression > Property[key.name=/^(color|background.*|border.*|boxShadow|padding.*|margin.*|gap|rowGap|columnGap|font.*|letterSpacing|lineHeight|textTransform|opacity|outline.*)$/]',
    message: 'A look belongs in the stylesheet on a class, where a theme can reach it.',
  },
];

/** A native tooltip on an element; the design system has `Tip`. */
const NO_TITLE_ATTRIBUTE = [
  {
    selector:
      'JSXOpeningElement[name.name=/^[a-z]/][name.name!="iframe"] > JSXAttribute[name.name="title"]',
    message: "Use the design system's Tip, not a native title tooltip.",
  },
];

/** A mark drawn by hand; marks come from the icon role tables. */
const NO_RAW_SVG = [
  {
    selector: 'JSXOpeningElement[name.name="svg"]',
    message: 'Draw a mark with a glyph from shell-icons.tsx or chat-icons.tsx.',
  },
];

/** Literal geometry in a Tailwind class string. */
const NO_TAILWIND_GEOMETRY = [
  {
    selector:
      'JSXAttribute[name.name="className"] Literal[value=/(^|\\s)(rounded(\\s|$)|rounded-(?!\\()|text-\\[\\d|p[xytblr]?-\\[|m[xytblr]?-\\[|gap-\\[|tracking-\\[|leading-\\[)/]',
    message: "Geometry comes from the design system's tokens, not literal Tailwind values.",
  },
];

/** Capitals made in code for text a person reads. */
const NO_UPPERCASE_IN_JSX = [
  {
    selector: 'JSXExpressionContainer CallExpression[callee.property.name="toUpperCase"]',
    message: 'Text is set in sentence case; no capitals are made in code.',
  },
];

/** The files converted to the design system's primitives. The list grows
 *  with every surface converted, until it is the whole tree. */
const DESIGN_SYSTEM_FILES = [
  'packages/ui/src/Button.tsx',
  'packages/ui/src/Card.tsx',
  'packages/ui/src/CodeBlock.tsx',
  'packages/ui/src/Modal.tsx',
  'packages/ui/src/Notice.tsx',
  'packages/ui/src/TextField.tsx',
  'packages/ui/src/Typography.tsx',
  'packages/ui/src/settings.tsx',
  'packages/ui/src/ShellConfirm.tsx',
  'packages/ui/src/ThemeRoot.tsx',
  'apps/desktop/src/renderer/src/shell/settings/pages/General.tsx',
  'apps/desktop/src/renderer/src/shell/settings/pages/Appearance.tsx',
];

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
  {
    // No middle dot between values anywhere a person reads.
    files: ['packages/ui/src/**/*.{ts,tsx}', 'apps/desktop/src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': ['error', ...NO_MIDDLE_DOT],
    },
  },
  {
    // The files built from the design system's primitives: no look in a
    // `style` prop, no `title` tooltip, no hand-drawn mark, no literal
    // Tailwind geometry, no capitals made in code.
    files: DESIGN_SYSTEM_FILES,
    rules: {
      'no-restricted-syntax': [
        'error',
        ...NO_MIDDLE_DOT,
        ...NO_LOOK_IN_STYLE,
        ...NO_TITLE_ATTRIBUTE,
        ...NO_RAW_SVG,
        ...NO_TAILWIND_GEOMETRY,
        ...NO_UPPERCASE_IN_JSX,
      ],
    },
  },
  {
    // The pictures a page draws in the palettes it chooses between set
    // their colours on the element; every other rule still holds.
    files: ['apps/desktop/src/renderer/src/shell/settings/pages/AppearancePreviews.tsx'],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...NO_MIDDLE_DOT,
        ...NO_TITLE_ATTRIBUTE,
        ...NO_RAW_SVG,
        ...NO_TAILWIND_GEOMETRY,
        ...NO_UPPERCASE_IN_JSX,
      ],
    },
  },
  prettier,
);
