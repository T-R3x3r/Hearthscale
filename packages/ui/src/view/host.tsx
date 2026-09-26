/**
 * The view host over an app's realm: a page of its own, on an origin of
 * its own, that the shell owns and lays over the box a realm's chat keeps
 * for a view. It frames the view the way the shell's transcript does.
 * Its bridge, served by the shell's preload, reaches the platform on the
 * window's behalf, hands the view's drafted text to the realm's composer,
 * and says which part of the box is on screen, so the frame shifts to
 * show that part.
 */
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Content } from '@hearthscale/contract';
import { ViewFrame, type ViewMode, type ViewSource, type ViewTarget } from './ViewFrame.js';

/** The part of the box on screen: where the page's top-left corner lies
 *  inside the box, and the box's whole size, in the page's pixels. */
export interface ViewClip {
  top: number;
  left: number;
  width: number;
  height: number;
}

/** What the shell's preload serves this page. */
export interface ViewHostBridge {
  target: ViewTarget;
  mode: ViewMode;
  theme: 'light' | 'dark';
  /** The daemon's origin, which the view's document may load from. */
  origin: string;
  /** The sandbox proxy's address, on an origin of its own. */
  proxyUrl: string;
  resource(app: string, view: string): Promise<string>;
  instance(target: ViewTarget): Promise<{ instance: string; sizes: ViewMode[] }>;
  call(
    instance: string,
    name: string,
    input: Record<string, unknown>,
    activation: { label?: string } | null,
  ): Promise<{ content: Content[]; isError: boolean }>;
  asset(instance: string, id: string): Promise<{ mediaType: string; blob: string }>;
  message(text: string): Promise<void>;
  openLink(url: string): Promise<void>;
  displayMode(mode: ViewMode): Promise<ViewMode>;
  /** The height the framed view takes, for the box under it. */
  size(height: number): void;
  onClip(fn: (clip: ViewClip) => void): () => void;
}

const bridge = (window as unknown as { hearthscale: ViewHostBridge }).hearthscale;

// The design system's sheet, from the daemon the view's document loads from.
const sheet = document.createElement('link');
sheet.rel = 'stylesheet';
sheet.href = `${bridge.origin}/ui/ui.css`;
document.head.append(sheet);

const source: ViewSource = {
  proxyUrl: bridge.proxyUrl,
  origin: () => Promise.resolve(bridge.origin),
  resource: (app, view) => bridge.resource(app, view),
  instance: (target) => bridge.instance(target),
  call: (instance, name, input, activation) => bridge.call(instance, name, input, activation),
  asset: (instance, id) => bridge.asset(instance, id),
  message: (text) => void bridge.message(text),
  openLink: (url) => void bridge.openLink(url),
  displayMode: (_target, mode) => bridge.displayMode(mode),
  theme: bridge.theme,
};

function HostPage() {
  const [clip, setClip] = useState<ViewClip>({ top: 0, left: 0, width: 0, height: 0 });
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => bridge.onClip(setClip), []);
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    const report = () => bridge.size(box.getBoundingClientRect().height);
    report();
    const sizes = new ResizeObserver(report);
    sizes.observe(box);
    return () => sizes.disconnect();
  }, []);
  return (
    <div
      ref={ref}
      className="hs-view-host"
      style={{ top: -clip.top, left: -clip.left, width: clip.width || undefined }}
    >
      <ViewFrame target={bridge.target} source={source} mode={bridge.mode} />
    </div>
  );
}

document.documentElement.dataset.theme = bridge.theme;
document.documentElement.style.colorScheme = bridge.theme;
createRoot(document.getElementById('root')!).render(<HostPage />);
