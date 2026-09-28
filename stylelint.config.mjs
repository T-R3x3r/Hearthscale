/**
 * The design system's stylesheet rules: every radius, size, face and weight
 * from a token, no hex or rgb() colour with a hue outside the token
 * declarations, one scrollbar look, no selector declared twice, and no
 * token read that is declared nowhere. Neutral black and white alphas carry no hue, so they
 * build gloss and shade without a token.
 */
const TOKENS = [
  'packages/ui/src/theme.css',
  'apps/desktop/resources/themes/ember/dark.css',
  'apps/desktop/resources/themes/ember/light.css',
  'apps/desktop/resources/themes/moss/dark.css',
  'apps/desktop/resources/themes/moss/light.css',
  'apps/desktop/resources/themes/ocean/dark.css',
  'apps/desktop/resources/themes/ocean/light.css',
];

/** A colour literal with a hue: any hex but black and white, and any rgb()
 *  that is not all zeros or all 255s. */
const HUE = [
  '/#(?!(000|fff|000000|ffffff)\\b)[0-9a-fA-F]{3,8}\\b/i',
  '/rgba?\\((?!\\s*0\\s*[, ]\\s*0\\s*[, ]\\s*0\\b)(?!\\s*255\\s*[, ]\\s*255\\s*[, ]\\s*255\\b)/',
];

export default {
  plugins: ['stylelint-value-no-unknown-custom-properties'],
  ignoreFiles: ['**/node_modules/**', '**/dist/**'],
  rules: {
    'declaration-property-value-allowed-list': {
      '/^border(-(top|bottom)-(left|right))?-radius$/': ['/var\\(--/', '0', 'inherit'],
      'font-size': ['/var\\(--fs-/', '/var\\(--chat-size\\)/', 'inherit', '/^[\\d.]+em$/'],
      'font-family': ['/^var\\(--font-(app|mono|brand)\\)$/', 'inherit'],
      'font-weight': ['/var\\(--fw-/', '400', 'normal', 'inherit'],
    },
    'declaration-property-value-disallowed-list': {
      '/^(?!--)/': HUE,
    },
    'property-disallowed-list': ['scrollbar-width', 'scrollbar-color'],
    'no-duplicate-selectors': true,
    'csstools/value-no-unknown-custom-properties': [true, { importFrom: TOKENS }],
  },
};
