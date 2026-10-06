/**
 * The design system's stylesheet rules: every radius, size, face and weight
 * from a token, every layout length on the scale's unit, no hex or rgb()
 * colour with a hue outside the token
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

/** The properties that hold a layout length or a part size, and a pixel
 *  literal above one device pixel: such a length is a count of the scale's
 *  unit, `calc(var(--space) * n)`. */
const LAYOUT = [
  'padding(-(top|right|bottom|left|inline|block)(-(start|end))?)?',
  'margin(-(top|right|bottom|left|inline|block)(-(start|end))?)?',
  '(row-|column-)?gap',
  'inset(-(inline|block)(-(start|end))?)?',
  'top|right|bottom|left',
  '(min-|max-)?(width|height|inline-size|block-size)',
  'flex(-basis)?',
  'line-height',
  'grid-(template|auto)-(columns|rows)',
].join('|');
const LENGTH = '/(?<![\\w.#-])-?(?:[2-9]|\\d{2,}|1\\.\\d*[1-9])(?:\\.\\d+)?px(?![\\w-])/';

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
      [`/^(${LAYOUT})$/`]: [LENGTH],
    },
    'property-disallowed-list': ['scrollbar-width', 'scrollbar-color'],
    'no-duplicate-selectors': true,
    'csstools/value-no-unknown-custom-properties': [true, { importFrom: TOKENS }],
  },
};
