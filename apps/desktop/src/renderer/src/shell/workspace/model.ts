/**
 * The window's workspace as plain data: the split tree of one to four
 * tiles, the tabs they hold, the tile with focus and the maximized state,
 * and the rules of the frame as functions from one state to the next.
 * Every rule that reads where tiles lie takes the layout the workspace
 * reported last (`Rules`), so the model decides nothing about pixels.
 *
 * While a tile is maximized, `tree` is the layout Restore returns to and
 * `max` the one tile on screen with every tab in its strip. A tab closed
 * while maximized is gone from `tabs`, so Restore drops it from its home
 * tile; a tab opened while maximized has no home and stays in the
 * maximized tile.
 */
import type { OpenedFile, WorkspaceReport, WorkspaceTab } from '@hearthscale/contract';
import type {
  Direction,
  LayoutNode,
  SplitNode,
  TabDrop,
  TabViewTarget,
  TileNode,
  ViewTarget,
  WorkspaceLayout,
} from '@hearthscale/ui';

/** A fresh id for a tab, which also names its web page. */
export const newTabId = () => crypto.randomUUID().slice(0, 8);

/** What a tab shows: the launcher; an app's own surface (its chat, its
 *  page or its enable card) on one of its conversations or a new one; a
 *  page of the shell's own; a surface an app places in a tab; a result's
 *  view that moved out of its transcript; the view of a result the
 *  window got outside any conversation; or the person's own shell. */
export type TabContent =
  | { kind: 'launcher' }
  | AppContent
  | PageContent
  | SurfaceContent
  | ViewContent
  | ResultContent
  | TerminalContent;

/** The person's own shell, started in a folder. The tab's id names the
 *  shell, which ends with the tab. */
interface TerminalContent {
  kind: 'terminal';
  cwd: string;
}

/** A surface an app places in a tab, a view or a web page, by its id: the
 *  title and the mark the tab shows, the file a view opened in it, and the
 *  app-relative address a link opened it on. `driven` marks a tab an
 *  agent's command drives, so a navigation the person did not make is
 *  never anonymous. */
export interface SurfaceContent {
  kind: 'surface';
  app: string;
  surface: string;
  title: string;
  icon?: string;
  driven?: boolean;
  file?: OpenedFile;
  path?: string;
}

/** Where a page of the shell's own stands: Settings on one of its pages,
 *  the documentation on a page and a heading of it, the Marketplace on
 *  its browse screen or one entry, the account. */
export type ShellPage =
  | { kind: 'settings'; page: string }
  | { kind: 'docs'; slug: string; hash: string | null }
  | { kind: 'market'; id: string | null }
  | { kind: 'account' };

/** A page of the shell's own, and the name of the place it shows, which
 *  the page gives its tab once it knows it. */
interface PageContent {
  kind: 'page';
  page: ShellPage;
  title: string | null;
}

/** A view that renders a tool result, in a tab of its own: the same view
 *  its transcript shows under the result, which its tab keeps whole, and
 *  the title and the mark, a picture address, the view gave its tab. */
interface ViewContent {
  kind: 'view';
  app: string;
  target: ViewTarget;
  title?: string;
  icon?: string;
}

/** The view of a result a quick action of an app's rail button answered,
 *  in a tab of its own: the view, the tool input and the result, which
 *  the tab keeps whole, and the title and the mark, a picture address,
 *  the view gave its tab. */
interface ResultContent {
  kind: 'result';
  app: string;
  target: TabViewTarget;
  title?: string;
  icon?: string;
}

/** An app's own surface on one of its conversations, or on a new one. */
interface AppContent extends TabView {
  kind: 'app';
  app: string;
  session: string | null;
}

/** What the view an app's own tab shows keeps in the tab: the
 *  app-relative address a link opened it on, the title and the mark, a
 *  picture address, it gave the tab, and whether an agent's command drives
 *  it. They go with the view, not with the conversation the tab shows. */
export interface TabView {
  path?: string;
  title?: string;
  icon?: string;
  driven?: boolean;
}

/** What a tab's view keeps, to keep when the tab shows another
 *  conversation. */
export function viewOf(tab: Tab | undefined): TabView {
  return tab?.kind === 'app'
    ? {
        ...(tab.path !== undefined && { path: tab.path }),
        ...(tab.title && { title: tab.title }),
        ...(tab.icon && { icon: tab.icon }),
        ...(tab.driven && { driven: true }),
      }
    : {};
}

/** A tab that shows a view surface, on another address a link gives. */
export function withPath(tab: Tab, path: string): Tab {
  return tab.kind === 'app' || tab.kind === 'surface' ? { ...tab, path } : tab;
}

/** A tab: its content under an id, which also names its web page. */
export type Tab = { id: string } & TabContent;

/** A tab of an app's own surface. */
export type AppTab = Extract<Tab, { kind: 'app' }>;

/** A tab of a page of the shell's own. */
export type PageTab = Extract<Tab, { kind: 'page' }>;

/** A tab of a result's view. */
export type ViewTab = Extract<Tab, { kind: 'view' }>;

/** A tab of the view of a result outside any conversation. */
export type ResultTab = Extract<Tab, { kind: 'result' }>;

/** A tab of a surface an app places in a tab. */
export type SurfaceTab = Extract<Tab, { kind: 'surface' }>;

/** A tab of the person's own shell. */
export type TerminalTab = Extract<Tab, { kind: 'terminal' }>;

/** Whether the person can give a tab a title of their own: a surface's
 *  tab, or a conversation that exists. */
export function renamable(tab: Tab | undefined): boolean {
  return tab?.kind === 'surface' || (tab?.kind === 'app' && tab.session !== null);
}

/** The tab a content makes under an id. */
export function tabOf(id: string, content: TabContent): Tab {
  return { ...content, id };
}

/** The maximized tile: its strip, which holds every tab, and the tab in
 *  front. */
interface Maximized {
  tile: string;
  tabs: string[];
  active: string;
}

export interface WorkspaceState {
  tree: LayoutNode;
  tabs: Record<string, Tab>;
  /** The tile with focus. */
  focus: string;
  max: Maximized | null;
}

/** What the rules read of the last layout. */
export type Rules = Pick<WorkspaceLayout, 'hasRoom' | 'neighbour' | 'readingOrder'>;

/** A window holds at most four tiles. */
const MAX_TILES = 4;

const nodeId = () => crypto.randomUUID().slice(0, 8);

/** The tab of a page of the shell's own: each kind has at most one. */
export function pageTab(state: WorkspaceState, kind: ShellPage['kind']): PageTab | null {
  const tab = shownTiles(state)
    .flatMap((t) => t.tabs)
    .map((id) => state.tabs[id])
    .find((t) => t?.kind === 'page' && t.page.kind === kind);
  return tab?.kind === 'page' ? tab : null;
}

/** A tab with a fresh id. */
export function makeTab(content: TabContent): Tab {
  return tabOf(newTabId(), content);
}

/** A workspace of one tile that shows one tab. */
export function single(tab: Tab): WorkspaceState {
  const tile: TileNode = { kind: 'tile', id: nodeId(), tabs: [tab.id], active: tab.id };
  return { tree: tile, tabs: { [tab.id]: tab }, focus: tile.id, max: null };
}

/** The tiles of a tree, the left or upper part first. */
export function tilesOf(node: LayoutNode): TileNode[] {
  return node.kind === 'tile' ? [node] : [...tilesOf(node.a), ...tilesOf(node.b)];
}

/** The tree on screen: the maximized tile alone, or the whole tree. */
export function shownTree(state: WorkspaceState): LayoutNode {
  const { max } = state;
  return max ? { kind: 'tile', id: max.tile, tabs: max.tabs, active: max.active } : state.tree;
}

/** The tiles on screen. */
export function shownTiles(state: WorkspaceState): TileNode[] {
  return tilesOf(shownTree(state));
}

/** The tile on screen that holds a tab. */
function tileOfTab(state: WorkspaceState, tab: string): TileNode | null {
  return shownTiles(state).find((t) => t.tabs.includes(tab)) ?? null;
}

/** Each tile passed through `change`: a tile it answers null for leaves the
 *  tree, and its split gives its place to the other part. Null when no
 *  tile is left. */
function mapTiles(
  node: LayoutNode,
  change: (tile: TileNode) => LayoutNode | null,
): LayoutNode | null {
  if (node.kind === 'tile') return change(node);
  const a = mapTiles(node.a, change);
  const b = mapTiles(node.b, change);
  if (!a) return b;
  if (!b) return a;
  return a === node.a && b === node.b ? node : { ...node, a, b };
}

function withTile(node: LayoutNode, id: string, change: (tile: TileNode) => TileNode): LayoutNode {
  return mapTiles(node, (tile) => (tile.id === id ? change(tile) : tile))!;
}

/** The tab that takes the front when `gone` leaves a strip: the one after
 *  it, else the one before. */
function nextActive(tabs: string[], gone: string): string | undefined {
  const at = tabs.indexOf(gone);
  return tabs[at + 1] ?? tabs[at - 1];
}

/** A strip without one tab, its front moved on when that tab was in front. */
function stripWithout<T extends { tabs: string[]; active: string }>(strip: T, tab: string): T {
  const tabs = strip.tabs.filter((t) => t !== tab);
  const active = strip.active === tab ? (nextActive(strip.tabs, tab) ?? '') : strip.active;
  return { ...strip, tabs, active };
}

/** Puts a tab into a strip before `index` (at the end when absent), in
 *  front. */
function stripWith<T extends { tabs: string[]; active: string }>(
  strip: T,
  tab: string,
  index?: number,
): T {
  const tabs = strip.tabs.filter((t) => t !== tab);
  const at = index === undefined ? tabs.length : Math.min(Math.max(index, 0), tabs.length);
  return { ...strip, tabs: [...tabs.slice(0, at), tab, ...tabs.slice(at)], active: tab };
}

/** The node that holds `tile` and a new tile on `side` of it. */
function besideTile(tile: TileNode, side: Direction, added: TileNode): LayoutNode {
  const first = side === 'left' || side === 'up';
  return {
    kind: 'split',
    id: nodeId(),
    axis: side === 'left' || side === 'right' ? 'row' : 'column',
    ratio: 0.5,
    a: first ? added : tile,
    b: first ? tile : added,
  };
}

function newTile(tab: string): TileNode {
  return { kind: 'tile', id: nodeId(), tabs: [tab], active: tab };
}

/** Brings a tab to the front of its tile; `focus` moves the focus there. */
export function activate(state: WorkspaceState, tab: string, focus = true): WorkspaceState {
  const tile = tileOfTab(state, tab);
  if (!tile) return state;
  const next = state.max
    ? { ...state, max: { ...state.max, active: tab } }
    : { ...state, tree: withTile(state.tree, tile.id, (t) => ({ ...t, active: tab })) };
  return focus ? { ...next, focus: tile.id } : next;
}

export function focusTile(state: WorkspaceState, tile: string): WorkspaceState {
  return state.focus === tile || !shownTiles(state).some((t) => t.id === tile)
    ? state
    : { ...state, focus: tile };
}

/** Adds a tab to a tile's strip, in front. */
export function addTab(
  state: WorkspaceState,
  tile: string,
  tab: Tab,
  focus = true,
): WorkspaceState {
  const tabs = { ...state.tabs, [tab.id]: tab };
  const next = state.max
    ? { ...state, tabs, max: stripWith(state.max, tab.id) }
    : { ...state, tabs, tree: withTile(state.tree, tile, (t) => stripWith(t, tab.id)) };
  return focus ? { ...next, focus: state.max ? state.max.tile : tile } : next;
}

/** Changes what a tab shows; its id stays. */
export function setTab(state: WorkspaceState, tab: Tab): WorkspaceState {
  return state.tabs[tab.id] ? { ...state, tabs: { ...state.tabs, [tab.id]: tab } } : state;
}

/** The focus after a tile left: the first tile of what stands where it
 *  stood, else the first tile. */
function refocus(state: WorkspaceState, gone: string, before: LayoutNode): string {
  if (state.focus !== gone) return state.focus;
  const order = tilesOf(before).map((t) => t.id);
  const at = order.indexOf(gone);
  const left = tilesOf(state.tree).map((t) => t.id);
  return order.slice(at + 1).find((id) => left.includes(id)) ?? left[0]!;
}

/** Closes a tab. A tile whose last tab closes leaves the tree; the last
 *  tile of the window shows the launcher in its place. */
export function closeTab(state: WorkspaceState, tab: string): WorkspaceState {
  const tile = tileOfTab(state, tab);
  if (!tile) return state;
  const tabs = { ...state.tabs };
  delete tabs[tab];
  if (state.max) {
    const max = stripWithout(state.max, tab);
    if (max.tabs.length > 0) return { ...state, tabs, max };
    return single(makeTab({ kind: 'launcher' }));
  }
  if (tile.tabs.length > 1) {
    return { ...state, tabs, tree: withTile(state.tree, tile.id, (t) => stripWithout(t, tab)) };
  }
  const tree = mapTiles(state.tree, (t) => (t.id === tile.id ? null : t));
  if (!tree) return single(makeTab({ kind: 'launcher' }));
  const next = { ...state, tabs, tree };
  return { ...next, focus: refocus(next, tile.id, state.tree) };
}

/** Closes a tile and every tab in it. A maximized tile closes as the tile
 *  it was in the layout, after Restore. */
export function closeTile(state: WorkspaceState, tile: string): WorkspaceState {
  const shown = state.max ? restore(state) : state;
  const held = tilesOf(shown.tree).find((t) => t.id === tile);
  if (!held) return shown;
  return held.tabs.reduce(closeTab, shown);
}

/** The direction the lane's Split takes: right where the tile can be
 *  halved across, otherwise down. */
export function splitSide(rules: Rules, tile: string): Direction {
  return rules.hasRoom(tile, 'right') ? 'right' : 'down';
}

/** Opens a tab on one side of a tile by the split rules. From a maximized
 *  tile it starts a new layout: the tile with every tab it gathered, and
 *  a new tile with the tab. Below four tiles, with room to halve the tile,
 *  the tab gets a new tile; otherwise it joins the strip of the
 *  neighbouring tile on that side, or of this tile when none lies there.
 *  `focus` gives the focus to where the tab opens. */
export function openBeside(
  state: WorkspaceState,
  rules: Rules,
  tile: string,
  side: Direction,
  tab: Tab,
  focus = true,
): WorkspaceState {
  const tabs = { ...state.tabs, [tab.id]: tab };
  if (state.max) {
    const strip = stripWithout(state.max, tab.id);
    const held: TileNode = { kind: 'tile', id: strip.tile, tabs: strip.tabs, active: strip.active };
    const added = newTile(tab.id);
    return {
      tree: besideTile(held, side, added),
      tabs,
      focus: focus ? added.id : held.id,
      max: null,
    };
  }
  const here = tilesOf(state.tree).find((t) => t.id === tile);
  if (!here) return state;
  if (tilesOf(state.tree).length < MAX_TILES && rules.hasRoom(tile, side)) {
    const added = newTile(tab.id);
    const tree = mapTiles(state.tree, (t) => (t.id === tile ? besideTile(t, side, added) : t))!;
    return { ...state, tabs, tree, focus: focus ? added.id : state.focus };
  }
  const target = rules.neighbour(tile, side) ?? tile;
  return addTab({ ...state, tabs }, target, tab, focus);
}

/** A tab let go over the workspace: into a strip, or on a tile's edge,
 *  which opens a new tile there while the four-tile rule allows one and
 *  joins that tile's strip otherwise. */
export function drop(state: WorkspaceState, rules: Rules, at: TabDrop): WorkspaceState {
  const tab = state.tabs[at.tab];
  if (!tab) return state;
  if (state.max) {
    if (at.place === 'strip') return { ...state, max: stripWith(state.max, at.tab, at.index) };
    if (state.max.tabs.length === 1) return state;
    return openBeside(state, rules, state.max.tile, at.side, tab);
  }
  const from = tilesOf(state.tree).find((t) => t.id === at.from);
  const to = tilesOf(state.tree).find((t) => t.id === at.to);
  if (!from || !to || !from.tabs.includes(at.tab)) return state;
  if (at.place === 'strip') {
    const moved = from.id === to.id ? state : leave(state, from, at.tab);
    if (!tilesOf(moved.tree).some((t) => t.id === to.id)) return state;
    const tree = withTile(moved.tree, to.id, (t) => stripWith(t, at.tab, at.index));
    return { ...moved, tree, focus: to.id };
  }
  if (from.id === to.id && from.tabs.length === 1) return state;
  const left = leave(state, from, at.tab);
  if (tilesOf(left.tree).length >= MAX_TILES) {
    const tree = withTile(left.tree, to.id, (t) => stripWith(t, at.tab));
    return { ...left, tree, focus: to.id };
  }
  const added = newTile(at.tab);
  const tree = mapTiles(left.tree, (t) => (t.id === to.id ? besideTile(t, at.side, added) : t))!;
  return { ...left, tree, focus: added.id };
}

/** A tab leaves its tile, which leaves the tree when it held only that
 *  tab; the tab itself stays in `tabs`. */
function leave(state: WorkspaceState, tile: TileNode, tab: string): WorkspaceState {
  if (tile.tabs.length > 1) {
    return { ...state, tree: withTile(state.tree, tile.id, (t) => stripWithout(t, tab)) };
  }
  const tree = mapTiles(state.tree, (t) => (t.id === tile.id ? null : t));
  if (!tree) return state;
  const next = { ...state, tree };
  return { ...next, focus: refocus(next, tile.id, state.tree) };
}

/** Sets the share of a split's first part. */
export function resize(state: WorkspaceState, split: string, ratio: number): WorkspaceState {
  const set = (node: LayoutNode): LayoutNode =>
    node.kind === 'tile'
      ? node
      : node.id === split
        ? { ...node, ratio }
        : { ...node, a: set(node.a), b: set(node.b) };
  return { ...state, tree: set(state.tree) };
}

/** The split that holds a tile as one of its two parts. */
function splitOf(node: LayoutNode, tile: string): SplitNode | null {
  if (node.kind === 'tile') return null;
  if ([node.a, node.b].some((part) => part.kind === 'tile' && part.id === tile)) return node;
  return splitOf(node.a, tile) ?? splitOf(node.b, tile);
}

/** A tile and the tile across `side` of it, as the split rules find that
 *  one, change places with their tabs and the tab in front. The two parts
 *  of one split take each other's share of it; two tiles of different
 *  splits each take the size of the place it moves into, so no other tile
 *  changes size. Nothing changes while a tile is maximized. */
export function swap(
  state: WorkspaceState,
  rules: Rules,
  tile: string,
  side: Direction,
): WorkspaceState {
  const other = state.max ? null : rules.neighbour(tile, side);
  const tiles = tilesOf(state.tree);
  const here = tiles.find((t) => t.id === tile);
  const there = tiles.find((t) => t.id === other);
  if (!here || !there) return state;
  const placed: WorkspaceState = {
    ...state,
    tree: mapTiles(state.tree, (t) => (t === here ? there : t === there ? here : t))!,
  };
  const split = splitOf(state.tree, tile);
  return split && (split.a === there || split.b === there)
    ? resize(placed, split.id, 1 - split.ratio)
    : placed;
}

/** Fills the workspace with one tile: its own tabs, then the tabs of every
 *  other tile in reading order. The tree stays for Restore. */
export function maximize(state: WorkspaceState, rules: Rules, tile: string): WorkspaceState {
  const tiles = tilesOf(state.tree);
  const own = tiles.find((t) => t.id === tile);
  if (state.max || !own || tiles.length < 2) return state;
  const order = rules.readingOrder().filter((id) => id !== tile);
  const others = order.flatMap((id) => tiles.find((t) => t.id === id)?.tabs ?? []);
  return {
    ...state,
    focus: tile,
    max: { tile, tabs: [...own.tabs, ...others], active: own.active },
  };
}

/** Puts every tab back in the tile it came from and every divider where it
 *  was. A tab opened while maximized stays in the maximized tile; a tab
 *  closed while maximized stays closed. The tab in front of the strip
 *  comes to the front of its tile, and that tile takes the focus. */
export function restore(state: WorkspaceState): WorkspaceState {
  const { max } = state;
  if (!max) return state;
  const homed = new Set(tilesOf(state.tree).flatMap((t) => t.tabs));
  const extra = max.tabs.filter((tab) => !homed.has(tab));
  const tree = mapTiles(state.tree, (tile) => {
    const kept = tile.tabs.filter((tab) => state.tabs[tab]);
    const tabs = tile.id === max.tile ? [...kept, ...extra] : kept;
    if (tabs.length === 0) return null;
    const active = tile.tabs.includes(max.active)
      ? max.active
      : tile.id === max.tile && extra.includes(max.active)
        ? max.active
        : tabs.includes(tile.active)
          ? tile.active
          : tabs[0]!;
    return { ...tile, tabs, active };
  });
  if (!tree) return single(makeTab({ kind: 'launcher' }));
  const front = tilesOf(tree).find((t) => t.tabs.includes(max.active)) ?? tilesOf(tree)[0]!;
  return { tree, tabs: state.tabs, focus: front.id, max: null };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStrip(value: Record<string, unknown>): boolean {
  return (
    Array.isArray(value.tabs) &&
    value.tabs.length > 0 &&
    value.tabs.every((t) => typeof t === 'string') &&
    typeof value.active === 'string' &&
    value.tabs.includes(value.active)
  );
}

function isNode(value: unknown): value is LayoutNode {
  if (!isObject(value) || typeof value.id !== 'string') return false;
  if (value.kind === 'tile') return isStrip(value);
  return (
    value.kind === 'split' &&
    (value.axis === 'row' || value.axis === 'column') &&
    typeof value.ratio === 'number' &&
    value.ratio > 0 &&
    value.ratio < 1 &&
    isNode(value.a) &&
    isNode(value.b)
  );
}

function isPage(value: unknown): value is ShellPage {
  if (!isObject(value)) return false;
  switch (value.kind) {
    case 'settings':
      return typeof value.page === 'string';
    case 'docs':
      return (
        typeof value.slug === 'string' && (value.hash === null || typeof value.hash === 'string')
      );
    case 'market':
      return value.id === null || typeof value.id === 'string';
    case 'account':
      return true;
  }
  return false;
}

function isTab(value: unknown, id: string): value is Tab {
  if (!isObject(value) || value.id !== id) return false;
  if (value.kind === 'launcher') return true;
  if (value.kind === 'terminal') return typeof value.cwd === 'string';
  if (value.kind === 'page') {
    return isPage(value.page) && (value.title === null || typeof value.title === 'string');
  }
  if (value.kind === 'app') {
    return (
      typeof value.app === 'string' &&
      (value.session === null || typeof value.session === 'string') &&
      [value.path, value.title, value.icon].every(
        (field) => field === undefined || typeof field === 'string',
      ) &&
      (value.driven === undefined || typeof value.driven === 'boolean')
    );
  }
  if (value.kind === 'view' || value.kind === 'result') {
    const target = value.target;
    return (
      typeof value.app === 'string' &&
      isObject(target) &&
      target.app === value.app &&
      typeof target.view === 'string' &&
      (value.kind === 'result' ||
        (typeof target.session === 'string' && typeof target.call === 'string')) &&
      isObject(target.arguments) &&
      isObject(target.result) &&
      [value.title, value.icon].every((field) => field === undefined || typeof field === 'string')
    );
  }
  return (
    value.kind === 'surface' &&
    typeof value.app === 'string' &&
    typeof value.surface === 'string' &&
    typeof value.title === 'string' &&
    [value.icon, value.path].every((field) => field === undefined || typeof field === 'string') &&
    (value.driven === undefined || typeof value.driven === 'boolean') &&
    (value.file === undefined ||
      (isObject(value.file) &&
        typeof value.file.name === 'string' &&
        typeof value.file.resourceUri === 'string'))
  );
}

/** A kept workspace read back, or null when the text is not one: every
 *  tab listed once, every listed tab known, the focus on a tile on
 *  screen, at most four tiles. */
export function parseWorkspace(text: string): WorkspaceState | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(value) || !isNode(value.tree) || !isObject(value.tabs)) return null;
  const { tree, tabs, focus, max } = value;
  if (!Object.entries(tabs).every(([id, tab]) => isTab(tab, id))) return null;
  const tiles = tilesOf(tree);
  if (tiles.length > MAX_TILES || new Set(tiles.map((t) => t.id)).size !== tiles.length) {
    return null;
  }
  if (max !== null && (!isObject(max) || !isStrip(max) || !tiles.some((t) => t.id === max.tile))) {
    return null;
  }
  const shown = max === null ? tiles.flatMap((t) => t.tabs) : (max.tabs as string[]);
  const ids = Object.keys(tabs);
  if (new Set(shown).size !== shown.length || shown.length !== ids.length) return null;
  if (!shown.every((id) => id in tabs)) return null;
  const state = {
    tree,
    tabs: tabs as Record<string, Tab>,
    focus,
    max: max as Maximized | null,
  } as WorkspaceState;
  return shownTiles(state).some((t) => t.id === focus) ? state : null;
}

/** The report of what the window shows: its tiles in `order`, the tabs
 *  `named` names an app surface for, the tab in front of each where it is
 *  one of them, and the tile with focus. Null while `order` names other
 *  tiles than the ones on screen. */
export function reportOf(
  state: WorkspaceState,
  order: string[],
  named: (tab: Tab) => WorkspaceTab | null,
): WorkspaceReport | null {
  const tiles = shownTiles(state);
  if (order.length !== tiles.length || !tiles.every((t) => order.includes(t.id))) return null;
  return {
    tiles: order.map((id) => {
      const tile = tiles.find((t) => t.id === id)!;
      const reported = tile.tabs.flatMap((tab) => {
        const entry = named(state.tabs[tab]!);
        return entry ? [{ tab, entry }] : [];
      });
      const front = reported.findIndex((r) => r.tab === tile.active);
      return { tabs: reported.map((r) => r.entry), active: front === -1 ? null : front };
    }),
    focus: order.indexOf(state.focus),
  };
}
