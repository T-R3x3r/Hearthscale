/**
 * The inner-window body for an app whose main view is not the core chat
 * surface. `markdown` draws text the backend returns; `own` reserves the
 * region and the main process docks the app's realm over it.
 */
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { callApp } from '../api.ts';
import { MARKDOWN_COMPONENTS } from '../markdown.tsx';

export function AppMainView({
  app,
  kind,
}: {
  app: string;
  kind: 'markdown' | 'own' | 'core-session';
}) {
  if (kind === 'markdown') return <MarkdownMain app={app} />;
  return <RealmSlot app={app} slot={{ kind: 'main' }} />;
}

function MarkdownMain({ app }: { app: string }) {
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setText(null);
    setError(null);
    void callApp(app, 'main.markdown')
      .then((r) => setText(typeof r.value === 'string' ? r.value : ''))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, [app]);
  return (
    <div
      className="hs-scroll hs-md"
      style={{
        position: 'absolute',
        inset: 0,
        overflow: 'hidden auto',
        padding: 32,
        fontSize: 'var(--chat-size)',
        lineHeight: 'var(--chat-lh)',
      }}
    >
      {error && <span style={{ color: 'var(--bad)', fontSize: 'var(--fs-row)' }}>{error}</span>}
      {text !== null && (
        <ReactMarkdown remarkPlugins={[remarkGfm]} components={MARKDOWN_COMPONENTS}>
          {text}
        </ReactMarkdown>
      )}
    </div>
  );
}

/** Whether an app's realm views are docked. A realm is an operating-system
 *  view above this page, so anything the shell draws over its region — a
 *  dialog — takes the realms down while it is open. */
export const RealmsShown = createContext(true);

/** The ancestors whose overflow clips what is inside them. */
function clippers(element: HTMLElement): HTMLElement[] {
  const found: HTMLElement[] = [];
  for (let e = element.parentElement; e; e = e.parentElement) {
    const style = getComputedStyle(e);
    if (style.overflowX !== 'visible' || style.overflowY !== 'visible') found.push(e);
  }
  return found;
}

/** Reserves a region for the app's realm: the shell reports the bounds,
 *  the main process docks the `WebContentsView`, and unmounting hides it.
 *  A view is not clipped by the page's overflow the way an element is, so
 *  the bounds are cut to every clipping ancestor, and those ancestors are
 *  watched too: a panel closing or sliding narrows the view with it. */
export function RealmSlot({
  app,
  slot,
}: {
  app: string;
  slot: { kind: 'main' | 'panel'; id?: string; key?: string };
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const shown = useContext(RealmsShown);
  useEffect(() => {
    const element = ref.current;
    if (!element || !shown) return;
    const clipping = clippers(element);
    const report = () => {
      let left = -Infinity;
      let top = -Infinity;
      let right = Infinity;
      let bottom = Infinity;
      for (const box of [element, ...clipping]) {
        const rect = box.getBoundingClientRect();
        left = Math.max(left, rect.left);
        top = Math.max(top, rect.top);
        right = Math.min(right, rect.right);
        bottom = Math.min(bottom, rect.bottom);
      }
      const zoom = window.hearthscale.zoomFactor();
      window.hearthscale.realmShow(app, slot, {
        x: Math.round(left * zoom),
        y: Math.round(top * zoom),
        width: Math.max(0, Math.round((right - left) * zoom)),
        height: Math.max(0, Math.round((bottom - top) * zoom)),
      });
    };
    report();
    const observer = new ResizeObserver(report);
    for (const box of [element, ...clipping]) observer.observe(box);
    window.addEventListener('resize', report);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', report);
      window.hearthscale.realmHide(app, slot.kind);
    };
  }, [app, slot.kind, slot.id, slot.key, shown]);
  return <div ref={ref} style={{ position: 'absolute', inset: 0 }} />;
}
