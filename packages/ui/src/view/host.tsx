/**
 * The view host over an app's realm: a page of its own, on an origin of
 * its own, in a `<webview>` guest the shell draws over the box a realm's
 * chat keeps for a view. It frames the view the way the shell's transcript
 * does. Its bridge, served by the shell's preload, names the view it was
 * bound to, reaches the platform on the window's behalf, and tells the
 * shell the height the view takes, the text it drafts and the placements
 * it asks for.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Content, RealmAppearance } from '@hearthscale/contract';
import { ViewFrame, type ViewMode, type ViewSource, type ViewTarget } from './ViewFrame.js';

/** What the shell's preload serves this page. */
export interface ViewHostBridge {
  /** The view this host frames, once the shell has bound it. */
  setup(): Promise<{ target: ViewTarget; mode: ViewMode; origin: string; proxyUrl: string }>;
  onAppearance(fn: (appearance: RealmAppearance) => void): () => void;
  resource(app: string, view: string): Promise<string>;
  instance(target: ViewTarget): Promise<{ instance: string; sizes: ViewMode[]; title: string }>;
  call(
    instance: string,
    name: string,
    input: Record<string, unknown>,
    activation: { label?: string } | null,
  ): Promise<{ content: Content[]; isError: boolean }>;
  asset(instance: string, id: string): Promise<{ mediaType: string; blob: string }>;
  openLink(url: string): Promise<void>;
  message(text: string): void;
  open(mode: ViewMode): void;
  /** The height the framed view takes, for the box under it. */
  size(height: number): void;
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
        proxyUrl: bound.proxyUrl,
        origin: () => Promise.resolve(bound.origin),
        resource: (app, view) => bridge.resource(app, view),
        instance: (target) => bridge.instance(target),
        call: (instance, name, input, activation) => bridge.call(instance, name, input, activation),
        asset: (instance, id) => bridge.asset(instance, id),
        message: (text) => bridge.message(text),
        openLink: (url) => void bridge.openLink(url),
        open: (_target, mode) => bridge.open(mode),
        appearance,
      },
    [appearance],
  );
  return (
    <div ref={ref} className="hs-view-host">
      {source && <ViewFrame target={bound.target} source={source} mode={bound.mode} />}
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<HostPage />);
