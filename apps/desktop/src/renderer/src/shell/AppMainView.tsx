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

/** Reserves a region for the app's realm: the shell reports the bounds,
 *  the main process docks the `WebContentsView`, and unmounting hides it. */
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
    const report = () => {
      const rect = element.getBoundingClientRect();
      const zoom = window.hearthscale.zoomFactor();
      window.hearthscale.realmShow(app, slot, {
        x: Math.round(rect.x * zoom),
        y: Math.round(rect.y * zoom),
        width: Math.round(rect.width * zoom),
        height: Math.round(rect.height * zoom),
      });
    };
    report();
    const observer = new ResizeObserver(report);
    observer.observe(element);
    window.addEventListener('resize', report);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', report);
      window.hearthscale.realmHide(app, slot.kind);
    };
  }, [app, slot.kind, slot.id, slot.key, shown]);
  return <div ref={ref} style={{ position: 'absolute', inset: 0 }} />;
}
