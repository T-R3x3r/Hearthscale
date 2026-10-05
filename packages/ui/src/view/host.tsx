/**
 * The view host over an app's realm: a page of its own, on an origin of
 * its own, in a `<webview>` guest the shell draws over the box a realm's
 * chat keeps for a view. It frames the view the way the shell's transcript
 * does. Its bridge, served by the shell's preload, names the view it was
 * bound to, reaches the platform on the window's behalf, tells the shell
 * the height the view takes and the text it drafts, hands the shell the
 * view's extension calls, and hears what the view's chips hold, its app's
 * settings, the changes of the files it watches and its extensions'
 * notifications.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { ModelContextState, RealmAppearance, SettingValues } from '@hearthscale/contract';
import { ViewFrame, type ViewSource, type ViewTarget } from './ViewFrame.js';

/** What the shell's preload serves this page. */
interface ViewHostBridge {
  /** The view this host frames, once the shell has bound it, with the
   *  daemon's origin and the view's proxy. */
  setup(): Promise<{ target: ViewTarget; origin: string; proxyUrl: string }>;
  onAppearance(fn: (appearance: RealmAppearance) => void): () => void;
  resource: ViewSource['resource'];
  instance: ViewSource['instance'];
  call: ViewSource['call'];
  read: ViewSource['read'];
  write: ViewSource['write'];
  subscribe: ViewSource['subscribe'];
  unsubscribe: ViewSource['unsubscribe'];
  onResourceUpdated(instance: string, fn: (uri: string) => void): () => void;
  context: ViewSource['context'];
  onContext(instance: string, fn: (state: ModelContextState) => void): () => void;
  onSettings(app: string, fn: (values: SettingValues) => void): () => void;
  message: ViewSource['message'];
  draft(text: string): void;
  show(session: string): Promise<void>;
  download: ViewSource['download'];
  openLink(url: string): Promise<void>;
  /** The height the framed view takes, for the box under it. */
  size(height: number): void;
  extensions: ViewSource['extensions'];
}

const bridge = (window as unknown as { hearthscale: ViewHostBridge }).hearthscale;
const bound = await bridge.setup();

// The design system's sheet, from the daemon the view's document loads from.
const sheet = document.createElement('link');
sheet.rel = 'stylesheet';
sheet.href = `${bound.origin}/ui/ui.css`;
document.head.append(sheet);

function HostPage() {
  const [appearance, setAppearance] = useState<RealmAppearance | null>(null);
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => bridge.onAppearance(setAppearance), []);
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    const report = () => bridge.size(box.getBoundingClientRect().height);
    report();
    const sizes = new ResizeObserver(report);
    sizes.observe(box);
    return () => sizes.disconnect();
  }, []);
  const source = useMemo<ViewSource | null>(
    () =>
      appearance && {
        proxyUrl: () => bound.proxyUrl,
        resource: bridge.resource,
        instance: bridge.instance,
        call: bridge.call,
        read: bridge.read,
        write: bridge.write,
        subscribe: bridge.subscribe,
        unsubscribe: bridge.unsubscribe,
        onResourceUpdated: bridge.onResourceUpdated,
        context: bridge.context,
        onContext: bridge.onContext,
        onSettings: bridge.onSettings,
        message: bridge.message,
        draft: bridge.draft,
        show: (session) => void bridge.show(session),
        download: bridge.download,
        openLink: (url) => void bridge.openLink(url),
        extensions: bridge.extensions,
        appearance,
      },
    [appearance],
  );
  return (
    <div ref={ref} className="hs-view-host">
      {source && <ViewFrame target={bound.target} source={source} />}
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<HostPage />);
