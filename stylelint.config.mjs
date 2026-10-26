/**
 * The design system's stylesheet rules: every radius, size, face and weight
 * from a token, every layout length on the scale's unit, every colour, blur
 * and duration from a token declaration, one scrollbar look, no selector
 * declared twice, and no token read that is declared nowhere. A mask's
 * black and its fades are coverage, not colour.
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

/** A colour, blur or duration literal: any hex, any rgb(), a blur of a
 *  length, and a time other than none. */
const COLOUR = ['/#[0-9a-fA-F]{3,8}\\b/', '/rgba?\\(/'];
const BLUR = ['/blur\\(\\s*[\\d.]/'];
const DURATION = ['/(?<![\\w.-])(?!0m?s\\b)\\d*\\.?\\d+m?s(?![\\w-])/'];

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
      '/^(?!--|(-webkit-)?mask)/': [...COLOUR, ...BLUR],
      '/^(transition|animation)/': DURATION,
      [`/^(${LAYOUT})$/`]: [LENGTH],
    },
    'property-disallowed-list': ['scrollbar-width', 'scrollbar-color'],
    'no-duplicate-selectors': true,
    'csstools/value-no-unknown-custom-properties': [true, { importFrom: TOKENS }],
  },
};
