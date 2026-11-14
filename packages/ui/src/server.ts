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
export { SignInEmail, type SignInEmailProps } from './SignInEmail.js';
export { Figures, type Figure } from './Figures.js';
export { BarSeries, type BarSeriesProps } from './BarSeries.js';
export { DataTable, type DataTableProps } from './DataTable.js';
export { Bento, BentoTile, type BentoTileProps } from './Bento.js';
export {
  DashboardFrame,
  DashboardNote,
  type DashboardFrameProps,
  type DashboardPage,
  DashboardActions,
  DashboardSaid,
  type DashboardAction,
} from './Dashboard.js';
export { WorldMap } from './WorldMap.js';
export { Button } from './Button.js';
export {
  BrainGlyph,
  ChartGlyph,
  ClockGlyph,
  GlobeGlyph,
  GraphicsGlyph,
  LaptopGlyph,
  MarketGlyph,
  NetworkGlyph,
  PersonGlyph,
  ReportGlyph,
  StarGlyph,
  TrashGlyph,
} from './shell-icons.js';
export { MarketMark } from './market/MarketMark.js';

export { MARKET_KINDS, MarketBrowse } from './market/MarketBrowse.js';
export { MarketDetail, information as entryInformation } from './market/MarketDetail.js';
export { factLines, hotkeyWords } from './market/facts.js';
export { kindLabel, listingKind } from './market/MarketBrowse.js';
export { MarketOpenInClient } from './market/MarketOpenInClient.js';
export { MarketRate } from './market/MarketRate.js';
export { KIND_SEGMENTS, entryAt, entryHref, filtersAt } from './market/address.js';
