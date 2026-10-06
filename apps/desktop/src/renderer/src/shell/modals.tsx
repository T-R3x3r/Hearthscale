/**
 * The modals over the tiles: a tab holds at most one, either a view of an
 * app, which a view of that app opens and closes, or which a settings
 * button opens on the view its result names; or a result's view of the
 * tab's transcript, which the person moved over the chat. While a modal
 * covers a tab, the requests that would dock in the tab float over its
 * tile, above the modal. A modal goes with its tab.
 */
import { useEffect, useState } from 'react';
import { ViewModal, type TabViewTarget } from '@hearthscale/ui';
import { useShell } from './context.ts';
import { dropKey, type PlatformState } from './platform.ts';
import { KeptModal } from './transcriptViews.tsx';
import { shownTiles } from './workspace/model.ts';
import type { WorkspaceHook } from './workspace/useWorkspace.ts';

/** One modal, under a key of its own, so a modal that takes another's
 *  place loads anew: the view it shows, or a result's view of the tab's
 *  transcript, which keeps its own frame. */
type Modal = { key: string } & ({ target: TabViewTarget } | { kept: true });

export function useModals({
  platform,
  workspace,
}: {
  platform: PlatformState;
  workspace: WorkspaceHook;
}) {
  const [held, setHeld] = useState<Record<string, Modal>>({});
  const tabs = workspace.state.tabs;
  useEffect(() => {
    setHeld((m) => {
      const gone = Object.keys(m).filter((tab) => !(tab in tabs));
      return gone.reduce((left, tab) => dropKey(left, tab), m);
    });
  }, [tabs]);

  /** Shows a view in a modal over a tab, in place of the one it holds. */
  const open = (tab: string, target: TabViewTarget) =>
    setHeld((m) => ({ ...m, [tab]: { key: crypto.randomUUID(), target } }));
  /** Holds a modal over a tab for a result's view of its transcript. */
  const openKept = (tab: string) =>
    setHeld((m) => ({ ...m, [tab]: { key: crypto.randomUUID(), kept: true } }));
  const close = (tab: string) => setHeld((m) => (tab in m ? dropKey(m, tab) : m));
  /** Shows a view surface an app places in a modal over a tab, with its
   *  input; answers why it cannot, or null. */
  const openSurface = (
    tab: string,
    app: string,
    surface: string,
    input: Record<string, unknown>,
  ): string | null => {
    const record = platform.appsRef.current.find((a) => a.id === app);
    const declared = record?.manifest.surfaces?.find(
      (s) => s.id === surface && s.placements.includes('modal'),
    );
    if (!record || declared?.kind !== 'view') {
      return `${record?.manifest.name ?? app} places no view "${surface}" in a modal`;
    }
    open(tab, {
      app,
      view: surface,
      arguments: input,
      ...(declared.tool && { tool: declared.tool }),
    });
    return null;
  };
  return {
    /** The modal over a tab, or null. */
    of: (tab: string): Modal | null => held[tab] ?? null,
    open,
    openKept,
    openSurface,
    close,
  };
}

export type ModalsState = ReturnType<typeof useModals>;

/** The modal over a tab, when it holds one. */
export function TabModal({ tab }: { tab: string }) {
  const { modals, panels, workspace } = useShell();
  const modal = modals.of(tab);
  if (!modal) return null;
  const keyed = shownTiles(workspace.state).find((t) => t.id === workspace.focus)?.active === tab;
  if ('kept' in modal) return <KeptModal key={modal.key} tab={tab} keyed={keyed} />;
  return (
    <ViewModal
      key={modal.key}
      target={modal.target}
      source={panels.views}
      keyed={keyed}
      modal={{
        open: (surface, input) => modals.openSurface(tab, modal.target.app, surface, input),
        close: () => modals.close(tab),
      }}
    />
  );
}
