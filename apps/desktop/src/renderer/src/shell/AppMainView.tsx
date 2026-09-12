/**
 * The inner-window body for an app whose main view is not the core chat
 * surface. `markdown` draws text the backend returns; `own` holds the
 * app's own page as a guest of this one.
 */
import { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { callApp } from '../api.ts';
import { MARKDOWN_COMPONENTS } from '../markdown.tsx';

export function AppMainView({
  app,
  kind,
  beside,
}: {
  app: string;
  kind: 'markdown' | 'own' | 'core-session';
  /** True while a panel stands open beside the view. */
  beside: boolean;
}) {
  if (kind === 'markdown') return <MarkdownMain app={app} />;
  return <RealmSlot app={app} slot={{ kind: 'main', beside }} />;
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

/** The guest element's messaging half, which the intrinsic typing leaves out. */
interface RealmGuest extends HTMLElement {
  send(channel: string, ...args: unknown[]): void;
}

/** An app's page in the region: a guest element on the app's partition,
 *  loading the platform's realm document, told which slot it draws once
 *  its module has registered its renderers and again whenever the slot
 *  changes. */
export function RealmSlot({
  app,
  slot,
}: {
  app: string;
  slot: { kind: 'main' | 'panel'; id?: string; key?: string; beside?: boolean };
}) {
  const ref = useRef<RealmGuest | null>(null);
  const ready = useRef(false);
  useEffect(() => {
    const guest = ref.current;
    if (!guest) return;
    const tell = () => guest.send('hs:realm:slot', slot);
    const onMessage = (event: Event) => {
      if ((event as Event & { channel: string }).channel !== 'hs:realm:ready') return;
      ready.current = true;
      tell();
    };
    guest.addEventListener('ipc-message', onMessage);
    if (ready.current) tell();
    return () => guest.removeEventListener('ipc-message', onMessage);
  }, [slot.kind, slot.id, slot.key, slot.beside]);
  return (
    <webview
      ref={ref as never}
      src={`${window.hearthscale.harnessUrl}/realm/${app}`}
      partition={`persist:app-${app}`}
      style={{ position: 'absolute', inset: 0 }}
    />
  );
}
