/**
 * The modes of the window: Settings, the documentation and the
 * Marketplace each take the side column and the inner window while open,
 * and opening one ends the others. The account page opens from here too.
 */
import { useEffect, useRef, useState } from 'react';
import { client } from '../platform.ts';
import { problemWords } from './words.ts';
import { fetchManifest, type DocsManifest } from './docs/manifest.ts';
import type { DocsTarget } from './docs/targets.ts';
import { navPage } from './settings/corePages.tsx';
import { searchSettings, useSettingsIndex } from './settings/search.ts';
import type { FrameState } from './frame.ts';
import type { PlatformState } from './platform.ts';

export function useModes({ platform, frame }: { platform: PlatformState; frame: FrameState }) {
  const { apps, subscribeTurn } = platform;
  const { collapsed, setCollapsed } = frame;
  const [settings, setSettings] = useState<{ page: string; query: string } | null>(null);
  /** The documentation on screen, over whatever was there. */
  const [docs, setDocs] = useState<DocsTarget | null>(null);
  /** The Marketplace mode: the browse screen, or one entry's page. */
  const [market, setMarket] = useState<{ id: string | null } | null>(null);
  const [docsQuery, setDocsQuery] = useState('');
  const [manifest, setManifest] = useState<DocsManifest | 'failed' | null>(null);
  const lastSettingsPage = useRef('general');

  const closeSettings = () => setSettings(null);
  // The documentation's chapters have no icons for a rail, so the mode
  // opens with the sidebar wide.
  const collapsedBeforeDocs = useRef<boolean | null>(null);
  const openDocs = (target: DocsTarget) => {
    if (!docs) collapsedBeforeDocs.current = collapsed;
    setDocs(target);
    setDocsQuery('');
    setCollapsed(false);
  };
  const closeDocs = () => {
    setDocs(null);
    if (collapsedBeforeDocs.current !== null) setCollapsed(collapsedBeforeDocs.current);
    collapsedBeforeDocs.current = null;
  };
  /** Ends whichever mode is on screen; the documentation gives the rail
   *  back as it found it. */
  const leaveModes = () => {
    closeDocs();
    setSettings(null);
    setMarket(null);
  };
  // Settings is a mode of the window: the sidebar becomes its nav and the
  // body its pages. The gear reopens the page last visited.
  const openSettings = (page?: string) => {
    if (page) lastSettingsPage.current = page;
    leaveModes();
    setSettings({ page: lastSettingsPage.current, query: '' });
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
  // The Marketplace is a mode of the window like the documentation, with
  // the ordinary sidebar standing and nothing in it marked: what was open
  // stays remembered, and picking any app or session there ends the mode.
  const openMarket = (id: string | null = null) => {
    leaveModes();
    setMarket({ id });
  };
  const closeMarket = () => setMarket(null);
  const readManifest = () => {
    setManifest(null);
    fetchManifest().then(setManifest, () => setManifest('failed'));
  };
  // The manifest is read when the documentation first opens, and again
  // only on demand.
  useEffect(() => {
    if (docs && manifest === null) readManifest();
  }, [docs]);
  const setSettingsPage = (page: string) => {
    lastSettingsPage.current = page;
    setSettings({ page, query: '' });
  };
  const setSettingsQuery = (query: string) => setSettings((s) => (s ? { ...s, query } : s));
  const settingsIndex = useSettingsIndex(settings?.page ?? null, apps, subscribeTurn);
  const settingsHits = settings?.query.trim()
    ? searchSettings(settingsIndex.hits, settings.query)
    : null;
  const settingsPages = settingsHits ? new Set(settingsHits.map((h) => navPage(h.page))) : null;
  const inMode = !docs && !market && !settings;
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
    settings,
    docs,
    setDocs,
    market,
    setMarket,
    docsQuery,
    setDocsQuery,
    manifest,
    readManifest,
    closeSettings,
    openDocs,
    closeDocs,
    leaveModes,
    openSettings,
    openAccount,
    openMarket,
    closeMarket,
    setSettingsPage,
    setSettingsQuery,
    settingsIndex,
    settingsHits,
    settingsPages,
    inMode,
    askIn,
  };
}

export type ModesState = ReturnType<typeof useModes>;
