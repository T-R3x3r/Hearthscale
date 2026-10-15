/**
 * @hearthscale/app-ui — the UI kit of an app's view: the parts of the
 * Hearthscale design system a view draws, and the whole Remix Icon set
 * with Hearthscale's own marks.
 * The stylesheets they draw with are the ones the host loads into every
 * view; `ui.css` and `remixicon.css` of this package are the same files,
 * for previews and docs.
 */
export * from '@hearthscale/ui/kit';
export { Icon, type IconProps, type OwnIconName } from './Icon.js';
export type { IconName } from './icon-names.js';
