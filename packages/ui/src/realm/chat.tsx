/**
 * The standard chat inside an app's realm: the transcript and composer of
 * this package, bundled on their own and served by the daemon to a realm
 * document, mounted into an element the app's page owns. The realm's
 * bridge feeds it and tells the shell the session it shows; the shell
 * draws the views its results carry over the boxes it keeps for them, and
 * the cards above the realm.
 */
import { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { RealmChat, RealmChatOptions } from '@hearthscale/contract';
import { Chat, type ChatSource } from '../chat/Chat.js';

/** What the realm's bridge gives the chat. */
export interface RealmChatHost {
  source: ChatSource;
  /** Creates the session the first message goes into; answers its id. */
  create(): Promise<string>;
  /** Text a hosted view drafts into the composer. */
  draft(fn: (text: string) => void): () => void;
  /** The session the chat shows, each time that changes. */
  opened(session: string | null): void;
}

const GREETING = 'What shall we do?';

function RealmChatApp({
  host,
  session,
  greeting,
  onSession,
}: {
  host: RealmChatHost;
  session: string | null;
  greeting: string;
  onSession: (session: string | null) => void;
}) {
  const [draft, setDraft] = useState('');
  useEffect(() => host.draft(setDraft), [host]);
  const ensureSession = useCallback(async () => {
    const created = await host.create();
    onSession(created);
    return created;
  }, [host, onSession]);
  return (
    <Chat
      sessionId={session}
      source={host.source}
      ensureSession={ensureSession}
      draft={draft}
      onDraftChange={setDraft}
      attachments={[]}
      onRemoveAttachment={() => undefined}
      greeting={greeting}
      onOpenSession={onSession}
    />
  );
}

export function mount(
  element: HTMLElement,
  host: RealmChatHost,
  options: RealmChatOptions,
): RealmChat {
  const root = createRoot(element);
  element.classList.add('hs-realm-chat');
  let session = options.session ?? null;
  const onSession = (next: string | null) => {
    if (next === session) return;
    session = next;
    options.onSession?.(next);
    host.opened(next);
    draw();
  };
  const draw = () =>
    root.render(
      <RealmChatApp
        host={host}
        session={session}
        greeting={options.greeting ?? GREETING}
        onSession={onSession}
      />,
    );
  draw();
  host.opened(session);
  return {
    open(next) {
      onSession(next);
    },
    dispose() {
      root.unmount();
      element.classList.remove('hs-realm-chat');
    },
  };
}
