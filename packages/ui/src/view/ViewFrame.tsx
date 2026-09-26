/**
 * The trusted host of one MCP Apps view: a sandboxed proxy iframe on its
 * own origin, the `AppBridge` speaking the SDK's protocol over
 * `postMessage`, and the host's answers to what the view asks, each one
 * through the source the shell fills. The view sees the tool's input and
 * result, its app's offered tools, the owning session's assets, a way to
 * draft a message in the composer, and a way to open an `https:` page;
 * nothing else. A mutating or outbound call runs only on a click inside
 * the view, which the proxy reports from its own user activation. The
 * view wears the host's look from its first paint and follows each change.
 * @category Chat
 */
import { useEffect, useRef, useState } from 'react';
import { AppBridge } from '@modelcontextprotocol/ext-apps/app-bridge';
import { PostMessageTransport } from '@modelcontextprotocol/ext-apps';
import type { Content, RealmAppearance } from '@hearthscale/contract';

/** Where a view sits: inline in the transcript, in the sidebar's panel,
 *  or over the inner window. */
export type ViewMode = 'inline' | 'panel' | 'fullscreen';

/** One tool result a view renders, and where it came from. */
export interface ViewTarget {
  app: string;
  view: string;
  session: string;
  call: string;
  toolName: string;
  arguments: Record<string, unknown>;
  result: { content: Content[]; isError: boolean };
}

/** How a host reaches the platform on a view's behalf. */
export interface ViewSource {
  /** The proxy document, on an origin of its own. */
  proxyUrl: string;
  /** The daemon's origin, which the view's document may load from. */
  origin(): Promise<string>;
  resource(app: string, view: string): Promise<string>;
  /** Registers the hosted view and answers its instance, the placements
   *  its app declares for it and its title. */
  instance(target: ViewTarget): Promise<{ instance: string; sizes: ViewMode[]; title: string }>;
  call(
    instance: string,
    name: string,
    input: Record<string, unknown>,
    activation: { label?: string } | null,
  ): Promise<{ content: Content[]; isError: boolean }>;
  asset(instance: string, id: string): Promise<{ mediaType: string; blob: string }>;
  /** Text the view drafts into the composer for the person to submit. */
  message(text: string): void;
  openLink(url: string): void;
  /** Opens a copy of the view in another placement its app declares; the
   *  frame that asked stays where it is. */
  open(target: ViewTarget, mode: ViewMode): void;
  /** The look the host wears, which the view wears too. */
  appearance: RealmAppearance;
}

const HOST = { name: 'Hearthscale', version: '1' };

/** The SDK's display modes for the host's placements: a view in the
 *  sidebar's panel is the SDK's picture-in-picture, docked. */
const SDK_MODES: Record<ViewMode, 'inline' | 'pip' | 'fullscreen'> = {
  inline: 'inline',
  panel: 'pip',
  fullscreen: 'fullscreen',
};
const HOST_MODES: Record<string, ViewMode> = {
  inline: 'inline',
  pip: 'panel',
  fullscreen: 'fullscreen',
};
const ASSET_SCHEME = 'hearthscale-asset://';
const TEARDOWN_MS = 2000;
const MIN_HEIGHT = 48;
const MAX_HEIGHT = 720;

/** The place in a view document's head where the platform leaves room
 *  for the host's look. */
const APPEARANCE_MARKER = '<!--hearthscale:appearance-->';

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
  '--border-radius-xs': '--r-xs',
  '--border-radius-sm': '--r-ctl',
  '--border-radius-md': '--r-ctl',
  '--border-radius-lg': '--r-row',
  '--border-radius-xl': '--r-card',
  '--border-width-regular': '--bw',
  '--shadow-sm': '--shadow-raise',
  '--shadow-md': '--shadow-pop',
  '--shadow-lg': '--shadow-modal',
};

/** An appearance's layers, faces and font stacks as one sheet for a view
 *  document built on the design system. */
function appearanceSheet(a: RealmAppearance): string {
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
function dressed(html: string, a: RealmAppearance): string {
  return html
    .replace(/<html\b/, () => `<html data-theme="${a.scheme}" style="color-scheme: ${a.scheme}"`)
    .replace(APPEARANCE_MARKER, () => `<style id="hs-appearance">${appearanceSheet(a)}</style>`);
}

/** What the view starts with and follows: the scheme, its placement and
 *  the placements its app declares, the standard variables and faces,
 *  and the whole look for the document's own script. */
function hostContext(
  a: RealmAppearance,
  mode: ViewMode,
  sizes: ViewMode[],
  element: Element,
): HostContext {
  const computed = getComputedStyle(element);
  const variables: Record<string, string> = {};
  for (const [key, token] of Object.entries(STYLE_TOKENS)) {
    const value = computed.getPropertyValue(token).trim();
    if (value) variables[key] = value;
  }
  return {
    theme: a.scheme,
    displayMode: SDK_MODES[mode],
    availableDisplayModes: sizes.map((s) => SDK_MODES[s]),
    styles: { variables, css: { fonts: a.fontFaces } },
    'hearthscale/appearance': appearanceSheet(a),
  };
}

/** The SDK's content blocks for a result's parts. */
function mcpContent(content: Content[]) {
  return content.map((part) => {
    switch (part.kind) {
      case 'text':
        return { type: 'text' as const, text: part.text };
      case 'json':
        return { type: 'text' as const, text: JSON.stringify(part.json) };
      case 'asset':
        return {
          type: 'resource_link' as const,
          uri: `${ASSET_SCHEME}${part.asset}`,
          name: part.name ?? part.asset,
          mimeType: part.mediaType,
        };
      case 'resource_link':
        return { type: 'resource_link' as const, uri: part.uri, name: part.name ?? part.uri };
    }
  });
}

/** JSON parts as the SDK's structured content. */
function structured(content: Content[]): Record<string, unknown> | undefined {
  const items = content.flatMap((part) => (part.kind === 'json' ? [part.json] : []));
  return items.length ? { items } : undefined;
}

const words = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function ViewFrame({
  target,
  source,
  mode,
}: {
  target: ViewTarget;
  source: ViewSource;
  mode: ViewMode;
}) {
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const bridgeRef = useRef<AppBridge | null>(null);
  const [height, setHeight] = useState(240);
  const [failure, setFailure] = useState<string | null>(null);
  const [minted, setMinted] = useState<{
    instance: string;
    sizes: ViewMode[];
    title: string;
  } | null>(null);
  const latest = useRef({ source, mode });
  latest.current = { source, mode };

  // The view is registered before its frame loads: its title names the
  // frame, and its declared placements are in the context it starts with.
  useEffect(() => {
    let gone = false;
    setMinted(null);
    setFailure(null);
    latest.current.source.instance(target).then(
      (answer) => {
        if (!gone) setMinted(answer);
      },
      (e: unknown) => {
        if (!gone) setFailure(words(e));
      },
    );
    return () => {
      gone = true;
    };
  }, [target.session, target.call, target.app, target.view]);

  useEffect(() => {
    const frame = frameRef.current;
    if (!minted || !frame?.contentWindow) return;
    let disposed = false;
    const { instance, sizes } = minted;
    const bridge = new AppBridge(
      null,
      HOST,
      {
        openLinks: {},
        message: {},
        serverTools: { listChanged: false },
        serverResources: {},
      },
      {
        hostContext: hostContext(
          latest.current.source.appearance,
          latest.current.mode,
          sizes,
          frame,
        ),
      },
    );
    bridgeRef.current = bridge;
    bridge.onsandboxready = () => {
      void (async () => {
        try {
          const { source: live } = latest.current;
          const [html, origin] = await Promise.all([
            live.resource(target.app, target.view),
            live.origin(),
          ]);
          if (disposed) return;
          await bridge.sendSandboxResourceReady({
            html: dressed(html, latest.current.source.appearance),
            sandbox: 'allow-scripts',
            csp: { resourceDomains: [origin], connectDomains: [] },
          });
        } catch (e) {
          setFailure(words(e));
        }
      })();
    };
    bridge.oninitialized = () => {
      if (disposed) return;
      void (async () => {
        await bridge.sendToolInput({ arguments: target.arguments });
        await bridge.sendToolResult({
          content: mcpContent(target.result.content),
          isError: target.result.isError,
          ...(structured(target.result.content) && {
            structuredContent: structured(target.result.content),
          }),
        });
      })();
    };
    bridge.onsizechange = (params) => {
      if (latest.current.mode === 'inline' && typeof params.height === 'number') {
        setHeight(Math.max(MIN_HEIGHT, Math.min(MAX_HEIGHT, Math.ceil(params.height))));
      }
    };
    bridge.oncalltool = async (params) => {
      // The proxy states whether a click inside the view started the call;
      // the label is the view's own words for the control it drew.
      const meta = params._meta as Record<string, unknown> | undefined;
      const label = meta?.['hearthscale/label'];
      const activation =
        meta?.['hearthscale/activation'] === true
          ? typeof label === 'string'
            ? { label }
            : {}
          : null;
      const answer = await latest.current.source.call(
        instance,
        params.name,
        (params.arguments ?? {}) as Record<string, unknown>,
        activation,
      );
      return {
        content: mcpContent(answer.content),
        isError: answer.isError,
        ...(structured(answer.content) && { structuredContent: structured(answer.content) }),
      };
    };
    bridge.onreadresource = async (params) => {
      if (!params.uri.startsWith(ASSET_SCHEME))
        throw new Error(`the view may not read ${params.uri}`);
      const id = params.uri.slice(ASSET_SCHEME.length);
      const asset = await latest.current.source.asset(instance, id);
      return {
        contents: [{ uri: params.uri, mimeType: asset.mediaType, blob: asset.blob }],
      };
    };
    bridge.onmessage = async (params) => {
      const text = (params.content as { type: string; text?: string }[])
        .flatMap((c) => (c.type === 'text' && c.text ? [c.text] : []))
        .join('\n');
      if (!text) throw new Error('only text reaches the composer');
      latest.current.source.message(text);
      return { isError: false };
    };
    bridge.onopenlink = async (params) => {
      if (!/^https:\/\//i.test(params.url)) throw new Error('only an https: link opens');
      latest.current.source.openLink(params.url);
      return { isError: false };
    };
    // A placement the view's app declares opens a copy of the view there;
    // each frame answers with its own placement.
    bridge.onrequestdisplaymode = async (params) => {
      const asked = HOST_MODES[params.mode];
      const own = latest.current.mode;
      if (asked && asked !== own && sizes.includes(asked)) {
        latest.current.source.open(target, asked);
      }
      return { mode: SDK_MODES[own] };
    };
    const transport = new PostMessageTransport(frame.contentWindow, frame.contentWindow);
    void bridge.connect(transport).catch((e: unknown) => setFailure(words(e)));
    return () => {
      disposed = true;
      bridgeRef.current = null;
      const done = bridge.teardownResource({}).catch(() => undefined);
      void Promise.race([done, new Promise((r) => setTimeout(r, TEARDOWN_MS))]).finally(() =>
        transport.close().catch(() => undefined),
      );
    };
  }, [minted]);

  // A change of look or placement reaches the running view.
  useEffect(() => {
    const frame = frameRef.current;
    if (!minted || !frame) return;
    bridgeRef.current?.setHostContext(hostContext(source.appearance, mode, minted.sizes, frame));
  }, [source.appearance, mode, minted]);

  return (
    <div
      className="hs-view-frame"
      data-mode={mode}
      style={mode === 'inline' ? { height } : undefined}
    >
      {failure ? (
        <div className="hs-view-failure">{failure}</div>
      ) : (
        minted && (
          <iframe
            ref={frameRef}
            className="hs-view-iframe"
            src={source.proxyUrl}
            sandbox="allow-scripts"
            title={minted.title}
            aria-label={minted.title}
          />
        )
      )}
    </div>
  );
}
