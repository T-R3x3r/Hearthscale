/**
 * The pages of the shell's own: Settings, the documentation and the
 * Marketplace each open as a tab in the focused tile, one tab of each,
 * which comes forward where it is open. The documentation's manifest is
 * read here for its tab, and the account page opens from here too.
 */
import { useEffect, useRef, useState } from 'react';
import { client } from '../platform.ts';
import { problemWords } from './words.ts';
import { fetchManifest, type DocsManifest } from './docs/manifest.ts';
import { helpTarget, marketHelp, type DocsTarget } from './docs/targets.ts';
import type { PlatformState } from './platform.ts';
import { pageTab } from './workspace/model.ts';
import type { WorkspaceHook } from './workspace/useWorkspace.ts';

/** Below this width of its tile, a page's navigation takes its narrow
 *  form. */
export const NARROW_PAGE = 640;

export function usePages({
  platform,
  workspace,
}: {
  platform: PlatformState;
  workspace: WorkspaceHook;
}) {
  const { apps } = platform;
  const { state, frontPage } = workspace;
  const settingsTab = pageTab(state, 'settings');
  const docsTab = pageTab(state, 'docs');
  const [manifest, setManifest] = useState<DocsManifest | 'failed' | null>(null);

  // The gear opens the settings page last visited.
  const lastSettingsPage = useRef('general');
  const settingsAt = settingsTab?.page.kind === 'settings' ? settingsTab.page.page : null;
  useEffect(() => {
    if (settingsAt) lastSettingsPage.current = settingsAt;
  }, [settingsAt]);

  /** Settings at a page; with none, at the page its tab shows, else at
   *  the page last visited. */
  const openSettings = (page?: string) =>
    workspace.openPage({ kind: 'settings', page: page ?? settingsAt ?? lastSettingsPage.current });
  const openDocs = (target: DocsTarget) => workspace.openPage({ kind: 'docs', ...target });
  const openMarket = (id: string | null = null) => workspace.openPage({ kind: 'market', id });
  /** The documentation at the page of what is in front of the focused
   *  tile. */
  const openHelp = () =>
    openDocs(
      frontPage?.kind === 'market'
        ? marketHelp()
        : helpTarget(frontPage?.kind === 'settings' ? frontPage.page : null),
    );
  const closeSettings = () => {
    if (settingsTab) workspace.closeTab(settingsTab.id);
  };

  /** The account page when this computer is linked; else the link in
   *  flight, or a link started now. */
  const openAccount = async () => {
    try {
      const state = await client.account.state();
      const url = state.linked
        ? `${state.origin}/account`
        : (state.linking ?? (await client.account.link()).linking);
      await window.hearthscale.openExternal(url);
    } catch (e) {
      window.hearthscale.notify({ title: 'Hearthscale account', body: problemWords(e) });
    }
  };

  const readManifest = () => {
    setManifest(null);
    fetchManifest().then(setManifest, () => setManifest('failed'));
  };
  // The manifest is read when the documentation first opens, and again
  // only on demand.
  const docsOpen = docsTab !== null;
  useEffect(() => {
    if (docsOpen && manifest === null) readManifest();
  }, [docsOpen]);

  /** The installed apps a documentation page can be asked about. */
  const askIn = apps.flatMap((a) =>
    a.state === 'enabled' &&
    a.available &&
    a.manifest.agent &&
    a.manifest.contributes?.main?.kind === 'chat'
      ? [{ id: a.id, name: a.manifest.contributes.main.title ?? a.manifest.name }]
      : [],
  );
  return {
    manifest,
    readManifest,
    openSettings,
    closeSettings,
    openDocs,
    openHelp,
    openMarket,
    openAccount,
    askIn,
  };
}

export type PagesState = ReturnType<typeof usePages>;
