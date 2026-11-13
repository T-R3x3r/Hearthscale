/**
 * The chats of the window: the source their transcripts and composers
 * read and act through, the chips of what the window's views add to the
 * model's context, and the empty screen's headline.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  fileKind,
  perScheme,
  type ComposerTarget,
  type ContextChip,
  type VcsRepo,
  type WarmRequest,
} from '@hearthscale/contract';
import { ClientError } from '@hearthscale/client';
import { parsePatch, type ChatContext, type ChatSource, type ShelfItem } from '@hearthscale/ui';
import { client } from '../platform.ts';
import { appPicture } from './appPicture.ts';
import { attachHeld, heldPath, pickFiles, takeFiles } from './attach.ts';
import { dictate } from './dictation.ts';
import type { MemoryState } from './memory.ts';
import { notifyRefusal, type PanelsState } from './panels.tsx';
import { kindOf, placesOf, type PlatformState } from './platform.ts';
import type { SessionsState } from './sessions.tsx';
import { settingChanged } from './telemetry.ts';
import { keptPlace } from './transcriptViews.tsx';
import { problemWords } from './words.ts';

/** The empty screen's headline. One is drawn per session, so a new
 *  session rarely repeats the last one's words. */
const GREETINGS = [
  'Ready when you are.',
  "What's on the agenda today?",
  'What should we work on?',
  "What's on your mind?",
];

/** How many files and folders `@` lists. */
const FIND_LIMIT = 50;

/** A composer asks again for the same load at most this often: the load
 *  one asked for runs on, or has ended. */
const WARM_EVERY_MS = 60_000;

/** What a composer's next turn reads, for the warm-up: its target, the
 *  card picked for a new conversation, and the folders and files on the
 *  shelf that its message attaches. */
function warmRequest(
  target: ComposerTarget,
  shelf: ShelfItem[],
  pickedFor: (app: string) => string | undefined,
): WarmRequest {
  const folders = shelf.flatMap((i) =>
    i.kind === 'folder' ? [{ path: i.path, mode: i.mode }] : [],
  );
  if ('session' in target) return { session: target.session, folders };
  const picked = pickedFor(target.app);
  return {
    ...target,
    ...(picked && { model: picked }),
    folders,
    files: shelf.flatMap((i) => (i.kind === 'held' ? (heldPath(i.ref) ?? []) : [])),
  };
}

/** A path with forward slashes and in one case, for comparing paths. */
const slashed = (path: string) => path.replace(/\\/g, '/').toLowerCase();

/** The repositories an app may read that hold some of the files, each
 *  with those files as `git` names them inside it. */
async function reposOf(paths: string[], app: string): Promise<Map<string, string[]>> {
  const heads = new Map<string, VcsRepo | null>();
  const out = new Map<string, string[]>();
  for (const path of paths) {
    const folder = path.replace(/[\\/][^\\/]*$/, '');
    if (!heads.has(folder)) heads.set(folder, await client.vcs.repo(folder, app).catch(() => null));
    const head = heads.get(folder);
    if (!head) continue;
    const inside = path.replace(/\\/g, '/').slice(head.root.replace(/\\/g, '/').length + 1);
    out.set(head.root, [...(out.get(head.root) ?? []), inside]);
  }
  return out;
}

/** The files whose change the working tree of their repository holds,
 *  each with that repository, written as the file's path writes it, and
 *  how many lines it gained and lost. */
async function workingChanges(
  paths: string[],
  app: string,
): Promise<Map<string, { repo: string; added: number; removed: number }>> {
  const out = new Map<string, { repo: string; added: number; removed: number }>();
  for (const [root, inside] of await reposOf(paths, app)) {
    const parsed = parsePatch(
      (await client.vcs.diff({ root, scope: 'working', paths: inside }, app)).patch,
    );
    if (parsed.kind !== 'files') continue;
    for (const changed of parsed.files) {
      const path = paths.find((p) => slashed(p) === slashed(`${root}/${changed.path}`));
      if (path) {
        out.set(path, {
          repo: path.slice(0, root.replace(/[\\/]+$/, '').length),
          added: changed.additions,
          removed: changed.deletions,
        });
      }
    }
  }
  return out;
}

export function useChat({
  platform,
  sessions,
  panels,
  memory,
}: {
  platform: PlatformState;
  sessions: SessionsState;
  panels: PanelsState;
  memory: MemoryState;
}) {
  const { subscribeTurn } = platform;
  const { selSession } = sessions;
  const { chatLive } = panels;
  const { pickedFor } = memory;
  const warmed = useRef<{ ask: string; at: number } | null>(null);
  const source = useMemo<ChatSource>(
    () => ({
      children: (session) => client.sessions.list({ spawnedBy: session }),
      openLink: (url) => chatLive.current.openLink(url),
      appName: (app) => chatLive.current.apps.find((a) => a.id === app)?.manifest.name ?? null,
      appIcon: async (app) => {
        const record = chatLive.current.apps.find((a) => a.id === app);
        const icon = record?.manifest.icon;
        if (!record?.content || !icon) return null;
        return appPicture(app, record.content, perScheme(icon)[chatLive.current.scheme]);
      },
      fileIcon: (path) => window.hearthscale.files.icon(path),
      modelLabel: (card) =>
        chatLive.current.models?.cards.find((c) => c.id === card)?.label ?? null,
      fork: async (session, entry) => (await client.sessions.fork(session, entry)).id,
      saveAsset: (asset, name) => void window.hearthscale.files.save(asset, name),
      openAsset: (asset, name, mediaType, at) =>
        chatLive.current.openAsset(asset, name, mediaType, at),
      canOpen: (name, mediaType) =>
        placesOf(chatLive.current.apps, fileKind(name, mediaType)).length > 0,
      openFile: async (session, handle, path, at) => {
        const root = (await client.sessions.get(session)).roots.find((r) => r.handle === handle);
        if (!root) return;
        chatLive.current.openFile(
          root.kind === 'file' ? root.path : `${root.path}/${path}`,
          session,
          at,
        );
      },
      canOpenFile: (path) => placesOf(chatLive.current.apps, kindOf(path)).length > 0,
      changedFiles: async (paths) => {
        const known = await workingChanges(paths, chatLive.current.app ?? '');
        return Object.fromEntries(
          paths.map((path) => {
            const change = known.get(path);
            const opens = chatLive.current.changedWords(path, change?.repo ?? null);
            return [
              path,
              {
                ...(change && { counts: { added: change.added, removed: change.removed } }),
                ...(opens !== null && { opens }),
              },
            ];
          }),
        );
      },
      openChanged: (session, path, at) =>
        void workingChanges([path], chatLive.current.app ?? '').then(
          (known) => chatLive.current.openChanged(path, session, known.get(path)?.repo ?? null, at),
          (e: unknown) => notifyRefusal(problemWords(e)),
        ),
      citedOpens: (path) => chatLive.current.changedWords(path, null),
      openCited: (session, path, page, at) => chatLive.current.openCited(path, page, session, at),
      views: keptPlace,
      entries: (id, path) => client.sessions.entries(id, path === 'leaf' ? { path: 'leaf' } : {}),
      reply: (id) => client.sessions.reply(id),
      events: subscribeTurn,
      post: async (id, event) => {
        try {
          return await client.sessions.post(id, event);
        } catch (e) {
          if (e instanceof ClientError && e.code === 'stale-leaf') {
            throw new Error('the conversation moved in another window; it is reloaded');
          }
          throw e;
        }
      },
      stopCell: (id, cell) => client.sessions.stopCell(id, cell),
      stopProcess: (id, process) => client.sessions.stopProcess(id, process),
      leaf: (id, to, expectedLeaf) => client.sessions.leaf(id, { to, expectedLeaf }),
      assetUrl: (asset) => `hs-asset://${asset}/`,
      assetBlob: async (asset) => {
        const { bytes, mediaType } = await window.hearthscale.files.bytes(asset);
        return new Blob([bytes as BlobPart], { type: mediaType });
      },
      describe: (session, asset) => client.assets.describe(asset, session),
      skills: (target) => client.skills.of(target),
      findFiles: (target, query, folders) => client.fs.find(target, query, FIND_LIMIT, folders),
      mentions: (query) => client.mentions.search(query),
      warm: (target, shelf) => {
        const request = warmRequest(target, shelf, pickedFor);
        const ask = JSON.stringify(request);
        const last = warmed.current;
        if (last?.ask === ask && Date.now() - last.at < WARM_EVERY_MS) return;
        warmed.current = { ask, at: Date.now() };
        void client.models.warm(request).catch(() => {});
      },
      harness: (session) => client.sessions.harness(session),
      compact: (session, focus) =>
        client.sessions.compact(session, focus || undefined).then(
          (result) =>
            result.folded
              ? 'Compacted'
              : result.reason === 'nothing-to-fold'
                ? 'Nothing to compact yet'
                : result.reason,
          (e: unknown) =>
            e instanceof ClientError && e.code === 'turn-running'
              ? 'Wait for the reply to finish'
              : e instanceof Error
                ? e.message
                : String(e),
        ),
      roots: async (session) => (await client.sessions.get(session)).roots,
      pickFiles,
      takeFiles,
      attachHeld,
      pickFolder: () => window.hearthscale.pickFolder(),
      dictate: async (listener) => {
        const app = chatLive.current.app;
        if (!app) throw new Error('No app holds this conversation.');
        const transcription = chatLive.current.models?.appEffective[app]?.transcription;
        if (transcription?.card === null) throw new Error(transcription.reason);
        return dictate(app, listener);
      },
      attachFolder: async (session, path, mode) => {
        await client.sessions.attachRoot(session, path, mode);
      },
      connectors: async () => {
        const app = chatLive.current.app;
        return (await client.connectors.list()).flatMap((c) => {
          const binding = c.bindings.find((b) => b.app === app);
          return binding ? [{ id: c.config.id, name: c.config.name, on: !binding.disabled }] : [];
        });
      },
      setConnector: async (id, on) => {
        await client.connectors.setDisabled(id, chatLive.current.app ?? '', !on);
        settingChanged({ setting: 'connector_attached', value: on });
      },
      manageConnectors: () => chatLive.current.openSettings('connectors'),
    }),
    [subscribeTurn, pickedFor],
  );
  const greeting = useMemo(
    () => GREETINGS[Math.floor(Math.random() * GREETINGS.length)]!,
    [selSession],
  );

  // The window's chips, read again whenever a view's context changes: a
  // view pushed, the person removed a chip, a message took them, or the
  // app of a view changed, whose chips go when it is switched off, updated
  // or removed.
  const [chips, setChips] = useState<ContextChip[]>([]);
  const readChips = useCallback(
    () => void client.views.chips().then(setChips, () => undefined),
    [],
  );
  useEffect(() => {
    readChips();
    return subscribeTurn((event) => {
      if (event.type === 'view.context' || event.type === 'app.changed' || event.type === 'resync')
        readChips();
    });
  }, [subscribeTurn, readChips]);
  const context = useMemo<ChatContext>(
    () => ({
      chips,
      remove: (chip) => {
        setChips((held) => held.filter((c) => c.id !== chip));
        void client.views
          .removeChip(chip)
          .catch(() => undefined)
          .finally(readChips);
      },
    }),
    [chips, readChips],
  );
  return { source, greeting, context };
}

export type ChatState = ReturnType<typeof useChat>;
