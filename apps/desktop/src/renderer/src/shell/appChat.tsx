/**
 * The shell's chat of one conversation of an app, in a chat tab or in a
 * slot an app's view reserved: the transcript and the composer, or the
 * composer alone. Its composer docks the requests of its conversation,
 * shows the model picker where its slot does not hide it and the model's
 * thinking level, the load of its model and the app's level in its
 * footer, the places of the file index its search may keep to in its
 * attach menu, and on its shelf the place it keeps to and the context
 * chips of the window's views that aim at no slot, with those the slot's
 * own view aims at it.
 */
import { useMemo } from 'react';
import type { AppRecord, Ask, ChipSlot } from '@hearthscale/contract';
import {
  Chat,
  ModelPicker,
  PermissionLevelControl,
  ThinkingControl,
  type ChatSource,
} from '@hearthscale/ui';
import { useAppearance } from '../appearance.tsx';
import { useShell } from './context.ts';
import { keyOf } from './memory.ts';
import { chatRecords } from './records.ts';

export function AppChat({
  tab,
  app,
  session,
  project,
  layout = 'chat',
  slot,
  modelPicker = true,
  current,
  onSession,
  onOpenSession,
  paged,
  movedAt,
}: {
  /** The tab the chat lies in. */
  tab: string;
  app: AppRecord;
  /** The conversation; null shows a new one, made in `project` by its
   *  first message. */
  session: string | null;
  project?: string;
  layout?: 'chat' | 'composer';
  /** The view's slot the chat lies in, whose aimed chips it shows and
   *  sends. */
  slot?: ChipSlot;
  /** Whether the composer shows the model picker. */
  modelPicker?: boolean;
  /** The chat lies where the person works now: its composer may take the
   *  keyboard focus. */
  current: boolean;
  /** The conversation its first message made; settles once the window
   *  shows it. */
  onSession(session: string): Promise<void>;
  /** Opens another conversation: a helper, a fork. */
  onOpenSession(session: string): void;
  /** Requests of the app that its page docks on this composer. */
  paged?: Ask[];
  /** When the place of the chat last moved, for the press guard of its
   *  requests. */
  movedAt?: number;
}) {
  const { platform, sessions, memory, composer, chat, asks } = useShell();
  const { replies } = useAppearance().prefs;
  const { levels, daemon, models, downloads, serverStarting, sessions: rows } = platform;
  const key = keyOf({ app: app.id, session });
  const held = memory.heldOf(key);
  const docked = asks.dockOf(tab, session, paged, movedAt);
  const chosen = composer.modelsOf(app, session, key);
  const places = composer.placesOf(app, session, key);
  const thinking = chosen.thinking && (
    <ThinkingControl
      levels={chosen.thinking.levels}
      level={chosen.thinking.level}
      byDefault={chosen.thinking.byDefault}
      picked={chosen.thinking.picked}
      onChange={chosen.thinking.pick}
    />
  );
  const picker = modelPicker && chosen.kinds.length > 0 && models && (
    <ModelPicker
      kinds={chosen.kinds}
      providers={models.providers}
      {...(serverStarting && { waiting: 'Starting the Server…' })}
      downloads={downloads}
      asked={chosen.asked}
      onPick={chosen.pick}
      onDownload={chosen.download}
      onExplore={(task) => window.hearthscale.showServer({ explore: task })}
    />
  );
  const fresh = !session && project ? project : null;
  const destination = fresh ? platform.projects.find((p) => p.id === fresh)?.name : undefined;
  const forkSource = rows.find((s) => s.id === session)?.forkedFrom;
  const forkedFrom =
    session !== null && session === sessions.selSession
      ? sessions.forkedFrom
      : forkSource
        ? rows.find((s) => s.id === forkSource)?.title
        : undefined;
  const refused = composer.refusedIn(app.id, session);
  const aimed = (c: { instance: string; slot?: string }) =>
    c.slot === undefined || (c.instance === slot?.instance && c.slot === slot.id);
  const context = useMemo(
    () => ({ ...chat.context, chips: chat.context.chips.filter(aimed) }),
    [chat.context, slot?.instance, slot?.id],
  );
  const source = useMemo<ChatSource>(
    () =>
      slot
        ? {
            ...chat.source,
            post: (id, event) =>
              chat.source.post(id, event.type === 'user.message' ? { ...event, slot } : event),
          }
        : chat.source,
    [chat.source, slot?.instance, slot?.id],
  );
  return (
    <Chat
      sessionId={session}
      source={source}
      ensureSession={async () => {
        const made = await memory.createSession(app.id, fresh ?? undefined);
        await onSession(made);
        return made;
      }}
      app={app.id}
      {...(fresh && { project: fresh, ...(destination && { destination }) })}
      layout={layout}
      replies={replies}
      draft={held.draft ?? null}
      onDraftChange={(draft) => memory.setDraftOf(key, draft)}
      quiet={!current}
      shelf={held.shelf ?? []}
      onShelfChange={(items) => memory.patchShelfOf(key, () => items)}
      context={context}
      {...(docked.dock && { dock: docked.dock })}
      answering={docked.answering}
      {...(docked.answerText && { answerText: docked.answerText })}
      greeting={chat.greeting}
      {...(chosen.waiting && { waiting: chosen.waiting })}
      stopped={daemon?.kind === 'stopped'}
      {...(forkedFrom && { forkedFrom })}
      onOpenSession={onOpenSession}
      records={chatRecords}
      {...((picker || thinking) && {
        composerModels: (
          <>
            {picker}
            {thinking}
          </>
        ),
      })}
      {...(places && { composerPlaces: places })}
      {...(app.manifest.agent &&
        levels && {
          composerLeading: (
            <PermissionLevelControl
              scope="app"
              plain
              dir="up"
              appName={app.manifest.name}
              level={levels.apps[app.id] ?? null}
              inForce={levels.apps[app.id] ?? levels.global}
              {...(levels.autoUnavailable && { autoUnavailable: levels.autoUnavailable })}
              onChange={(next) => composer.setAppLevel(app.id, next, session)}
            />
          ),
          ...(refused && { levelRefused: refused }),
        })}
    />
  );
}
