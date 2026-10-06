/**
 * The chats of the window: the source their transcripts and composers
 * read and act through, the chips of what the window's views add to the
 * model's context, and the empty screen's headline.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  mediaTypeOf,
  openingExtension,
  perScheme,
  type ContextChip,
  type VcsRepo,
} from '@hearthscale/contract';
import { ClientError } from '@hearthscale/client';
import { parsePatch, type ChatContext, type ChatSource } from '@hearthscale/ui';
import { client } from '../platform.ts';
import { appPicture } from './appPicture.ts';
import { attachHeld, pickFiles, takeFiles } from './attach.ts';
import type { PanelsState } from './panels.tsx';
import { openersOf, type PlatformState } from './platform.ts';
import type { SessionsState } from './sessions.tsx';
import { keptPlace } from './transcriptViews.tsx';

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

export function useChat({
  platform,
  sessions,
  panels,
}: {
  platform: PlatformState;
  sessions: SessionsState;
  panels: PanelsState;
}) {
  const { subscribeTurn } = platform;
  const { selSession } = sessions;
  const { chatLive } = panels;
  const source = useMemo<ChatSource>(
    () => ({
      children: (session) => client.sessions.list({ spawnedBy: session }),
      openLink: (url) => chatLive.current.openLink(url),
      appName: (app) => chatLive.current.apps.find((a) => a.id === app)?.manifest.name ?? null,
      appIcon: async (app) => {
        const record = chatLive.current.apps.find((a) => a.id === app);
        const icon = record?.manifest.icon;
        if (!record || !icon) return null;
        return appPicture(app, record.manifest.version, perScheme(icon)[chatLive.current.scheme]);
      },
      fileIcon: (path) => window.hearthscale.files.icon(path),
      modelLabel: (card) =>
        chatLive.current.models?.cards.find((c) => c.id === card)?.label ?? null,
      fork: async (session, entry) => (await client.sessions.fork(session, entry)).id,
      saveAsset: (asset, name) => void window.hearthscale.files.save(asset, name),
      openAsset: (asset, name) => void window.hearthscale.files.open(asset, name),
      canOpen: (mediaType) => openingExtension(mediaType) !== null,
      openFile: async (session, handle, path, at) => {
        const root = (await client.sessions.get(session)).roots.find((r) => r.handle === handle);
        if (!root) return;
        chatLive.current.openFile(
          root.kind === 'file' ? root.path : `${root.path}/${path}`,
          session,
          at,
        );
      },
      canOpenFile: (path) =>
        openingExtension(mediaTypeOf(path)) !== null ||
        openersOf(chatLive.current.apps, path).length > 0,
      changeCounts: async (paths) => {
        const app = chatLive.current.app ?? '';
        const counts: Record<string, { added: number; removed: number }> = {};
        for (const [root, inside] of await reposOf(paths, app)) {
          const parsed = parsePatch(
            (await client.vcs.diff({ root, scope: 'working', paths: inside }, app)).patch,
          );
          if (parsed.kind !== 'files') continue;
          for (const changed of parsed.files) {
            const path = paths.find((p) => slashed(p) === slashed(`${root}/${changed.path}`));
            if (path) counts[path] = { added: changed.additions, removed: changed.deletions };
          }
        }
        return counts;
      },
      views: keptPlace,
      entries: (id, path) => client.sessions.entries(id, path === 'leaf' ? { path: 'leaf' } : {}),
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
      findFiles: (target, query) => client.fs.find(target, query, FIND_LIMIT),
      mentions: (query) => client.mentions.search(query),
      warm: (target) => void client.models.warm(target).catch(() => {}),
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
      setConnector: (id, on) => client.connectors.setDisabled(id, chatLive.current.app ?? '', !on),
      manageConnectors: () => chatLive.current.openSettings('connectors'),
    }),
    [subscribeTurn],
  );
  const greeting = useMemo(
    () => GREETINGS[Math.floor(Math.random() * GREETINGS.length)]!,
    [selSession],
  );

  // The window's chips, read again whenever a view's context changes: a
  // view pushed, the person removed a chip, or a message took them.
  const [chips, setChips] = useState<ContextChip[]>([]);
  const readChips = useCallback(
    () => void client.views.chips().then(setChips, () => undefined),
    [],
  );
  useEffect(() => {
    readChips();
    const off = subscribeTurn((event) => {
      if (event.type === 'view.context' || event.type === 'resync') readChips();
    });
    return () => {
      off();
    };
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
