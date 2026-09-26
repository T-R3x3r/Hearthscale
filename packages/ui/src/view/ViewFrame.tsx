/**
 * The trusted host of one MCP Apps view: a sandboxed proxy iframe on its
 * own origin, the `AppBridge` speaking the SDK's protocol over
 * `postMessage`, and the host's answers to what the view asks, each one
 * through the source the shell fills. The view sees the tool's input and
 * result, its app's offered tools, the owning session's assets, a way to
 * draft a message in the composer, and a way to open an `https:` page;
 * nothing else. A mutating or outbound call runs only on a click inside
 * the view, which the proxy reports from its own user activation.
 * @category Chat
 */
import { useEffect, useRef, useState } from 'react';
import { AppBridge } from '@modelcontextprotocol/ext-apps/app-bridge';
import { PostMessageTransport } from '@modelcontextprotocol/ext-apps';
import type { Content } from '@hearthscale/contract';

/** Where a view sits: inline in the transcript, in the sidebar's panel,
 *  or over the whole window. */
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
  /** Registers the hosted view and answers its instance and the
   *  placements its app declares for it. */
  instance(target: ViewTarget): Promise<{ instance: string; sizes: ViewMode[] }>;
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
  /** The view asks for another placement; the host decides. */
  displayMode(target: ViewTarget, mode: ViewMode): ViewMode | Promise<ViewMode>;
  theme: 'light' | 'dark';
}

const HOST = { name: 'Hearthscale', version: '1' };

/** The SDK's display modes for the host's placements: a view in the
 *  sidebar's panel is the SDK's picture-in-picture, docked. */
const SDK_MODES: Record<ViewMode, 'inline' | 'pip' | 'fullscreen'> = {
  inline: 'inline',
  panel: 'pip',
  fullscreen: 'fullscreen',
};
const HOST_MODES: Record<'inline' | 'pip' | 'fullscreen', ViewMode> = {
  inline: 'inline',
  pip: 'panel',
  fullscreen: 'fullscreen',
};
const ASSET_SCHEME = 'hearthscale-asset://';
const TEARDOWN_MS = 2000;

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

/** The view's document wearing the host's scheme: the design system's
 *  sheet reads it from the root element. */
function themed(html: string, theme: 'light' | 'dark'): string {
  return html.replace(/<html\b/, `<html data-theme="${theme}" style="color-scheme: ${theme}"`);
}

/** JSON parts as the SDK's structured content. */
function structured(content: Content[]): Record<string, unknown> | undefined {
  const items = content.flatMap((part) => (part.kind === 'json' ? [part.json] : []));
  return items.length ? { items } : undefined;
}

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
  const [height, setHeight] = useState(mode === 'inline' ? 240 : 0);
  const [failure, setFailure] = useState<string | null>(null);
  const latest = useRef({ source, mode });
  latest.current = { source, mode };

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame?.contentWindow) return;
    let disposed = false;
    let instance: string | null = null;
    let sizes: ViewMode[] = [];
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
        hostContext: {
          theme: source.theme,
          displayMode: SDK_MODES[mode],
          availableDisplayModes: ['inline', 'pip', 'fullscreen'],
        },
      },
    );
    const { source: live } = latest.current;
    bridge.onsandboxready = () => {
      void (async () => {
        try {
          const [html, origin] = await Promise.all([
            live.resource(target.app, target.view),
            live.origin(),
          ]);
          if (disposed) return;
          await bridge.sendSandboxResourceReady({
            html: themed(html, live.theme),
            sandbox: 'allow-scripts',
            csp: { resourceDomains: [origin], connectDomains: [] },
          });
        } catch (e) {
          setFailure(e instanceof Error ? e.message : String(e));
        }
      })();
    };
    bridge.oninitialized = () => {
      void (async () => {
        try {
          const minted = await live.instance(target);
          instance = minted.instance;
          sizes = minted.sizes;
        } catch (e) {
          setFailure(e instanceof Error ? e.message : String(e));
          return;
        }
        if (disposed) return;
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
        setHeight(Math.max(48, Math.min(720, Math.ceil(params.height))));
      }
    };
    bridge.oncalltool = async (params) => {
      if (!instance) throw new Error('the view is not registered yet');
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
      if (!instance) throw new Error('the view is not registered yet');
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
    bridge.onrequestdisplaymode = async (params) => {
      const asked = HOST_MODES[params.mode as 'inline' | 'pip' | 'fullscreen'] ?? 'inline';
      // A placement the view's app did not declare for it stays refused;
      // the host decides among the declared ones.
      const granted = sizes.includes(asked)
        ? await latest.current.source.displayMode(target, asked)
        : latest.current.mode;
      return { mode: SDK_MODES[granted] };
    };
    const transport = new PostMessageTransport(frame.contentWindow, frame.contentWindow);
    void bridge.connect(transport).catch((e: unknown) => {
      setFailure(e instanceof Error ? e.message : String(e));
    });
    return () => {
      disposed = true;
      const done = bridge.teardownResource({}).catch(() => undefined);
      void Promise.race([done, new Promise((r) => setTimeout(r, TEARDOWN_MS))]).finally(() =>
        transport.close().catch(() => undefined),
      );
    };
  }, [target.session, target.call, target.app, target.view]);

  return (
    <div
      className="hs-view-frame"
      data-mode={mode}
      style={mode === 'inline' ? { height } : undefined}
    >
      {failure ? (
        <div className="hs-view-failure">{failure}</div>
      ) : (
        <iframe
          ref={frameRef}
          className="hs-view-iframe"
          src={source.proxyUrl}
          sandbox="allow-scripts"
          title={`${target.app} ${target.view}`}
        />
      )}
    </div>
  );
}
