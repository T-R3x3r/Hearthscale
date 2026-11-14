/**
 * The view bridge: what a view, an app's UI in a sandboxed frame, and its
 * host say to each other beyond the MCP Apps standard the view speaks.
 * Every method is a JSON-RPC request over the MCP Apps transport, and
 * every result is an object, as that protocol requires.
 *
 * Where OpenAI's MCP extensions name a key or a method, the bridge uses
 * that name, so a view written for ChatGPT runs unchanged; `hearthscale/*`
 * names only what those extensions have no name for.
 *
 * The host fills the standard capabilities of `ui/initialize` as follows:
 * `updateModelContext` and `message` take text, image, resource link and
 * embedded resource blocks, and `updateModelContext` also structured
 * content; `sampling` is offered when the app names `models` in `uses`,
 * and answers on the card the app's chat runs on; `downloadFile` saves
 * through the system's save dialog; `sandbox.permissions` holds the
 * manifest's `permissions` (`clipboard-write` as `clipboardWrite`), and
 * `sandbox.csp` the hosts of `environment.network` for connections,
 * resources and frames alike. Under `experimental`, the keys
 * `openai/modelContext`, `openai/message` and `openai/resource` each hold
 * `{}`, `openai/files` holds `{}` when the app names `files.open` in
 * `uses`, and `hearthscale` holds `HearthscaleHostCapability`. In the host
 * context, `displayMode` and `availableDisplayModes` follow
 * `MCP_DISPLAY_MODES` and the surface's placements, `pip` alone in an
 * overlay or a popover, and `containerDimensions` is the size of the
 * view's frame, `width` and `height` in a tab, a modal, an overlay or a
 * popover and `width` and `maxHeight` under a result, sent again on each
 * change.
 *
 * Every block a view sends with `ui/update-model-context` shows as a
 * removable chip above the composer of each chat on screen in the same
 * window, and rides the next message sent there as a `context` part; no
 * block reaches a model without a chip, whatever its
 * `annotations.audience` says. An update that aims at one of the view's
 * own `chat` or `composer` slots (`ModelContextOptions`) shows its chips
 * on that slot's composer alone, and they ride only a message sent there,
 * to a conversation of the view's app.
 */
import type { HubListing, HubRepository } from './control.ts';
import type {
  CardState,
  CompletionDelta,
  CompletionRequest,
  DbChange,
  DbParams,
  EffectiveModel,
  Entry,
  FsListing,
  FsRead,
  HubSearch,
  IndexSearch,
  IndexSearchRequest,
  InstallTarget,
  Job,
  JobRequest,
  ModelContextState,
  ModelDownload,
  ModelInstalled,
  ModelCard,
  ModelKind,
  ModelList,
  ModelServer,
  Mount,
  OpenedFile,
  Placement,
  ProjectRecord,
  ResourceWriteResult,
  Room,
  Session,
  SettingValues,
  TerminalFrame,
  TerminalSnapshot,
  Uses,
  VcsDiff,
  VcsDiffQuery,
  VcsFile,
  VcsFileQuery,
  VcsLog,
  VcsRefs,
  VcsRepo,
} from './platform.ts';

// ---------- Display modes ----------

/** Where a view is drawn in the main window: `inline` under the tool
 *  result it renders in a transcript, `tab` as a tab of a tile, filling
 *  the tile's panel, `modal` over its tile, which it dims. A surface's
 *  placements name the modes it allows; a result's view may move into a
 *  tab or a modal where its app allows `fullscreen`, and the person moves
 *  it with the presses of the bar the host draws over it. A view in an
 *  overlay or a popover fills a window of its own and never moves. */
export type DisplayMode = Extract<Placement, 'inline' | 'tab' | 'modal'>;

/** The MCP Apps display mode a view is told for each of ours: a tab fills
 *  its tile as `fullscreen` fills a window, and so does a modal over the
 *  dimmed tile. A view in an overlay or a popover is told `pip`.
 *  `ui/request-display-mode` for `fullscreen` moves the same view, never a
 *  copy, from under its result into a tab beside the chat that shows it,
 *  and keeps one in a tab or a modal where it is; for `inline`, it moves a
 *  view back under the tool result it renders. A mode the view may not
 *  take answers the mode the view is in. */
export const MCP_DISPLAY_MODES: Record<DisplayMode, 'inline' | 'fullscreen'> = {
  inline: 'inline',
  tab: 'fullscreen',
  modal: 'fullscreen',
};

/** The address a view reads an asset of its conversation by, with
 *  `resources/read`: this prefix and the asset's id. */
export const VIEW_ASSET_SCHEME = 'hearthscale-asset://';

// ---------- Network ----------

/** The port each scheme a policy names takes when an address names none. */
const DEFAULT_PORTS: Record<string, string> = {
  'http:': '80',
  'https:': '443',
  'ws:': '80',
  'wss:': '443',
};

const SCHEME_SOURCE = /^[a-z][a-z0-9+.-]*:$/;
const HOST_SOURCE = /^([a-z][a-z0-9+.-]*:)\/\/(\*\.)?([^:/]+)(?::(\d+|\*))?$/;

/** Whether a source expression of a `ViewPolicy` covers `target`, an
 *  origin or a narrower source expression of the same form. A scheme
 *  alone covers that scheme. A scheme and a host covers the same scheme
 *  on that host; with `*.` before the host, on the hosts under it; on the
 *  port it names, on any port for `*`, or else on the scheme's own. */
export function policyCovers(source: string, target: string): boolean {
  if (SCHEME_SOURCE.test(source)) return target === source || target.startsWith(`${source}//`);
  const s = HOST_SOURCE.exec(source);
  const t = HOST_SOURCE.exec(target);
  if (!s || !t) return false;
  const [, scheme, wildcard, host, port] = s;
  const [, targetScheme, targetWildcard, targetHost, targetPort] = t;
  if (scheme !== targetScheme) return false;
  const named = (p: string | undefined) => (p === undefined ? DEFAULT_PORTS[scheme!] : p);
  if (port !== '*' && named(port) !== named(targetPort)) return false;
  if (!wildcard) return targetWildcard === undefined && targetHost === host;
  return targetHost === host ? targetWildcard !== undefined : targetHost!.endsWith(`.${host}`);
}

// ---------- Capabilities and host context ----------

/** The extensions a view calls as `hearthscale/<extension>/…`, each only
 *  when its app names it in `uses`: the app's own conversations and
 *  projects, its store, its database, its backend's events, its folders,
 *  its models, its jobs, its terminals, opening a surface, and its
 *  rooms. Opening a
 *  file is OpenAI's `openai/files/open`, which `files.open` in `uses`
 *  gates. */
export const VIEW_EXTENSIONS = [
  'sessions',
  'store',
  'db',
  'events',
  'roots',
  'models',
  'jobs',
  'terminals',
  'surfaces.open',
  'peers',
] as const satisfies readonly Uses[];

export type ViewExtension = (typeof VIEW_EXTENSIONS)[number];

/** `hostCapabilities.experimental.hearthscale`: the extensions this view
 *  may call. The `hearthscale/ui/*` methods are offered to every view. */
export interface HearthscaleHostCapability {
  extensions: ViewExtension[];
}

/** The look a window wears, which it dresses its views in. */
export interface ViewAppearance {
  scheme: 'light' | 'dark';
  /** The theme's own sheet and the colourway, as `@layer` bodies. */
  theme: string;
  colourway: string;
  /** The `@font-face` rules of the worn font set. */
  fontFaces: string;
  fontApp: string | null;
  fontMono: string | null;
  glass: number;
  chatSize: number;
  zoom: number;
}

/** The keys the host adds to the MCP Apps host context, set when the view
 *  starts and changed by `ui/notifications/host-context-changed`. */
export interface ViewHostContext {
  /** The look the host wears, as one style sheet of `@layer` bodies. */
  'hearthscale/appearance': string;
  /** The address of the app's own package files under `assets/`, which the
   *  view fetches, streams with byte ranges, and loads worklets from. */
  'hearthscale/assets': { url: string };
  /** The address an asset of the view's conversation, or else of its app,
   *  streams from: this address and the asset's id, read whole or by one
   *  byte range, by `fetch` or as the source of a picture, a sound or a
   *  video, as `resources/read` of `hearthscale-asset://<asset>` reads it
   *  whole. It answers while the view is hosted. */
  'hearthscale/assetBytes': { url: string };
  /** The path of the app's data folder, where its backend keeps files,
   *  which the view reads with `hearthscale/fs/*`. */
  'hearthscale/data': { path: string };
  /** The address a file of the app's data folder streams from: this
   *  address and the file's path inside the folder, its parts joined by
   *  `/` and each percent-encoded, read whole or by one byte range, by
   *  `fetch` or as the source of a picture, a sound or a video, where
   *  `hearthscale/fs/raw` reads a file of at most 64 MiB whole. It answers
   *  while the view is hosted. */
  'hearthscale/dataBytes': { url: string };
  /** The address a model's publisher picture loads from as the source of
   *  a picture: this address, the Hearthscale Server the model comes from
   *  (a card's `provider`, or the Server a Discover search ran on), `/`,
   *  and the Hugging Face user or organisation that publishes it (the
   *  first part of its `identity.repository`). It answers 404 for a
   *  publisher the Server knows no picture of. */
  'hearthscale/publishers': { url: string };
  /** The app's settings; absent for an app that declares none. */
  'hearthscale/settings'?: SettingValues;
  /** What the view's chips hold from its last `ui/update-model-context`;
   *  null once no chip of it is left. */
  'openai/modelContext': ModelContextState | null;
  /** The state the view last saved with `hearthscale/ui/set-widget-state`,
   *  given back when the host loads a discarded view again; null before
   *  the first save. */
  'hearthscale/widgetState': unknown;
  /** The app-relative address, with its query, that a deep link or
   *  `hearthscale/surfaces/open` opened the surface on; absent for a
   *  surface opened without one. The link is
   *  `hearthscale://open?app=<id>&surface=<id>&path=<address>`, the
   *  address percent-encoded and starting with `/`. */
  'openai/deepLink'?: { url: string };
}

// ---------- Metadata on standard messages ----------

/** The `_meta` of a text or image block of `ui/update-model-context` or
 *  `ui/message`. `openai/title` is the label of the block's chip: in a
 *  message, a titled block becomes a chip and an untitled text block
 *  becomes the message's text. */
export interface ContentBlockMeta {
  'openai/title'?: string;
}

/** `_meta['openai/modelContext']` on the result of
 *  `ui/update-model-context`. Each update replaces the view's last. */
export interface ModelContextAnswer {
  updateId: string;
}

/** `_meta['hearthscale/modelContext']` on a `ui/update-model-context`
 *  request. `slot`, the id of a `chat` or `composer` slot the view
 *  reserves now, aims the update's chips at that slot alone: they show on
 *  its composer, ride only a message sent there, to a conversation of the
 *  view's app, and go when the view goes. Any other id is refused. Absent,
 *  the chips show above every composer on screen in the window. */
export interface ModelContextOptions {
  slot?: string;
}

/** `_meta['openai/message']` on a `ui/message` request. */
export interface MessageOptions {
  /** `active`, also when absent: the conversation whose transcript shows
   *  the view; for a view that fills a tab, the conversation of its app
   *  that its first `chat` or `composer` slot shows, made there by the
   *  message when the slot shows a new one. `new`: a new conversation of
   *  that app, which the slot then shows. A view that fills a tab and
   *  shows no such slot sends no message, and drafts its words in the
   *  composer of the conversation on screen. */
  target?: 'active' | 'new';
  /** True, also when absent, sends the message; false leaves it in the
   *  composer for the person to send. */
  send?: boolean;
}

// ---------- Opened files ----------

/** The tool input a view gets when its surface opens a file: one the
 *  person opened, or a file or an asset another app handed its app, which
 *  the view reads and never writes. */
export interface FileInput {
  file: OpenedFile;
}

/** `_meta['openai/resource']` on a `resources/read` of an opened file:
 *  whether its bytes come as text or as a base64 blob; absent, as a blob
 *  when the file holds a zero byte and as text otherwise. The host answers
 *  the read, the subscription and its `notifications/resources/updated`
 *  itself. */
export interface ResourceReadOptions {
  representation?: 'text' | 'blob';
}

/** `_meta['openai/resource']` on the content a read of an opened file
 *  answers: the version read, and whether `openai/resources/write` may
 *  replace it. */
export interface ResourceVersion {
  etag: string;
  writable: boolean;
}

/** `_meta['openai/resource']` the host adds to a tool call a view showing
 *  an opened file makes to its app's MCP server: the file's absolute path
 *  on the platform's machine, which the view never sees. */
export interface ResourcePath {
  path: string;
}

/** Replaces an opened file's bytes, when the version is still `ifMatch`
 *  or `ifMatch` is absent. */
export type ResourceWrite = { uri: string; ifMatch?: string } & (
  | { text: string }
  /** Base64. */
  | { blob: string }
);

/** What a view's `resources/read` answers: each content of the resource,
 *  as text or as base64. */
export type ViewResourceRead = {
  contents: ({ uri: string; mimeType?: string; _meta?: Record<string, unknown> } & (
    { text: string } | { blob: string }
  ))[];
};

// ---------- Host slots ----------

/** What the shell draws in a rectangle a view reserves: `chat`, the
 *  transcript and the composer; `composer`, the composer alone; `cards`,
 *  the requests of the view's app alone, for a view that has no composer;
 *  `terminal`, the person's own live shell, which the window opens with
 *  its own authority and the view never reads or types into; `web`, the
 *  tab's web page on the app's own partition, which reaches only the hosts
 *  the app declares, and which the view drives with `hearthscale/web/*`.
 *  A view reserves at most one `web` slot. `model`, the shell's model
 *  picker for one kind of model the app runs: the app's usable models of
 *  that kind with their publishers' pictures, the ones a Server can
 *  download or install for it, each with the memory it takes and its
 *  download; a pick sets the app's model of that kind, the choice its page
 *  in Settings shows, and the picker follows that choice wherever it
 *  changes. */
export const HOST_SLOT_KINDS = ['chat', 'composer', 'cards', 'terminal', 'web', 'model'] as const;

export type HostSlotKind = (typeof HOST_SLOT_KINDS)[number];

/** The distances, in the view's CSS pixels, from each edge of the view to
 *  the same edge of a slot. The shell anchors the slot by them in its own
 *  layout, so a slot follows a change of its tile's size in the same frame. */
export interface SlotInsets {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** A rectangle of a view, in its CSS pixels from its top left corner. */
export interface SlotHole {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** The most holes a slot keeps. */
export const SLOT_HOLES_MAX = 4;

/** One rectangle a view reserves for the shell's trusted parts. */
export interface HostSlot {
  /** The view's own name for the slot, unique among its slots. */
  id: string;
  kind: HostSlotKind;
  /** On a `chat` or `composer` slot: the conversation of the view's app
   *  it shows; null, a new conversation, which the first message creates
   *  in `project` when one is named, and `hearthscale/ui/slot-session`
   *  tells the view its id. Absent, the first chat slot of a rail tab
   *  shows the tab's conversation, and any other slot a new one. A
   *  conversation the first chat slot of a rail tab names, null among
   *  them, becomes the tab's. */
  session?: string | null;
  project?: string;
  /** On a `chat` or `composer` slot: false draws the composer with no
   *  model picker, for an app whose models are chosen only on its page in
   *  Settings; the thinking level and the rest of the composer's footer
   *  keep their places. Absent, the composer shows the picker. */
  modelPicker?: boolean;
  /** On a `terminal` slot: the folder its shell starts in, inside a folder
   *  the person gave the view's app. The slot's id, letters, digits, `-`
   *  and `_`, names the shell in the view's tab: the same id takes up the
   *  shell it opened while the platform holds it, and the shell ends with
   *  the tab. */
  cwd?: string;
  /** On a `model` slot: the kind of model it chooses, one the app's
   *  manifest names in `models` or its agent runs on. */
  model?: ModelKind;
  insets: SlotInsets;
  /** On a `chat` slot: at most `SLOT_HOLES_MAX` rectangles where the
   *  view's own drawing shows through the chat and takes the pointer,
   *  such as a bar of its own that floats over the chat. A hole stops at
   *  the top of the composer, so the composer and the requests on it
   *  always show. */
  holes?: SlotHole[];
}

/** The id a `terminal` slot takes. */
export const TERMINAL_SLOT_ID = /^[A-Za-z0-9_-]{1,64}$/;

/** The least size the shell draws a slot at, in CSS pixels: a `chat` or
 *  `terminal` slot this wide and high, a `composer` or `cards` slot this
 *  wide with this much of the view above its bottom edge. */
export const SLOT_MIN_WIDTH = 280;
export const SLOT_MIN_HEIGHT = 200;

/** The least size the shell draws a `model` slot at, in CSS pixels. */
export const MODEL_SLOT_MIN_WIDTH = 120;
export const MODEL_SLOT_MIN_HEIGHT = 24;

/** The notifications the host sends every view that reserved a slot. */
export type HostSlotNotification =
  /** The height the composer or the cards in the slot take now. They lie
   *  on the slot's bottom edge and grow upward, past the slot's top edge
   *  when they need to; the view may make room for them. */
  | { method: 'hearthscale/ui/slot-size'; params: { id: string; height: number } }
  /** The chat or the composer in the slot shows another conversation of
   *  the app: the one its first message created, a fork, a helper, or one
   *  the window opened in the slot's tab; null is a new conversation the
   *  window opened there. The shell shows it at once; the view's next
   *  report of the slot names it. */
  | { method: 'hearthscale/ui/slot-session'; params: { id: string; session: string | null } }
  /** The person asked to go back or forward in the tab, whose web page has
   *  loaded none. Every view that fills a tab hears it, with or without a
   *  slot, and moves through its own places. */
  | { method: 'hearthscale/ui/history'; params: { direction: 'back' | 'forward' } }
  /** The tab's web page changed: its address, title, icon, load, history
   *  or zoom. Sent once when the view starts and at each change. */
  | { method: 'hearthscale/web/page'; params: WebPageState }
  /** The matches of the last `hearthscale/web/find`. */
  | { method: 'hearthscale/web/found'; params: { active: number; total: number } }
  /** A download of the app's pages started or moved; each view tab of the
   *  app hears it, and `mine` is set for the tab whose page started it. */
  | { method: 'hearthscale/web/download'; params: WebDownload & { mine: boolean } }
  /** The tab's page sent a password with a sign-in form, which the host
   *  holds for ten minutes and keeps in the system's keychain once the
   *  view asks with `hearthscale/web/password-save`. */
  | { method: 'hearthscale/web/password'; params: { id: string } & WebLogin }
  /** The person pressed a key that `hearthscale/web/keys` names while the
   *  tab's page had the keyboard; the page did not hear it. */
  | { method: 'hearthscale/web/key'; params: { key: string } };

// ---------- The web page of a tab ----------

/** The web page of a view's tab as the view hears it. The page lives as
 *  long as the tab, whether or not the view reserves its `web` slot, and
 *  it lies over the slot unless the view covers it. */
export type WebPageState = {
  /** The address the page shows; null for a tab that has loaded none. */
  url: string | null;
  title: string;
  /** The page's own icon, an address; absent while it names none. */
  icon?: string;
  loading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  /** The page's zoom factor, 1 at 100 %. */
  zoom: number;
};

// ---------- Methods every view may call ----------

type Empty = Record<never, never>;

/** The longest title and mark `hearthscale/ui/set-tab` takes. */
export const TAB_TITLE_CHARS = 200;
export const TAB_ICON_CHARS = 64 * 1024;

/** The host methods beyond MCP Apps that every view may call. */
export interface ViewHostMethods {
  /** Reserves rectangles of a view that fills a tab, each for a part the
   *  shell draws and answers there: the chat, the composer, the cards, the
   *  person's shell, the tab's web page or a model picker.
   *  The list replaces the last one; an empty list gives every rectangle
   *  back, and a new document of the view starts with none. A slot is cut
   *  to the view. A slot below `SLOT_MIN_WIDTH` or `SLOT_MIN_HEIGHT`, or
   *  one that names a conversation of another app, is not drawn. The view
   *  never receives what the person types there. Requests of the app dock
   *  on the composer of its slot or in its `cards` slot, and a press on a
   *  card counts only once the slot has kept its place for a moment. A
   *  view in a transcript reserves none. With `animate`, the parts glide
   *  to their new places over the shell's slow duration, as the view moves
   *  its own layout, such as a sidebar it folds; without, they move at
   *  once. */
  'hearthscale/ui/slots': { params: { slots: HostSlot[]; animate?: boolean }; result: Empty };
  /** Lays the tab's web page and the chat, the composer and the model
   *  picker of the view's slots under the view while `covered`, so a menu,
   *  a dialog or a tip the view draws over them shows above them; they
   *  show through where the view draws nothing, and take no pointer. The terminal and the cards lie
   *  above the view however it is covered. A new document of the view
   *  starts uncovered. */
  'hearthscale/ui/cover': { params: { covered: boolean }; result: Empty };
  /** Gives the keyboard focus to the composer of a `chat` or `composer`
   *  slot, right after the person's own click or key press in the view. */
  'hearthscale/ui/focus-slot': { params: { id: string }; result: Empty };
  /** Names the tab a view fills, in its lane and its hover card: `title`
   *  its title, at most `TAB_TITLE_CHARS` characters, and `icon` its mark,
   *  a picture as a `data:` address of at most `TAB_ICON_CHARS`
   *  characters. A field left out stays as it is; null gives back the
   *  tab's own: the surface's title or its conversation's, and the
   *  surface's mark or its app's. The tab keeps its name through a
   *  restart. A result's view names the tab it moves into, whenever it
   *  moves. */
  'hearthscale/ui/set-tab': {
    params: { title?: string | null; icon?: string | null };
    result: Empty;
  };

  /** Shows a view surface of the same app that its manifest places in
   *  `modal` over the asking view's tile, on a click inside the view. The
   *  tile dims under the modal, and the modal's view fills the tile on a
   *  clear plate and draws its own box. It takes `input` as its tool
   *  input, `{}` when absent, and the tool its surface names is called
   *  with it. One modal per tab: another replaces it. The app's
   *  requests draw above the modal. */
  'hearthscale/ui/open-modal': {
    params: { surface: string; input?: Record<string, unknown> };
    result: Empty;
  };
  /** Closes the modal the calling view is in. */
  'hearthscale/ui/close-modal': { params: Empty; result: Empty };
  /** Opens Settings in the window at the calling view's own app's page,
   *  under Apps, on a click inside the view. */
  'hearthscale/ui/open-settings': { params: Empty; result: Empty };
  /** Opens the Server's window at Explore, at the models of `kind`, on a
   *  click inside the view. A kind that no Explore task lists is refused. */
  'hearthscale/ui/open-explore': { params: { kind: ModelKind }; result: Empty };
  /** Keeps a JSON value for this view's tab, which the host gives back in
   *  `hearthscale/widgetState`; it never reaches a model. The value takes
   *  at most 65,536 UTF-16 code units as JSON text. */
  'hearthscale/ui/set-widget-state': { params: { state: unknown }; result: Empty };
  /** Lets the person pick files with the system's dialog, on a click
   *  inside the view and at every level, filtered by extension (`.png`),
   *  media type (`image/png`) or a family of types (`image/*`); the files
   *  read through `resources/read`, as files the app opened. A cancelled
   *  dialog answers none. */
  'hearthscale/ui/select-files': {
    params: { accept?: string[]; multiple?: boolean };
    result: { files: OpenedFile[] };
  };
  /** Stores `blob`'s bytes as an asset of the conversation the view
   *  belongs to, else of its app, streamed as they are read and held to
   *  the room the disk gives the assets; the view reads it back as
   *  `hearthscale-asset://<asset>` and hands `asset` to its tools. */
  'hearthscale/ui/upload-file': {
    params: { name: string; mediaType: string; blob: Blob };
    result: { asset: string };
  };
  'openai/resources/write': { params: ResourceWrite; result: ResourceWriteResult };

  /** Loads an `https:` or `http:` address in the tab's web page, which
   *  starts with the first one. A host the app does not declare in
   *  `environment.network` is refused before it leaves the machine. */
  'hearthscale/web/navigate': { params: { url: string }; result: Empty };
  /** Steps the page back or forward in its history, loads it again, or
   *  stops its load. */
  'hearthscale/web/go': {
    params: { to: 'back' | 'forward' | 'reload' | 'stop' };
    result: Empty;
  };
  /** Finds text in the page, the next match with `next`, forwards
   *  unless `forward` is false; empty text ends the find and clears its
   *  marks. The matches arrive as `hearthscale/web/found`. */
  'hearthscale/web/find': {
    params: { text: string; forward?: boolean; next?: boolean };
    result: Empty;
  };
  /** Sets the page's zoom factor, between 0.25 and 5. */
  'hearthscale/web/zoom': { params: { factor: number }; result: Empty };
  /** Opens the system's print dialog for the page; needs a click. */
  'hearthscale/web/print': { params: Empty; result: Empty };
  /** A picture of the page as it shows, a PNG in base64. */
  'hearthscale/web/capture': { params: Empty; result: { png: string } };
  /** Opens a new tab of the calling view's surface in its tile, after its
   *  tab, with its page on `url` when one is given, and its view starting
   *  from `state` as the state it saved; needs a click. */
  'hearthscale/web/open-tab': { params: { url?: string; state?: unknown }; result: Empty };
  /** Draws the page as a device's screen draws it, or as the slot's own
   *  size with null. */
  'hearthscale/web/device': { params: { device: WebDevice | null }; result: Empty };
  /** The element of the page at a point of the slot, in the view's CSS
   *  pixels from the slot's top left; null where the page shows none. */
  'hearthscale/web/inspect': {
    params: { x: number; y: number };
    result: { element: WebElement | null };
  };
  /** Clears what the app's pages keep: their cookies and site storage,
   *  and their cached files; needs a click. */
  'hearthscale/web/clear': { params: { cookies: boolean; cache: boolean }; result: Empty };
  /** Whether a download of the app's pages asks where to save it, with
   *  the system's dialog, or goes to the app's downloads folder. */
  'hearthscale/web/downloads': { params: { ask: boolean }; result: Empty };
  /** The folder the downloads of the app's pages go to; null for the
   *  system's downloads folder. */
  'hearthscale/web/downloads-folder': { params: Empty; result: { folder: string | null } };
  /** With `pick`, the person picks the folder the downloads of the app's
   *  pages go to with the system's dialog, which keeps the folder before
   *  for a cancelled pick; without it, they go to the system's downloads
   *  folder again. Answers the folder they go to now. Needs a click. */
  'hearthscale/web/set-downloads-folder': {
    params: { pick: boolean };
    result: { folder: string | null };
  };
  /** The keys the app's views take from their pages: while a page has the
   *  keyboard, a press of one of them reaches the view of the page's tab
   *  as `hearthscale/web/key`, and the page does not hear it. A key is
   *  written as the shell's keybindings write it (`Control+F`, `Meta+L`,
   *  `F6`); the list replaces the one before. */
  'hearthscale/web/keys': { params: { keys: string[] }; result: Empty };
  /** The person's contact details the system's keychain keeps for the
   *  app's pages; null before the person saves any. When the person
   *  presses a field of a page's form that names one of them in its
   *  `autocomplete`, or moves into one with Tab, the host fills the
   *  empty fields of that form that name one. */
  'hearthscale/web/contact': { params: Empty; result: { contact: WebContact | null } };
  /** Keeps the person's contact details, or forgets them with null; needs
   *  a click. */
  'hearthscale/web/set-contact': { params: { contact: WebContact | null }; result: Empty };
  /** The origins and accounts the system's keychain keeps passwords of
   *  the app's pages for. No view reads a password: the host fills a
   *  sign-in form of a page with the password of the page's own origin
   *  when the person reaches for one of its fields. */
  'hearthscale/web/passwords': { params: Empty; result: { logins: WebLogin[] } };
  /** Keeps a password a page sent in the system's keychain; needs a
   *  click. */
  'hearthscale/web/password-save': { params: { id: string }; result: Empty };
  /** Removes a kept password; needs a click. */
  'hearthscale/web/password-remove': { params: WebLogin; result: Empty };
  /** Keeps the passwords of a passwords export file (a CSV with the
   *  columns url, username and password, as Chrome writes it) that the
   *  person picks with the system's dialog; answers how many, or null
   *  for a cancelled pick. Needs a click. */
  'hearthscale/web/passwords-import': { params: Empty; result: { count: number | null } };
  /** Whether Hearthscale blocks ads in the person's browser's pages; null
   *  for an app that is not the person's browser. */
  'hearthscale/web/ad-blocking': { params: Empty; result: { enabled: boolean | null } };
  /** Turns ad blocking in the person's browser on or off; needs a click. */
  'hearthscale/web/set-ad-blocking': { params: { enabled: boolean }; result: Empty };
  /** Whether the person's browser draws its pages dark; null for an app
   *  that is not the person's browser. */
  'hearthscale/web/dark-pages': { params: Empty; result: { enabled: boolean | null } };
  /** Turns dark pages in the person's browser on or off; needs a click. */
  'hearthscale/web/set-dark-pages': { params: { enabled: boolean }; result: Empty };
  /** Opens a finished download in the system's app for its kind, shows it
   *  in its folder, or cancels one under way; needs a click. */
  'hearthscale/web/download': {
    params: { id: string; action: 'open' | 'show' | 'cancel' };
    result: Empty;
  };
}

/** A screen a page is drawn at: its size in CSS pixels, its device pixel
 *  ratio, and whether it is a phone's or a tablet's, which draws the page
 *  with a mobile viewport. */
export type WebDevice = {
  width: number;
  height: number;
  scale: number;
  mobile: boolean;
};

/** An element of a page as the person points at it. */
export type WebElement = {
  /** The tag, with its id and classes, as a CSS selector names it. */
  selector: string;
  /** Its text, its label, or its address, cut to a line. */
  text: string;
  /** Its box in the slot, in the view's CSS pixels. */
  box: { x: number; y: number; width: number; height: number };
};

/** An account a page signs in with: its page's origin and its name. */
export type WebLogin = { origin: string; username: string };

/** The person's contact details, each one a form may ask for by its
 *  `autocomplete`: `given-name`, `family-name` and `name`; `email`;
 *  `tel`; `organization`; `street-address`, and `address-line1` and
 *  `address-line2` from its lines; `address-level2`, the city;
 *  `address-level1`, the region; `postal-code`; and `country-name` and
 *  `country`. */
export type WebContact = {
  givenName?: string;
  familyName?: string;
  email?: string;
  tel?: string;
  organization?: string;
  street?: string;
  city?: string;
  region?: string;
  postalCode?: string;
  country?: string;
};

/** The fields of `WebContact`, in the order a form shows them. */
export const WEB_CONTACT_FIELDS = [
  'givenName',
  'familyName',
  'email',
  'tel',
  'organization',
  'street',
  'city',
  'region',
  'postalCode',
  'country',
] as const satisfies readonly (keyof WebContact)[];

/** A download of one of the app's pages, as its tab's view hears it. */
export type WebDownload = {
  id: string;
  url: string;
  /** The file's name as it is saved. */
  name: string;
  state: 'progressing' | 'completed' | 'cancelled' | 'interrupted';
  received: number;
  /** The size in bytes; 0 while it is unknown. */
  total: number;
};

// ---------- The extensions ----------

/** The methods gated by `uses`, each with the entry its app must name
 *  before the host answers it. A view acts as its app: what it reads and
 *  changes is its app's own, a terminal line it types goes at its app's
 *  level as one a page types, and the platform's log names the app. An
 *  act that sends the person's words, deletes what cannot come back,
 *  opens something on the person's screen, puts the app in a room, reads
 *  Hugging Face or installs a model runs only on a click inside the
 *  view. */
export interface ViewExtensionMethods {
  /** The app's own conversations, newest first; archived ones only when
   *  asked. Without `spawnedBy` the list holds the conversations no helper
   *  call started; with it, the helpers that conversation started. */
  'hearthscale/sessions/list': {
    uses: 'sessions';
    params: { archived?: boolean; spawnedBy?: string };
    result: { sessions: Session[] };
  };
  /** A new conversation of the app, with `agent` or the app's own agent;
   *  `message`, sent as its first message, needs a click. */
  'hearthscale/sessions/create': {
    uses: 'sessions';
    params: { agent?: string; project?: string; title?: string; message?: string };
    result: { session: Session };
  };
  /** Renames a conversation, files it in a project or none, pins,
   *  archives or orders it. */
  'hearthscale/sessions/update': {
    uses: 'sessions';
    params: {
      id: string;
      title?: string;
      project?: string | null;
      pinned?: boolean;
      archived?: boolean;
      rank?: number;
    };
    result: { session: Session };
  };
  /** Deletes a conversation and the helpers it started; needs a click. */
  'hearthscale/sessions/delete': { uses: 'sessions'; params: { id: string }; result: Empty };
  /** A copy of a conversation from its current leaf, as a new
   *  conversation of the app. */
  'hearthscale/sessions/fork': {
    uses: 'sessions';
    params: { id: string };
    result: { session: Session };
  };
  /** Sends the person's words as the conversation's next message; needs
   *  a click. */
  'hearthscale/sessions/send': {
    uses: 'sessions';
    params: { id: string; text: string };
    result: Empty;
  };
  'hearthscale/sessions/entries': {
    uses: 'sessions';
    params: { id: string };
    result: { entries: Entry[] };
  };
  'hearthscale/sessions/projects/list': {
    uses: 'sessions';
    params: Empty;
    result: { projects: ProjectRecord[] };
  };
  'hearthscale/sessions/projects/create': {
    uses: 'sessions';
    params: { name: string };
    result: { project: ProjectRecord };
  };
  'hearthscale/sessions/projects/update': {
    uses: 'sessions';
    params: { id: string; name?: string; instructions?: string; rank?: number };
    result: { project: ProjectRecord };
  };
  /** Deletes a project; its conversations stay, filed under none. Needs a
   *  click. */
  'hearthscale/sessions/projects/delete': {
    uses: 'sessions';
    params: { id: string };
    result: Empty;
  };
  /** The store the app's backend shares; `value` is null for a key that
   *  holds nothing. */
  'hearthscale/store/get': { uses: 'store'; params: { key: string }; result: { value: unknown } };
  'hearthscale/store/set': {
    uses: 'store';
    params: { key: string; value: unknown };
    result: Empty;
  };
  'hearthscale/store/delete': { uses: 'store'; params: { key: string }; result: Empty };
  /** The rows one statement of the app's database answers, each an object
   *  by column name; bytes are `{ $bytes: base64 }`. Parameters are an
   *  array for `?` and `?N`, or an object for `:name`, `@name` and
   *  `$name`. */
  'hearthscale/db/query': {
    uses: 'db';
    params: { sql: string; params?: DbParams };
    result: { rows: Record<string, unknown>[] };
  };
  /** Runs one statement with its parameters, or, with none, every
   *  statement of the text. */
  'hearthscale/db/exec': {
    uses: 'db';
    params: { sql: string; params?: DbParams };
    result: DbChange;
  };
  /** Runs statements in one transaction: all of them change the database
   *  or none does. */
  'hearthscale/db/batch': {
    uses: 'db';
    params: { statements: { sql: string; params?: DbParams }[] };
    result: { results: DbChange[] };
  };
  'hearthscale/roots/list': { uses: 'roots'; params: Empty; result: { mounts: Mount[] } };
  /** Opens the system's picker right after the person's own click or key
   *  press; the pick becomes a grant and a mount. */
  'hearthscale/roots/request': {
    uses: 'roots';
    params: { purpose: string; shape: 'folder' | 'file'; mode: 'read' | 'read-write' };
    result: { mount: Mount | null };
  };
  /** A folder's folders and files by name, hidden ones left out. Every
   *  path of `hearthscale/fs/*` and `hearthscale/vcs/*` is absolute on the
   *  platform's machine and lies inside the app's own data folder
   *  (`hearthscale/data`) or a folder or file the person gave the app; one
   *  outside, or in a folder that holds credentials, is refused in words.
   *  Each reads and never writes. `list`, `read` and `raw` need no entry
   *  in `uses`: without `roots`, the data folder is all they reach. */
  'hearthscale/fs/list': { uses: null; params: { path: string }; result: FsListing };
  /** A file's size, and its head as text unless it is binary. */
  'hearthscale/fs/read': { uses: null; params: { path: string }; result: FsRead };
  /** A whole file of at most 64 MiB, in base64, with the media type of
   *  its extension. */
  'hearthscale/fs/raw': {
    uses: null;
    params: { path: string };
    result: { data: string; mediaType: string };
  };
  /** The system's icon of a file's kind, or of a folder when `folder` is
   *  set, as a PNG `data:` address; null where the system draws none. */
  'hearthscale/fs/icon': {
    uses: 'roots';
    params: { path: string; folder?: boolean };
    result: { icon: string | null };
  };
  /** The repository a folder belongs to and its branch, or null where it
   *  belongs to none. A repository that reaches past what the person gave
   *  the app is refused, because `git` reads all of it. */
  'hearthscale/vcs/repo': {
    uses: 'roots';
    params: { path: string };
    result: { repo: VcsRepo | null };
  };
  /** The branches a comparison may use, and the one checked out. */
  'hearthscale/vcs/refs': { uses: 'roots'; params: { root: string }; result: VcsRefs };
  /** The commits of the current branch that `base` does not hold, newest
   *  first. */
  'hearthscale/vcs/log': {
    uses: 'roots';
    params: { root: string; base: string };
    result: VcsLog;
  };
  /** One scope's patch. */
  'hearthscale/vcs/diff': { uses: 'roots'; params: VcsDiffQuery; result: VcsDiff };
  /** One file whole, as the scope's new side holds it. */
  'hearthscale/vcs/file': { uses: 'roots'; params: VcsFileQuery; result: VcsFile };
  /** One streaming completion on the usable chat card the request's
   *  `model` names, or else on the app's chat card or the chat role; the
   *  frames arrive as `hearthscale/models/delta` with `stream`, and the
   *  call answers once the stream has ended. */
  'hearthscale/models/complete': {
    uses: 'models';
    params: { stream: string; request: CompletionRequest };
    result: Empty;
  };
  'hearthscale/models/cancel': { uses: 'models'; params: { stream: string }; result: Empty };
  /** The cards of a kind, a Hugging Face task and a state, the usable ones
   *  the app may name as `model` unless another state is named, each with
   *  what it takes, and the app's choice of the kind, or of each kind. */
  'hearthscale/models/list': {
    uses: 'models';
    params: { kind?: ModelKind; task?: string; state?: CardState };
    result: ModelList;
  };
  /** The Hearthscale Servers the app may install on: this computer's
   *  first, then each paired one, with whether each serves now. */
  'hearthscale/models/servers': {
    uses: 'models';
    params: Empty;
    result: { servers: ModelServer[] };
  };
  /** The cards Hearthscale recommends of a kind, best first and in every
   *  state, this computer's own Server first. */
  'hearthscale/models/recommended': {
    uses: 'models';
    params: { kind: ModelKind };
    result: { cards: ModelCard[] };
  };
  /** A search of a Server's Discover: the public Hugging Face
   *  repositories of `task` that `search` matches, as that Server answers
   *  it. Needs a click, as it reads Hugging Face. */
  'hearthscale/models/discover': {
    uses: 'models';
    params: HubSearch & { server: string };
    result: { repositories: HubRepository[] };
  };
  /** One public repository as a Server's Discover lists its files: the
   *  ones a runtime there runs whose model answers an app's requests,
   *  each with the companion files it needs. Needs a click. */
  'hearthscale/models/repository': {
    uses: 'models';
    params: { server: string; repo: string };
    result: { listing: HubListing };
  };
  /** Asks the person to install a model on a Hearthscale Server, on a
   *  card at every level: a card a Server lists, or a file of a Hugging
   *  Face repository. `card` is the card the model installs as, or null
   *  where the person declined. Needs a click. */
  'hearthscale/models/install': {
    uses: 'models';
    params: { target: InstallTarget };
    result: ModelInstalled;
  };
  /** One job on the card `model` names, or else on the card the app runs
   *  the kind on; its outputs are assets of the app. */
  'hearthscale/jobs/submit': {
    uses: 'jobs';
    params: Omit<JobRequest, 'save'>;
    result: { job: Job };
  };
  'hearthscale/jobs/get': { uses: 'jobs'; params: { id: string }; result: { job: Job } };
  'hearthscale/jobs/cancel': { uses: 'jobs'; params: { id: string }; result: { job: Job } };
  /** Opens the person's own shell in a folder, at the app's level as a
   *  page opens one, or takes up the one this window holds under the same
   *  id; its snapshot and output arrive as `hearthscale/terminals/frame`.
   *  The id is the view's own. Each line the view writes goes at the app's
   *  level before it reaches the shell. */
  'hearthscale/terminals/open': {
    uses: 'terminals';
    params: { id: string; cwd: string; cols: number; rows: number };
    result: { terminal: TerminalSnapshot };
  };
  'hearthscale/terminals/write': {
    uses: 'terminals';
    params: { id: string; data: string };
    result: Empty;
  };
  'hearthscale/terminals/resize': {
    uses: 'terminals';
    params: { id: string; cols: number; rows: number };
    result: Empty;
  };
  'hearthscale/terminals/close': { uses: 'terminals'; params: { id: string }; result: Empty };
  /** Opens a file by its absolute path on the platform's machine in the
   *  surface that opens its extension, else in the system's own app when
   *  the system shows its kind without running it; and shows a folder of
   *  the app's own, one the person gave it, its data folder or a folder of
   *  one of its projects, in the system's file manager. Needs a click. */
  'openai/files/open': { uses: 'files.open'; params: { path: string }; result: Empty };
  /** Opens a surface of this app, or of `app`, that its manifest places
   *  in the rail or a tab, beside the view's tile, on `path`, the address
   *  a view opens on, as a deep link gives it. With `file`, the absolute
   *  path of a file inside a folder or a file the person gave this app or
   *  its data folder, or `asset`, an asset this app holds, it hands `app`
   *  the file and opens its view surface whose `opens` names the file's
   *  kind, `surface` or else the first, on it, and only once it opens:
   *  `app` gets a grant to read that one file, which lasts while this app
   *  is switched on and reaches the file, or for a file of the data folder
   *  and for an asset an asset of its own. With `session` and no `surface`, the conversation
   *  opens in its own app, as a notification's click opens it; `app`,
   *  when given, must be that app. A `surface` and a `session` together
   *  are refused, and so are a `path` and a file. Needs a click. */
  'hearthscale/surfaces/open': {
    uses: 'surfaces.open';
    params: {
      app?: string;
      surface?: string;
      session?: string;
      path?: string;
      file?: string;
      asset?: string;
    };
    result: Empty;
  };
  /** The rooms the app is in. */
  'hearthscale/peers/rooms': { uses: 'peers'; params: Empty; result: { rooms: Room[] } };
  /** Opens a new room of the app, whose ticket the view shows the person
   *  to pass on. Needs a click. */
  'hearthscale/peers/create': { uses: 'peers'; params: Empty; result: { room: Room } };
  /** Asks the person for the ticket of a room in a sheet the host draws,
   *  at every level, and joins that room; null when the person cancels.
   *  The view never names the ticket. Needs a click. */
  'hearthscale/peers/join': { uses: 'peers'; params: Empty; result: { room: Room | null } };
  /** Sends `data`, at most 64 KiB as JSON, to every other
   *  member of a room of the app; each member's app hears it as
   *  `hearthscale/peers/message`, its views and its backend alike. */
  'hearthscale/peers/send': {
    uses: 'peers';
    params: { room: string; data: unknown };
    result: Empty;
  };
  /** Takes the app out of a room; a room it opened ends for every member. */
  'hearthscale/peers/leave': { uses: 'peers'; params: { room: string }; result: Empty };
  /** A search of the device's file index: the documents the app put and
   *  the files of every place the app may read now, or of the one place
   *  `place` names; the hits best first, and each leg that could not run
   *  with the reason. */
  'hearthscale/index/search': { uses: 'index'; params: IndexSearchRequest; result: IndexSearch };
}

export type ViewExtensionMethod = keyof ViewExtensionMethods;

/** Each extension method with the `uses` entry that gates it; null for
 *  one every view reaches. */
export const VIEW_EXTENSION_METHODS: {
  [M in ViewExtensionMethod]: ViewExtensionMethods[M]['uses'];
} = {
  'hearthscale/sessions/list': 'sessions',
  'hearthscale/sessions/create': 'sessions',
  'hearthscale/sessions/update': 'sessions',
  'hearthscale/sessions/delete': 'sessions',
  'hearthscale/sessions/fork': 'sessions',
  'hearthscale/sessions/send': 'sessions',
  'hearthscale/sessions/entries': 'sessions',
  'hearthscale/sessions/projects/list': 'sessions',
  'hearthscale/sessions/projects/create': 'sessions',
  'hearthscale/sessions/projects/update': 'sessions',
  'hearthscale/sessions/projects/delete': 'sessions',
  'hearthscale/store/get': 'store',
  'hearthscale/store/set': 'store',
  'hearthscale/store/delete': 'store',
  'hearthscale/db/query': 'db',
  'hearthscale/db/exec': 'db',
  'hearthscale/db/batch': 'db',
  'hearthscale/roots/list': 'roots',
  'hearthscale/roots/request': 'roots',
  'hearthscale/fs/list': null,
  'hearthscale/fs/read': null,
  'hearthscale/fs/raw': null,
  'hearthscale/fs/icon': 'roots',
  'hearthscale/vcs/repo': 'roots',
  'hearthscale/vcs/refs': 'roots',
  'hearthscale/vcs/log': 'roots',
  'hearthscale/vcs/diff': 'roots',
  'hearthscale/vcs/file': 'roots',
  'hearthscale/models/complete': 'models',
  'hearthscale/models/cancel': 'models',
  'hearthscale/models/list': 'models',
  'hearthscale/models/servers': 'models',
  'hearthscale/models/recommended': 'models',
  'hearthscale/models/discover': 'models',
  'hearthscale/models/repository': 'models',
  'hearthscale/models/install': 'models',
  'hearthscale/jobs/submit': 'jobs',
  'hearthscale/jobs/get': 'jobs',
  'hearthscale/jobs/cancel': 'jobs',
  'hearthscale/terminals/open': 'terminals',
  'hearthscale/terminals/write': 'terminals',
  'hearthscale/terminals/resize': 'terminals',
  'hearthscale/terminals/close': 'terminals',
  'openai/files/open': 'files.open',
  'hearthscale/surfaces/open': 'surfaces.open',
  'hearthscale/peers/rooms': 'peers',
  'hearthscale/peers/create': 'peers',
  'hearthscale/peers/join': 'peers',
  'hearthscale/peers/send': 'peers',
  'hearthscale/peers/leave': 'peers',
  'hearthscale/index/search': 'index',
};

/** The notifications the host sends a view, each only to a view whose app
 *  names the extension in `uses`: a conversation of the app changed or
 *  went, a project of any app changed, the app's backend emitted an
 *  event, a completion or a terminal of the view moved, a model of a
 *  Server downloads or its download ended, the app's model of a kind
 *  changed, a job of the app moved, a room of the app changed, ended or
 *  carried a message. */
export type ViewExtensionNotification =
  | { method: 'hearthscale/sessions/changed'; params: { session: string } }
  | { method: 'hearthscale/sessions/deleted'; params: { id: string } }
  | { method: 'hearthscale/sessions/projects/changed'; params: Empty }
  /** A transient event the app's backend emitted. */
  | {
      method: 'hearthscale/events/event';
      params: { name: string; session?: string; data: unknown };
    }
  | { method: 'hearthscale/models/delta'; params: { stream: string; delta: CompletionDelta } }
  | { method: 'hearthscale/models/download'; params: { download: ModelDownload } }
  /** The app's choice of a kind as `hearthscale/models/list` answers it in
   *  `chosen`. */
  | { method: 'hearthscale/models/chosen'; params: { kind: ModelKind; chosen: EffectiveModel } }
  | { method: 'hearthscale/jobs/progress'; params: { job: Job } }
  | { method: 'hearthscale/terminals/frame'; params: { id: string; frame: TerminalFrame } }
  /** The app entered a room, or a member came to it or left it. */
  | { method: 'hearthscale/peers/changed'; params: { room: Room } }
  /** The app is out of a room. */
  | { method: 'hearthscale/peers/ended'; params: { room: string } }
  | { method: 'hearthscale/peers/message'; params: { room: string; from: string; data: unknown } };
