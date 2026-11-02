import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AppBridge } from '@modelcontextprotocol/ext-apps/app-bridge';
import type { Protocol } from '@modelcontextprotocol/sdk/shared/protocol.js';
import type { Notification, Request, Result } from '@modelcontextprotocol/sdk/types.js';
import {
  MCP_DISPLAY_MODES,
  VIEW_ASSET_SCHEME,
  discoverTask,
  VIEW_EXTENSION_METHODS,
  VIEW_EXTENSIONS,
  permissionWord,
  type Content,
  type DiscoverTask,
  type DisplayMode,
  type HearthscaleHostCapability,
  type ModelContextOptions,
  type ModelContextState,
  type OpenedFile,
  type ViewAppearance,
  type Region,
  type ResourceWrite,
  type ResourceWriteResult,
  type SettingValues,
  type Structured,
  type Uses,
  type ViewExtensionMethod,
  type ViewPermission,
  type ViewPolicy,
  type ViewResourceRead,
  type ViewSize,
} from '@hearthscale/contract';
import { readSlots, readTabName, type SlotHost, type TabName } from '../chat/slots.js';
import { pressOnKey } from '../press.js';
import { useFloatingTips } from '../ShellMenu.js';
import { CloseGlyph, ExpandGlyph, ModalGlyph } from '../shell-icons.js';
import { FrameTransport } from './frameTransport.js';

/** One tool result a view renders, and where it came from. */
export interface ViewTarget {
  app: string;
  view: string;
  session: string;
  call: string;
  arguments: Record<string, unknown>;
  result: ViewResult;
}

/** A view outside any transcript, a view surface that fills a tab or a
 *  modal: its app, the view's id, the tool input it opens with, and its
 *  first tool result: `result` where the window has one, else what the
 *  tool its surface names answers for that input; and the app-relative
 *  address a link opened it on, which it reads as `openai/deepLink`. It
 *  renders no tool result of a conversation. */
export interface TabViewTarget {
  app: string;
  view: string;
  arguments: Record<string, unknown>;
  tool?: string;
  result?: ViewResult;
  path?: string;
}

/** A tool result as a view receives it. */
export interface ViewResult {
  content: Content[];
  structured?: Structured;
  isError: boolean;
}

/** A hosted view as the platform registered it: the instance the host
 *  names it by, the address of its app's package files, the address its
 *  assets' bytes stream from, the path of its app's data folder, the
 *  placements its app
 *  declares for it, its title, what it may reach, its app's `uses`, its
 *  app's settings when the app declares any, and whether a `ui://` view's
 *  server asks for the host's border. */
export interface ViewInstance {
  instance: string;
  assets: string;
  assetBytes: string;
  data: string;
  dataBytes: string;
  sizes: ViewSize[];
  title: string;
  policy: ViewPolicy;
  uses: Uses[];
  settings?: SettingValues;
  prefersBorder?: boolean;
}

/** A view whose extensions a host serves: its instance, its app, the
 *  conversation whose transcript shows it, if any, and its app's `uses`. */
export interface ExtensionView {
  instance: string;
  app: string;
  session?: string;
  uses: Uses[];
}

/** What a view's `sampling/createMessage` asks the model to write on:
 *  the conversation so far, as text, the system prompt, and the most
 *  tokens and the temperature. */
export interface SampleRequest {
  messages: { role: 'user' | 'assistant'; text: string }[];
  system?: string;
  maxTokens: number;
  temperature?: number;
}

/** The message the model wrote, the card it ran on, and why it stopped. */
export interface SampledMessage {
  text: string;
  model: string;
  stop: 'endTurn' | 'maxTokens';
}

/** The extensions of one hosted view, as its host serves them. */
export interface ViewExtensions {
  /** One call whose `uses` entry the view's app names, and that a click
   *  inside the view started where its method needs one; answers the
   *  method's result. */
  call(
    method: ViewExtensionMethod,
    params: Record<string, unknown>,
  ): Promise<Record<string, unknown>>;
  /** One message the model writes for a view whose app names `models`
   *  in `uses`, on its app's chat card. */
  sample(request: SampleRequest): Promise<SampledMessage>;
  /** The files the person picks in the system's dialog, of the kinds
   *  `accept` names, as files the view's app opened; none when the person
   *  cancels. */
  selectFiles(options: { accept?: string[]; multiple: boolean }): Promise<OpenedFile[]>;
  /** Keeps bytes the view hands over as an asset of its conversation,
   *  else of its app; answers the asset's id. */
  upload(file: { name: string; mediaType: string; blob: Blob }): Promise<string>;
  /** Ends the view's completions, terminal streams and notifications. */
  close(): void;
}

/** A message a view asks the host to send: its content blocks, the
 *  conversation it goes to, whether it is sent or left in the composer,
 *  and whether a click inside the view started it. */
export interface ViewMessage {
  content: object[];
  target?: 'active' | 'new';
  send?: boolean;
  activation: boolean;
}

/** A file a view hands over to be saved: its name and its bytes, which
 *  stream into the file the person picks. */
export interface ViewDownload {
  name: string;
  blob: Blob;
}

/** How a host reaches the platform on a view's behalf. */
export interface ViewSource {
  /** The proxy document of one view, on an origin of its app's own,
   *  whose answer carries the view's policy. */
  proxyUrl(app: string, view: string): string;
  resource(app: string, view: string): Promise<string>;
  /** Registers the hosted view. */
  instance(target: ViewTarget | TabViewTarget): Promise<ViewInstance>;
  /** Lets go of the hosted view once its frame is gone. */
  release(instance: string): Promise<void>;
  call(
    instance: string,
    name: string,
    input: Record<string, unknown>,
    activation: { label?: string } | null,
  ): Promise<ViewResult>;
  /** A resource the view reads, through the platform, with the
   *  request's `_meta`. */
  read(instance: string, uri: string, meta?: Record<string, unknown>): Promise<ViewResourceRead>;
  /** Writes a file opened in the view's app. */
  write(instance: string, write: ResourceWrite): Promise<ResourceWriteResult>;
  /** Watches a file opened in the view's app, or stops. */
  subscribe(instance: string, uri: string): Promise<void>;
  unsubscribe(instance: string, uri: string): Promise<void>;
  /** Hears each change of a file the view watches. */
  onResourceUpdated(instance: string, fn: (uri: string) => void): () => void;
  /** Hears the platform end the hosted view: its app, or the app whose
   *  conversation shows it, changed, was updated, switched off or
   *  removed. */
  onEnded(instance: string, fn: () => void): () => void;
  /** Hears each change of an app: its package, its state or its
   *  review. */
  onAppChanged(app: string, fn: () => void): () => void;
  /** The view's context: its blocks become chips of the window, aimed at
   *  one of its slots when the update names one; `activation` is whether
   *  a click inside the view started it. */
  context(
    instance: string,
    update: {
      content: object[];
      structuredContent?: Record<string, unknown>;
      slot?: string;
      activation: boolean;
    },
  ): Promise<{ updateId: string; state: ModelContextState | null }>;
  /** Hears what the view's chips hold each time the person removes one
   *  or a message takes them. */
  onContext(instance: string, fn: (state: ModelContextState | null) => void): () => void;
  /** Hears every value of an app's settings each time one changes. */
  onSettings(app: string, fn: (values: SettingValues) => void): () => void;
  /** The view's message: the conversation it went to, or the text the
   *  composer takes. */
  message(instance: string, message: ViewMessage): Promise<{ session: string } | { draft: string }>;
  /** Text for the composer of the chat that shows the view. */
  draft(text: string): void;
  /** Shows a conversation a view's message started. */
  show(session: string): void;
  /** Saves a file where the person picks; false when the person cancels. */
  download(file: ViewDownload): Promise<boolean>;
  /** Opens a web address or a `hearthscale:` link a view links to; `from`
   *  is the view's app. */
  openLink(url: string, from: string): void;
  /** Opens Settings at the page of the view's app. */
  openSettings(app: string): void;
  /** Opens the Server's window at Explore, at the models of `task`. */
  openExplore(task: DiscoverTask): void;
  /** The address a model's publisher picture loads from, followed by the
   *  Server's id, `/` and the publisher. */
  publishers: string;
  /** Serves the `hearthscale/*` extensions and `openai/files/open` to one
   *  view; `notify` sends the view one notification. */
  extensions(
    view: ExtensionView,
    notify: (method: string, params: Record<string, unknown>) => void,
  ): ViewExtensions;
  /** The look the host wears, which the view wears too. */
  appearance: ViewAppearance;
  /** How the person reads dates and numbers, once the window read it. */
  region: Region | null;
}

const HOST = { name: 'Hearthscale', version: '1' };
const TEARDOWN_MS = 2000;
const MIN_HEIGHT = 48;
const MAX_HEIGHT = 720;

/** The height an inline view takes until it asks for its own. */
const START_HEIGHT = 240;

/** The height an inline view asked for, within the least and the most it
 *  may take. */
function viewHeight(asked: number): number {
  return Math.max(MIN_HEIGHT, Math.min(MAX_HEIGHT, Math.ceil(asked)));
}

/** The place in a view document's head where the platform leaves room
 *  for the host's look. */
const APPEARANCE_MARKER = '<!--hearthscale:appearance-->';

/** The frame takes the keyboard focus only right after the person's own
 *  click or key press in it, so a view cannot take the keys typed into the
 *  shell or another tile. The client turns the policy on with the Blink
 *  feature `BlockingFocusWithoutUserActivation`. */
const NO_FOCUS_THEFT = "focus-without-user-activation 'none'";

/** The host that moves a view that renders a tool result between its
 *  result, a tab of its own and a modal over its tile: where the view is
 *  drawn, the move the view or the person asks for, which answers where
 *  the view is drawn after it, and the app's mark and name, which the
 *  view's bar shows under its result and in its modal. */
export interface DisplayHost {
  mode: DisplayMode;
  request(mode: DisplayMode): DisplayMode;
  head: ReactNode;
}

/** The modal over a view's tile: `open` shows a view surface of the
 *  view's app in it and answers why it cannot, or null; `close`, which
 *  only the view the modal shows has, closes it. */
export interface ModalHost {
  open(surface: string, input: Record<string, unknown>): string | null;
  close?(): void;
}

/** The window of its own a view surface fills outside the main window:
 *  an `overlay` over the person's other programs, or a `popover` at the
 *  tray icon. `fit` takes the size the view reports, which the window
 *  takes within its limits; `close` closes the window when the view asks
 *  to be torn down. */
export interface WindowHost {
  kind: 'overlay' | 'popover';
  fit(size: { width?: number; height?: number }): void;
  close(): void;
}

/** The most a view's saved state may take, as JSON text. */
export const WIDGET_STATE_MAX = 64 * 1024;

/** The most bytes a file a view hands over as text or in base64 holds; a
 *  larger one goes as a `Blob`, which streams. */
const INLINE_FILE_BYTES = 64 * 1024 * 1024;

/** Where a view's saved state is kept: the value it saved last, which a
 *  view loaded again starts with, and the keeping of a new one. */
export interface WidgetStateHost {
  value: unknown;
  save(state: unknown): void;
}

/** The bridge as the SDK's `Protocol` it extends: the bridge's
 *  declaration names that base by a path a `NodeNext` build cannot
 *  resolve, so its own type lacks the base's members. */
const protocolOf = (bridge: AppBridge) =>
  bridge as unknown as Protocol<Request, Notification, Result>;

/** What the SDK carries to a view as its host context. */
type HostContext = Parameters<AppBridge['setHostContext']>[0];

/** The SDK's standard style variables, each read from the design token
 *  the host wears in its place. */
const STYLE_TOKENS: Record<string, string> = {
  '--color-background-primary': '--win',
  '--color-background-secondary': '--card',
  '--color-background-tertiary': '--bg',
  '--color-background-inverse': '--text',
  '--color-background-ghost': '--hov',
  '--color-text-primary': '--text',
  '--color-text-secondary': '--mut',
  '--color-text-tertiary': '--dim',
  '--color-text-inverse': '--win',
  '--color-text-info': '--info',
  '--color-text-danger': '--bad',
  '--color-text-success': '--ok',
  '--color-text-warning': '--warn',
  '--color-border-primary': '--cardb',
  '--color-border-secondary': '--sline',
  '--color-border-tertiary': '--line',
  '--color-border-info': '--info',
  '--color-border-danger': '--bad',
  '--color-border-success': '--ok',
  '--color-border-warning': '--warn',
  '--font-sans': '--font-app',
  '--font-mono': '--font-mono',
  '--font-weight-medium': '--fw-med',
  '--font-weight-semibold': '--fw-semi',
  '--font-weight-bold': '--fw-strong',
  '--font-text-xs-size': '--fs-cap',
  '--font-text-sm-size': '--fs-sm',
  '--font-text-md-size': '--fs-body',
  '--font-text-lg-size': '--fs-md',
  '--font-heading-sm-size': '--fs-lead',
  '--font-heading-md-size': '--fs-title',
  '--font-heading-lg-size': '--fs-page',
  '--font-text-md-line-height': '--lh-body',
  '--border-radius-xs': '--r-sm',
  '--border-radius-sm': '--r-ctl',
  '--border-radius-md': '--r-ctl',
  '--border-radius-lg': '--r-card',
  '--border-radius-xl': '--r-tile',
  '--border-width-regular': '--bw',
  '--shadow-sm': '--shadow-raise',
  '--shadow-md': '--shadow-pop',
  '--shadow-lg': '--shadow-modal',
};

/** An appearance's layers, faces and font stacks as one sheet for a view
 *  document built on the design system. */
function appearanceSheet(a: ViewAppearance): string {
  const stacks = [
    a.fontApp && `--font-app: ${a.fontApp};`,
    a.fontMono && `--font-mono: ${a.fontMono};`,
  ].filter(Boolean);
  const sheet = `@layer hs.theme { ${a.theme} } @layer hs.colourway { ${a.colourway} } ${a.fontFaces}${
    stacks.length ? ` html.hs-view { ${stacks.join(' ')} }` : ''
  }`;
  return sheet.replace(/<\/style/gi, '<\\/style');
}

/** The view's document wearing the host's look on its first paint. */
function dressed(html: string, a: ViewAppearance): string {
  return html
    .replace(/<html\b/, () => `<html data-theme="${a.scheme}" style="color-scheme: ${a.scheme}"`)
    .replace(APPEARANCE_MARKER, () => `<style id="hs-appearance">${appearanceSheet(a)}</style>`);
}

/** What the view follows besides the look: the address of its package's
 *  files, the address its assets' bytes stream from, the path of its app's
 *  data folder, whether it is a surface that
 *  fills a tab or a window of its own, where a result's view
 *  is drawn and whether it may move,
 *  the size of its frame once laid out, what its chips hold, its app's
 *  settings, the state it saved before it loaded, and the address a link
 *  opened it on. */
interface ViewState {
  assets: string;
  assetBytes: string;
  data: string;
  dataBytes: string;
  publishers: string;
  tab: boolean;
  windowed: boolean;
  mode: DisplayMode;
  movable: boolean;
  size: FrameSize | null;
  modelContext: ModelContextState | null;
  settings: SettingValues | undefined;
  widgetState: unknown;
  deepLink: string | undefined;
}

/** The width and height of a view's frame, in whole pixels. */
interface FrameSize {
  width: number;
  height: number;
}

/** The size of the container a view is drawn in, as MCP Apps names it: a
 *  result's view under its call takes the height it asks for, up to the
 *  most an inline view may take; a view in a tab or a modal fills its
 *  frame. */
function containerOf(state: ViewState, size: FrameSize): HostContext['containerDimensions'] {
  return !state.tab && state.mode === 'inline'
    ? { width: size.width, maxHeight: MAX_HEIGHT }
    : size;
}

/** What the view starts with and follows: the scheme, its placement, the
 *  size of its container, the standard variables and faces, the person's
 *  locale and time zone, the whole look for the document's own script,
 *  what its chips hold, its app's settings, its saved state, and the
 *  address a link opened it on. */
function hostContext(
  a: ViewAppearance,
  region: Region | null,
  element: Element,
  state: ViewState,
): HostContext {
  const computed = (element.ownerDocument.defaultView ?? window).getComputedStyle(element);
  const variables: Record<string, string> = {};
  for (const [key, token] of Object.entries(STYLE_TOKENS)) {
    const value = computed.getPropertyValue(token).trim();
    if (value) variables[key] = value;
  }
  return {
    theme: a.scheme,
    displayMode: state.windowed ? 'pip' : state.tab ? 'fullscreen' : MCP_DISPLAY_MODES[state.mode],
    availableDisplayModes: state.windowed
      ? ['pip']
      : state.tab
        ? ['fullscreen']
        : state.movable
          ? ['inline', 'fullscreen']
          : ['inline'],
    ...(state.size && { containerDimensions: containerOf(state, state.size) }),
    styles: { variables, css: { fonts: a.fontFaces } },
    ...(region && { locale: region.locale, timeZone: region.timeZone }),
    'hearthscale/appearance': appearanceSheet(a),
    'hearthscale/assets': { url: state.assets },
    'hearthscale/assetBytes': { url: state.assetBytes },
    'hearthscale/data': { path: state.data },
    'hearthscale/dataBytes': { url: state.dataBytes },
    'hearthscale/publishers': { url: state.publishers },
    'openai/modelContext': state.modelContext,
    ...(state.settings && { 'hearthscale/settings': state.settings }),
    'hearthscale/widgetState': state.widgetState,
    ...(state.deepLink !== undefined && { 'openai/deepLink': { url: state.deepLink } }),
  };
}

/** The SDK's content blocks for a result's parts. */
function mcpContent(content: Content[]) {
  return content.map((part) => {
    switch (part.kind) {
      case 'text':
        return { type: 'text' as const, text: part.text };
      case 'asset':
        return {
          type: 'resource_link' as const,
          uri: `${VIEW_ASSET_SCHEME}${part.asset}`,
          name: part.name ?? part.asset,
          mimeType: part.mediaType,
        };
      case 'resource_link':
        return { type: 'resource_link' as const, uri: part.uri, name: part.name ?? part.uri };
    }
  });
}

/** A result as the SDK's tool result: its content blocks, and its
 *  structured object as its structured content. */
function mcpResult(result: ViewResult) {
  return {
    content: mcpContent(result.content),
    isError: result.isError,
    ...(result.structured && { structuredContent: result.structured }),
  };
}

const words = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** The SDK's names of the device capabilities a manifest declares by a
 *  word. */
const SDK_PERMISSIONS: Record<
  Extract<ViewPermission, string>,
  'camera' | 'microphone' | 'geolocation' | 'clipboardWrite'
> = {
  camera: 'camera',
  microphone: 'microphone',
  geolocation: 'geolocation',
  'clipboard-write': 'clipboardWrite',
};

/** The Permissions Policy feature through which a view opens each family
 *  of devices. */
const DEVICE_FEATURES: Record<string, string> = {
  'device.hid': 'hid',
  'device.usb': 'usb',
  'device.serial': 'serial',
  'device.bluetooth': 'bluetooth',
  'device.midi': 'midi',
};

/** A policy's device capabilities as the SDK names them. */
function sdkPermissions(policy: ViewPolicy) {
  return Object.fromEntries(
    policy.permissions.flatMap((p) => (typeof p === 'string' ? [[SDK_PERMISSIONS[p], {}]] : [])),
  );
}

/** The Permissions Policy features of a policy's families of devices. */
function deviceFeatures(policy: ViewPolicy): string[] {
  return policy.permissions.flatMap((p) => {
    const feature = typeof p === 'string' ? undefined : DEVICE_FEATURES[permissionWord(p)];
    return feature ? [feature] : [];
  });
}

/** The Permissions Policy features a view's frame allows: each capability
 *  by its own name and each family of devices by its feature. */
function frameFeatures(policy: ViewPolicy): string[] {
  return [
    ...policy.permissions.filter(
      (p): p is Extract<ViewPermission, string> => typeof p === 'string',
    ),
    ...deviceFeatures(policy),
  ];
}

/** Whether the proxy reported that a click inside the view started a
 *  request. */
function clicked(meta: unknown): boolean {
  return (
    typeof meta === 'object' &&
    meta !== null &&
    (meta as Record<string, unknown>)['hearthscale/activation'] === true
  );
}

/** A view's completion or job with the priority its start gives it:
 *  interactive when a press or a key inside the view started it. */
function ranked(
  method: ViewExtensionMethod,
  params: Record<string, unknown>,
  activation: boolean,
): Record<string, unknown> {
  return method === 'hearthscale/models/complete' || method === 'hearthscale/jobs/submit'
    ? { ...params, priority: activation ? 'interactive' : 'batch' }
    : params;
}

/** Whether an extension call runs only on a click inside the view: one
 *  that sends the person's words, deletes what cannot come back, opens
 *  something on the person's screen, puts the app in a room, reads Hugging
 *  Face through a Server's Discover, or installs a model. */
function needsClick(method: ViewExtensionMethod, params: Record<string, unknown>): boolean {
  switch (method) {
    case 'hearthscale/sessions/create':
      return params.message !== undefined;
    case 'hearthscale/sessions/send':
    case 'hearthscale/sessions/delete':
    case 'hearthscale/sessions/projects/delete':
    case 'hearthscale/roots/request':
    case 'hearthscale/surfaces/open':
    case 'openai/files/open':
    case 'hearthscale/peers/create':
    case 'hearthscale/peers/join':
    case 'hearthscale/models/discover':
    case 'hearthscale/models/repository':
    case 'hearthscale/models/install':
      return true;
    default:
      return false;
  }
}

/** The file one embedded resource of `ui/download-file` holds, named by
 *  the last part of its address: its `blob` a `Blob`, or as MCP Apps
 *  writes it, its text or its bytes in base64, each up to
 *  `INLINE_FILE_BYTES`. */
function downloadOf(content: unknown): ViewDownload {
  const resource =
    typeof content === 'object' &&
    content !== null &&
    (content as { type?: unknown }).type === 'resource'
      ? (
          content as {
            resource?: { uri?: unknown; mimeType?: unknown; text?: unknown; blob?: unknown };
          }
        ).resource
      : undefined;
  if (!resource || typeof resource.uri !== 'string')
    throw new Error('the host saves only the bytes a view hands it, as an embedded resource');
  const name = decodeURIComponent(resource.uri.split(/[/\\]/).pop() ?? '') || 'download';
  const type = typeof resource.mimeType === 'string' ? resource.mimeType : '';
  if (resource.blob instanceof Blob) return { name, blob: resource.blob };
  const inline = typeof resource.text === 'string' ? resource.text : resource.blob;
  if (typeof inline !== 'string')
    throw new Error('an embedded resource holds its text or its blob');
  const bytes = typeof resource.text === 'string' ? inline.length : (inline.length / 4) * 3;
  if (bytes > INLINE_FILE_BYTES)
    throw new Error(
      `a file handed over as text or in base64 holds at most ${INLINE_FILE_BYTES / 1024 / 1024} MiB; a larger one goes as a Blob`,
    );
  if (typeof resource.text === 'string') return { name, blob: new Blob([inline], { type }) };
  return {
    name,
    blob: new Blob([Uint8Array.from(atob(inline), (c) => c.charCodeAt(0))], { type }),
  };
}

/**
 * The trusted host of one MCP Apps view: a sandboxed proxy iframe on its
 * app's own origin, the `AppBridge` speaking the SDK's protocol over
 * `postMessage`, and the host's answers to what the view asks, each one
 * through the source the shell fills. The view sees the tool's input and
 * result, the tools of its app that its views may call, the resources the
 * platform lets it read, and what its chips hold; it pushes context, sends
 * or drafts a message, saves a file, opens an `https:` page, a
 * `hearthscale:` link or its app's page in Settings, names its tab, and
 * calls the extensions its app names in `uses`. A call
 * that changes something or reaches out, a message that is sent, a file
 * that is saved, a `hearthscale:` link, Settings and an extension call
 * that sends, deletes, opens, reads Hugging Face or installs a model need
 * a click inside the view, which the proxy reports from its own user
 * activation.
 * A view that renders a result shows the host's bar over it under its
 * result and in a modal; the view and the
 * bar's presses ask its display host to move it into a tab of its own or
 * a modal over its tile and back, and the host moves this same frame,
 * never a copy, which fills the tab or the modal's plate. A view surface
 * that fills a tab renders no result and fills its box. A view surface in
 * a window of its own, an overlay or a popover, gives that window the size
 * it reports and closes it when it asks to be torn down.
 * The view wears the host's look from its first paint and follows each
 * change. When the platform ends the view, as its app changes, the view
 * loads again in its place, and a view that failed loads again once its
 * app changes. A form in the view submits and goes nowhere: the frame
 * allows forms, and the view's policy, `form-action 'none'`, sends none.
 * A document the view loads in its own place, as its own reload does,
 * connects as a new one: what the one before started ends, and it starts
 * with no slots, uncovered, with the tool's input and result and the
 * state the view saved last.
 * @category Chat
 */
export function ViewFrame({
  target,
  source,
  slots,
  widgetState,
  display,
  modal,
  naming,
  ownWindow,
}: {
  target: ViewTarget | TabViewTarget;
  source: ViewSource;
  /** The host of the slots the view reserves; a view in a transcript
   *  reserves none. */
  slots?: SlotHost;
  /** Where the view's saved state is kept; without it the view saves
   *  none. */
  widgetState?: WidgetStateHost;
  /** What moves a result's view into a tab of its own and back; without
   *  it the view stays under its result. */
  display?: DisplayHost;
  /** The modal over the view's tile; without it the view opens none. */
  modal?: ModalHost;
  /** Names the tab the view shows in, or will show in; without it the
   *  view names none. */
  naming?: (change: TabName) => void;
  /** The window of its own the view surface fills, an overlay or a
   *  popover; without it the view fills its box in the main window. */
  ownWindow?: WindowHost;
}) {
  /** The tool result the view renders; null for a view that fills a tab. */
  const rendered = 'call' in target ? target : null;
  /** The view surface; null for a view that renders a tool result. */
  const surface = 'call' in target ? null : target;
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const bridgeRef = useRef<AppBridge | null>(null);
  const [height, setHeight] = useState(START_HEIGHT);
  const [failure, setFailure] = useState<string | null>(null);
  const [minted, setMinted] = useState<ViewInstance | null>(null);
  const [modelContext, setModelContext] = useState<ModelContextState | null>(null);
  const [settings, setSettings] = useState<SettingValues | undefined>(undefined);
  /** The size of the view's frame, which the view reads as its
   *  container's. */
  const [size, setSize] = useState<FrameSize | null>(null);
  /** Where a result's view is drawn now. */
  const mode: DisplayMode = display?.mode ?? 'inline';
  const latest = useRef({ source, mode, slots, widgetState, display, modal, naming, ownWindow });
  latest.current = { source, mode, slots, widgetState, display, modal, naming, ownWindow };
  /** The state the view saved before this document loaded. */
  const started = useRef<unknown>(null);
  /** The host context the view was given last. */
  const given = useRef<HostContext | null>(null);
  /** How many times the view was registered again: the platform ended it,
   *  or its app changed while it showed a failure. */
  const [renewals, setRenewals] = useState(0);

  // The view is registered before its frame loads: its title names the
  // frame, and what it may reach is in the capabilities it starts with.
  // It is released once the frame is gone.
  useEffect(() => {
    let gone = false;
    setMinted(null);
    setFailure(null);
    const minting = latest.current.source.instance(target);
    minting.then(
      (answer) => {
        if (gone) return;
        setMinted(answer);
        setSettings(answer.settings);
      },
      (e: unknown) => {
        if (!gone) setFailure(words(e));
      },
    );
    return () => {
      gone = true;
      void minting
        .then((answer) => latest.current.source.release(answer.instance))
        .catch(() => undefined);
    };
  }, [rendered?.session, rendered?.call, target.app, target.view, renewals]);

  // A view the platform ended loads again in its place, and one that
  // failed loads again once its app changes.
  useEffect(() => {
    if (!minted) return;
    return latest.current.source.onEnded(minted.instance, () => setRenewals((n) => n + 1));
  }, [minted]);
  useEffect(() => {
    if (!failure) return;
    return latest.current.source.onAppChanged(target.app, () => setRenewals((n) => n + 1));
  }, [failure, target.app]);

  /** Whether a result's view may move out from under its result, into a
   *  tab or a modal. */
  const movable =
    rendered !== null && display !== undefined && minted?.sizes.includes('fullscreen') === true;

  useEffect(() => {
    const frame = frameRef.current;
    if (!minted || !frame?.contentWindow) return;
    let disposed = false;
    /** The `chat` and `composer` slots the view reserves now, which its
     *  context may aim at. */
    let talking: string[] = [];
    const { instance, policy, uses } = minted;
    const permissions = sdkPermissions(policy);
    started.current = latest.current.widgetState?.value ?? null;
    const hearthscale: HearthscaleHostCapability = {
      extensions: VIEW_EXTENSIONS.filter((extension) => uses.includes(extension)),
    };
    const blocks = {
      text: {},
      image: {},
      audio: {},
      resource: {},
      resourceLink: {},
    };
    const first = hostContext(
      latest.current.source.appearance,
      latest.current.source.region,
      frame,
      {
        assets: minted.assets,
        assetBytes: minted.assetBytes,
        data: minted.data,
        dataBytes: minted.dataBytes,
        publishers: latest.current.source.publishers,
        tab: rendered === null,
        windowed: latest.current.ownWindow !== undefined,
        mode: latest.current.mode,
        movable,
        size: null,
        modelContext: null,
        settings: minted.settings,
        widgetState: started.current,
        deepLink: surface?.path,
      },
    );
    given.current = first;
    const bridge = new AppBridge(
      null,
      HOST,
      {
        openLinks: {},
        downloadFile: {},
        message: blocks,
        updateModelContext: { ...blocks, structuredContent: {} },
        serverTools: { listChanged: false },
        serverResources: {},
        ...(uses.includes('models') && { sampling: {} }),
        sandbox: {
          csp: {
            connectDomains: policy.connectDomains,
            resourceDomains: policy.resourceDomains,
            frameDomains: policy.frameDomains,
          },
          permissions,
        },
        experimental: {
          'openai/modelContext': {},
          'openai/message': {},
          'openai/resource': {},
          ...(uses.includes('files.open') && { 'openai/files': {} }),
          hearthscale,
        },
      },
      { hostContext: first },
    );
    bridgeRef.current = bridge;
    const serve = () =>
      latest.current.source.extensions(
        {
          instance,
          app: target.app,
          ...(rendered && { session: rendered.session }),
          uses,
        },
        (method, params) => {
          if (!disposed) {
            void protocolOf(bridge)
              .notification({ method, params })
              .catch(() => undefined);
          }
        },
      );
    let served = serve();
    /** The opened files the view's document watches. */
    const watched = new Set<string>();
    /** The documents that started in the frame. */
    let documents = 0;
    // A document after the first, such as the view's own reload, starts
    // as a view loaded again does: what the one before started ends, and
    // it reads the state the view saved last.
    const renew = () => {
      documents += 1;
      if (documents === 1) return;
      served.close();
      served = serve();
      for (const uri of watched) {
        void latest.current.source.unsubscribe(instance, uri).catch(() => undefined);
      }
      watched.clear();
      started.current = latest.current.widgetState?.value ?? null;
      if (given.current) {
        given.current = { ...given.current, 'hearthscale/widgetState': started.current };
        bridge.setHostContext(given.current);
      }
    };
    bridge.onsandboxready = () => {
      void (async () => {
        try {
          const html = await latest.current.source.resource(target.app, target.view);
          if (disposed) return;
          // The proxy, which is Hearthscale's own, also lets the view's
          // document open the families of devices its app declares.
          const ready: Parameters<typeof bridge.sendSandboxResourceReady>[0] & {
            'hearthscale/devices': string[];
          } = {
            html: dressed(html, latest.current.source.appearance),
            permissions,
            'hearthscale/devices': deviceFeatures(policy),
          };
          await bridge.sendSandboxResourceReady(ready);
        } catch (e) {
          setFailure(words(e));
        }
      })();
    };
    /** What the tool a view surface names answers for its input, or why
     *  it failed. */
    const opening = (tool: string): Promise<ViewResult> =>
      latest.current.source.call(instance, tool, target.arguments, null).catch((e: unknown) => ({
        content: [{ kind: 'text', text: words(e) }],
        isError: true,
      }));
    bridge.oninitialized = () => {
      if (disposed) return;
      talking = [];
      latest.current.slots?.place([], false);
      latest.current.slots?.cover(false);
      latest.current.slots?.started(instance);
      void (async () => {
        await bridge.sendToolInput({ arguments: target.arguments });
        if (rendered) await bridge.sendToolResult(mcpResult(rendered.result));
        else if (surface?.result) await bridge.sendToolResult(mcpResult(surface.result));
        else if (surface?.tool) {
          const first = await opening(surface.tool);
          if (!disposed) await bridge.sendToolResult(mcpResult(first));
        }
      })();
    };
    if (uses.includes('models')) {
      bridge.oncreatesamplingmessage = async (params) => {
        if (params.tools?.length) throw new Error('the host samples no tool calls');
        const textOf = (content: unknown): string => {
          const blocks = Array.isArray(content) ? content : [content];
          return blocks
            .map((block: { type?: unknown; text?: unknown }) => {
              if (block.type !== 'text' || typeof block.text !== 'string')
                throw new Error('a sampled message holds text only');
              return block.text;
            })
            .join('');
        };
        const answer = await served.sample({
          messages: params.messages.map((m) => ({ role: m.role, text: textOf(m.content) })),
          ...(params.systemPrompt && { system: params.systemPrompt }),
          maxTokens: params.maxTokens,
          ...(params.temperature !== undefined && { temperature: params.temperature }),
        });
        return {
          role: 'assistant',
          content: { type: 'text', text: answer.text },
          model: answer.model,
          stopReason: answer.stop,
        };
      };
    }
    bridge.onsizechange = (params) => {
      latest.current.ownWindow?.fit(params);
      if (typeof params.height === 'number' && rendered && latest.current.mode === 'inline') {
        setHeight(viewHeight(params.height));
      }
    };
    bridge.onrequestteardown = () => {
      if (!disposed) latest.current.ownWindow?.close();
    };
    bridge.oncalltool = async (params) => {
      // The proxy states whether a click inside the view started the call;
      // the label is the view's own words for the control it drew.
      const meta = params._meta as Record<string, unknown> | undefined;
      const label = meta?.['hearthscale/label'];
      const activation = clicked(meta) ? (typeof label === 'string' ? { label } : {}) : null;
      const answer = await latest.current.source.call(
        instance,
        params.name,
        (params.arguments ?? {}) as Record<string, unknown>,
        activation,
      );
      return mcpResult(answer);
    };
    bridge.onreadresource = (params, extra) =>
      latest.current.source.read(
        instance,
        params.uri,
        extra._meta as Record<string, unknown> | undefined,
      );
    // Every request the SDK has no handler of its own for: a saved file,
    // whose embedded resource may hold a `Blob` the SDK's schema does not
    // take, the slots, the focus and the name of the tab, modals, Settings,
    // picked and uploaded files, saved state, the watches and writes of
    // resources, the tab's web page and the `hearthscale/*` extensions.
    protocolOf(bridge).fallbackRequestHandler = async (request) => {
      const params = (request.params ?? {}) as Record<string, unknown>;
      const { source: live } = latest.current;
      switch (request.method) {
        case 'ui/download-file': {
          if (!clicked(params._meta)) throw new Error('a file is saved on a click inside the view');
          if (!Array.isArray(params.contents)) throw new Error('contents lists the files to save');
          for (const content of params.contents) {
            if (!(await live.download(downloadOf(content)))) return { isError: true };
          }
          return { isError: false };
        }
        case 'hearthscale/ui/slots': {
          if (!latest.current.slots) throw new Error('only a view that fills a tab reserves slots');
          const reserved = readSlots(params);
          if (typeof reserved === 'string') throw new Error(reserved);
          talking = reserved
            .filter((slot) => slot.kind === 'chat' || slot.kind === 'composer')
            .map((slot) => slot.id);
          latest.current.slots.place(reserved, params.animate === true);
          return {};
        }
        case 'hearthscale/ui/cover':
          if (!latest.current.slots) throw new Error('only a view that fills a tab covers slots');
          if (typeof params.covered !== 'boolean') throw new Error('covered is true or false');
          latest.current.slots.cover(params.covered);
          return {};
        case 'hearthscale/ui/focus-slot':
          if (typeof params.id !== 'string') throw new Error('id names the slot');
          if (!clicked(params._meta))
            throw new Error('the focus moves right after a click or key press in the view');
          latest.current.slots?.focus(params.id);
          return {};
        case 'hearthscale/ui/set-tab': {
          const { naming } = latest.current;
          if (!naming) throw new Error('this view has no tab to name');
          const named = readTabName(params);
          if (typeof named === 'string') throw new Error(named);
          naming(named);
          return {};
        }
        case 'hearthscale/ui/open-modal': {
          const host = latest.current.modal;
          if (!host) throw new Error('this view opens no modal');
          if (!clicked(params._meta)) throw new Error('a modal opens on a click inside the view');
          const input = params.input ?? {};
          if (
            typeof params.surface !== 'string' ||
            typeof input !== 'object' ||
            input === null ||
            Array.isArray(input)
          )
            throw new Error('the body is { surface, input? } with an object for input');
          const refused = host.open(params.surface, input as Record<string, unknown>);
          if (refused) throw new Error(refused);
          return {};
        }
        case 'hearthscale/ui/close-modal':
          if (!latest.current.modal?.close) throw new Error('this view is in no modal');
          latest.current.modal.close();
          return {};
        case 'hearthscale/ui/open-settings': {
          const { _meta: meta, ...named } = params;
          if (Object.keys(named).length > 0)
            throw new Error("the request takes no params: Settings opens at the view's own app");
          if (!clicked(meta)) throw new Error('Settings opens on a click inside the view');
          live.openSettings(target.app);
          return {};
        }
        case 'hearthscale/ui/open-explore': {
          if (!clicked(params._meta)) throw new Error('Explore opens on a click inside the view');
          const task = typeof params.kind === 'string' ? discoverTask(params.kind) : null;
          if (!task) throw new Error('no Explore task lists models of this kind');
          live.openExplore(task);
          return {};
        }
        case 'hearthscale/ui/select-files': {
          if (!clicked(params._meta))
            throw new Error('the picker opens on a click inside the view');
          const accept = params.accept;
          if (
            accept !== undefined &&
            (!Array.isArray(accept) || !accept.every((a) => typeof a === 'string'))
          )
            throw new Error('accept is a list of extensions and media types');
          return {
            files: await served.selectFiles({
              ...(accept && { accept: accept as string[] }),
              multiple: params.multiple === true,
            }),
          };
        }
        case 'hearthscale/ui/upload-file': {
          const { name, mediaType, blob } = params;
          if (typeof name !== 'string' || typeof mediaType !== 'string' || !(blob instanceof Blob))
            throw new Error('the body is { name, mediaType, blob }, blob a Blob');
          return { asset: await served.upload({ name, mediaType, blob }) };
        }
        case 'hearthscale/ui/set-widget-state': {
          const keep = latest.current.widgetState;
          if (!keep) throw new Error('this host keeps no state for the view');
          const text = JSON.stringify(params.state ?? null);
          if (text.length > WIDGET_STATE_MAX) {
            throw new Error(`a view's state takes at most ${WIDGET_STATE_MAX} characters as JSON`);
          }
          keep.save(JSON.parse(text));
          return {};
        }
        case 'resources/subscribe':
        case 'resources/unsubscribe': {
          if (typeof params.uri !== 'string') throw new Error('a watch names a resource');
          const subscribe = request.method === 'resources/subscribe';
          await (subscribe ? live.subscribe : live.unsubscribe)(instance, params.uri);
          if (subscribe) watched.add(params.uri);
          else watched.delete(params.uri);
          return {};
        }
        case 'openai/resources/write':
          return live.write(instance, params as unknown as ResourceWrite);
      }
      if (request.method.startsWith('hearthscale/web/')) {
        if (!latest.current.slots) throw new Error('only a view that fills a tab has a web page');
        const { _meta: meta, ...rest } = params;
        return latest.current.slots.web(request.method, rest, clicked(meta));
      }
      // An extension answers a view whose app names its entry in `uses`,
      // where it has one; the proxy reports whether a click inside the
      // view started it.
      if (Object.hasOwn(VIEW_EXTENSION_METHODS, request.method)) {
        const method = request.method as ViewExtensionMethod;
        const entry = VIEW_EXTENSION_METHODS[method];
        if (entry !== null && !uses.includes(entry)) {
          throw new Error(`the app does not name "${entry}" in "uses"`);
        }
        const { _meta: meta, ...rest } = params;
        if (needsClick(method, rest) && !clicked(meta)) {
          throw new Error(`${method} runs only on a click inside the view`);
        }
        return served.call(method, ranked(method, rest, clicked(meta)));
      }
      throw new Error(`the host answers no ${request.method}`);
    };
    bridge.onupdatemodelcontext = async (params, extra) => {
      const options = (extra._meta?.['hearthscale/modelContext'] ?? {}) as ModelContextOptions;
      if (options.slot !== undefined && !talking.includes(options.slot as string)) {
        throw new Error(
          `the view reserves no chat or composer slot "${String(options.slot)}" to aim its context at`,
        );
      }
      const answer = await latest.current.source.context(instance, {
        content: (params.content ?? []) as object[],
        ...(params.structuredContent && { structuredContent: params.structuredContent }),
        ...(options.slot !== undefined && { slot: options.slot }),
        activation: clicked(extra._meta),
      });
      if (!disposed) setModelContext(answer.state);
      return { _meta: { 'openai/modelContext': { updateId: answer.updateId } } };
    };
    // The SDK's schema of `ui/message` keeps no `_meta`; the request's own
    // `_meta` reaches the handler as `extra._meta`.
    bridge.onmessage = async (params, extra) => {
      const meta = extra._meta as Record<string, unknown> | undefined;
      const options = (meta?.['openai/message'] ?? {}) as { target?: unknown; send?: unknown };
      const newOne = options.target === 'new';
      const message: ViewMessage = {
        content: params.content as object[],
        ...(newOne && { target: 'new' as const }),
        ...(options.send === false && { send: false }),
        activation: clicked(meta),
      };
      if (surface) {
        if (!latest.current.slots) throw new Error('this view sends no message');
        await latest.current.slots.message(instance, message);
        return { isError: false };
      }
      const answer = await latest.current.source.message(instance, message);
      if ('draft' in answer) {
        if (answer.draft) latest.current.source.draft(answer.draft);
      } else if (newOne) latest.current.source.show(answer.session);
      return { isError: false };
    };
    // On a click inside the view, an `https:` page opens in the person's
    // browser and a `hearthscale:` link opens what it names in the window.
    bridge.onopenlink = async (params, extra) => {
      if (!/^(hearthscale:|https:\/\/)/i.test(params.url))
        throw new Error('only an https: or a hearthscale: link opens');
      if (!clicked(extra._meta)) throw new Error('a link opens on a click inside the view');
      latest.current.source.openLink(params.url, target.app);
      return { isError: false };
    };
    // A result's view moves between its result and a tab of its own; a
    // mode it cannot take answers the mode it is in.
    // `fullscreen` moves a view under its result into a tab of its own and
    // keeps one in a tab or a modal where it is; `inline` brings it back
    // under its result.
    bridge.onrequestdisplaymode = async (params) => {
      if (!rendered) return { mode: latest.current.ownWindow ? 'pip' : 'fullscreen' };
      const { display: host, mode: now } = latest.current;
      const want =
        params.mode === 'inline'
          ? 'inline'
          : params.mode === 'fullscreen' && minted.sizes.includes('fullscreen')
            ? now === 'inline'
              ? 'tab'
              : now
            : null;
      if (!host || !want) return { mode: MCP_DISPLAY_MODES[now] };
      return { mode: MCP_DISPLAY_MODES[host.request(want)] };
    };
    const unhearContext = latest.current.source.onContext(instance, (state) => {
      if (!disposed) setModelContext(state);
    });
    const unhearResources = latest.current.source.onResourceUpdated(instance, (uri) => {
      if (!disposed) {
        void protocolOf(bridge)
          .notification({ method: 'notifications/resources/updated', params: { uri } })
          .catch(() => undefined);
      }
    });
    const unhearSettings = minted.settings
      ? latest.current.source.onSettings(target.app, (values) => {
          if (!disposed) setSettings(values);
        })
      : () => {};
    const unhearSlots =
      latest.current.slots?.listen((note) => {
        if (disposed) return;
        // A key the view takes from its page gives the view the keyboard,
        // as a press inside the view does.
        if (note.method === 'hearthscale/web/key') frame.focus();
        void protocolOf(bridge)
          .notification(note)
          .catch(() => undefined);
      }) ?? (() => {});
    const transport = new FrameTransport(
      frame.contentWindow,
      frame.ownerDocument.defaultView ?? window,
      (message) => {
        if ('method' in message && 'id' in message && message.method === 'ui/initialize') renew();
      },
    );
    void bridge.connect(transport).catch((e: unknown) => setFailure(words(e)));
    return () => {
      disposed = true;
      served.close();
      unhearContext();
      unhearResources();
      unhearSettings();
      unhearSlots();
      latest.current.slots?.place([], false);
      latest.current.slots?.cover(false);
      bridgeRef.current = null;
      const done = bridge.teardownResource({}).catch(() => undefined);
      void Promise.race([done, new Promise((r) => setTimeout(r, TEARDOWN_MS))]).finally(() =>
        transport.close().catch(() => undefined),
      );
    };
  }, [minted]);

  // The frame's size follows its box: its tile, its modal, or the width of
  // the transcript and the height the view asked for.
  useEffect(() => {
    const frame = frameRef.current;
    if (!minted || !frame) return;
    // The frame's own window observes it, which runs its rendering also
    // while the main window is out of sight.
    const Observer = (frame.ownerDocument.defaultView ?? window).ResizeObserver;
    const observer = new Observer(() => {
      const width = Math.round(frame.clientWidth);
      const height = Math.round(frame.clientHeight);
      setSize((was) => (was?.width === width && was.height === height ? was : { width, height }));
    });
    observer.observe(frame);
    return () => observer.disconnect();
  }, [minted]);

  // A change of look, of region, of placement, of the frame's size, of the
  // chips or of the settings reaches the running view.
  useEffect(() => {
    const frame = frameRef.current;
    if (!minted || !frame) return;
    const bridge = bridgeRef.current;
    if (!bridge) return;
    given.current = hostContext(source.appearance, source.region, frame, {
      assets: minted.assets,
      assetBytes: minted.assetBytes,
      data: minted.data,
      dataBytes: minted.dataBytes,
      publishers: source.publishers,
      tab: rendered === null,
      windowed: ownWindow !== undefined,
      mode,
      movable,
      size,
      modelContext,
      settings,
      widgetState: started.current,
      deepLink: surface?.path,
    });
    bridge.setHostContext(given.current);
  }, [
    source.appearance,
    source.region,
    mode,
    movable,
    size,
    modelContext,
    settings,
    minted,
    surface?.path,
  ]);

  return (
    <>
      {rendered && display && mode !== 'tab' && (
        <ViewBar head={display.head} mode={mode} movable={movable} request={display.request} />
      )}
      <div
        className="hs-view-frame"
        data-mode={rendered ? mode : (ownWindow?.kind ?? 'tab')}
        data-border={minted?.prefersBorder === false ? 'false' : undefined}
        style={rendered && mode === 'inline' ? { height } : undefined}
      >
        {failure ? (
          <div className="hs-view-failure">{failure}</div>
        ) : (
          minted && (
            <div className="hs-view-sheet">
              <iframe
                key={minted.instance}
                ref={frameRef}
                className="hs-view-iframe"
                src={source.proxyUrl(target.app, target.view)}
                sandbox="allow-scripts allow-same-origin allow-forms"
                allow={[NO_FOCUS_THEFT, ...frameFeatures(minted.policy)].join('; ')}
                title={minted.title}
                aria-label={minted.title}
              />
            </div>
          )
        )}
      </div>
    </>
  );
}

/** A press of a view's bar, its name in a tooltip. */
function BarPress({
  label,
  onPress,
  children,
}: {
  label: string;
  onPress: () => void;
  children: ReactNode;
}) {
  const { hover, tip } = useFloatingTips('top')(label, label);
  return (
    <span
      className="hs-hovbox-ink hs-inkdim hs-panel-button"
      role="button"
      tabIndex={0}
      aria-label={label}
      onClick={onPress}
      onKeyDown={pressOnKey}
      {...hover}
    >
      {children}
      {tip}
    </span>
  );
}

/** The host's bar of a view that renders a tool result, under its result
 *  and in its modal: the app's mark and name, then the presses that move
 *  the view where its app allows it, into a tab of its own or a modal over
 *  its tile, and back under its result. */
function ViewBar({
  head,
  mode,
  movable,
  request,
}: {
  head: ReactNode;
  mode: DisplayMode;
  movable: boolean;
  request: (mode: DisplayMode) => DisplayMode;
}) {
  return (
    <div className="hs-view-bar" data-mode={mode}>
      <span className="hs-view-bar-head">{head}</span>
      {movable && (
        <BarPress label="Open in a tab" onPress={() => request('tab')}>
          <ExpandGlyph size={14} />
        </BarPress>
      )}
      {movable && mode === 'inline' && (
        <BarPress label="Open over the chat" onPress={() => request('modal')}>
          <ModalGlyph size={14} />
        </BarPress>
      )}
      {mode === 'modal' && (
        <BarPress label="Back to the chat" onPress={() => request('inline')}>
          <CloseGlyph size={12} />
        </BarPress>
      )}
    </div>
  );
}
