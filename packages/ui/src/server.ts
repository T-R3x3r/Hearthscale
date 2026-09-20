/**
 * The entry point a server render imports: the components that are pure
 * markup, and the renderer that draws them.
 *
 * Two constraints make this a separate entry rather than the package barrel.
 * The barrel reaches `Terminal`, whose `@xterm/*` dependencies are CommonJS
 * bundles that only a bundler resolves, so a plain Node process cannot load
 * it. And a component's hooks only work in the React copy its own renderer
 * was resolved against, so the renderer ships from here — a caller that
 * brought its own would hold a second copy and every hook would fail.
 */

export { renderToStaticMarkup, renderToString } from 'react-dom/server';

export { ThemeRoot, type ThemePreference, type ThemeRootProps } from './ThemeRoot.js';
export { Mark, type MarkProps } from './Logo.js';
export { Button, type ButtonProps } from './Button.js';
export { Card, type CardProps } from './Card.js';
export { PageTitle, type PageTitleProps } from './Typography.js';
export { SignInEmail, type SignInEmailProps } from './SignInEmail.js';

export { MARKET_KINDS, MarketBrowse } from './market/MarketBrowse.js';
export { MarketDetail, information as entryInformation } from './market/MarketDetail.js';
export { factLabel, factValue, recommendsOf } from './market/facts.js';
export { kindLabel } from './market/MarketBrowse.js';
export { MarketOpenInClient } from './market/MarketOpenInClient.js';
export { KIND_SEGMENTS, entryAt, entryHref, filtersAt } from './market/address.js';
