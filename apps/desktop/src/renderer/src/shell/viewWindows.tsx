/**
 * The views this window draws in windows of their own: an app's view over
 * other programs, which the platform asks this window for, and a popover
 * that the tray's menu opens. This page opens each window itself with
 * `window.open`, once the main process knows what it holds, and draws the
 * view's frame into that window's document through a portal: the view is
 * framed, held to its policy and bridged by this page as in a tab, and
 * wears this window's look. The popovers the usable apps place name the
 * entries of the tray's menu.
 */
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import type { OverlayView } from '@hearthscale/contract';
import { ViewFrame } from '@hearthscale/ui';
import type { PlacedPopover, ViewPlacement } from '../../../main/view-windows.ts';
import { WornRoot } from '../worn-root.tsx';
import { useShell } from './context.ts';

/** A view in a window of its own: its app, its surface, the tool input it
 *  opens with, and the element of the window's document it is drawn in. */
interface Opened {
  id: string;
  kind: ViewPlacement['kind'];
  app: string;
  surface: string;
  input: Record<string, unknown>;
  root: HTMLElement;
}

/** The page of a view's window: the window page's style sheets, on a
 *  clear page. */
const PAGE_CLASS = 'hs-view-window-page';

let opened: Opened[] = [];
const listeners = new Set<() => void>();

function change(next: Opened[]): void {
  opened = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Gives a window's document this page's style sheets on a clear page,
 *  and answers the element the view is drawn in. */
function dress(page: Document): HTMLElement {
  for (const sheet of document.head.querySelectorAll('style, link[rel="stylesheet"]')) {
    const copy = sheet.cloneNode(true);
    if (copy instanceof HTMLLinkElement && sheet instanceof HTMLLinkElement) copy.href = sheet.href;
    page.head.append(copy);
  }
  page.documentElement.classList.add(PAGE_CLASS);
  return page.body;
}

/** Opens the window of a view and draws the view in it. */
async function open(view: Omit<Opened, 'root'>, placement: ViewPlacement): Promise<void> {
  await window.hearthscale.viewWindows.expect(view.id, placement);
  const child = window.open('about:blank', `hs-view:${view.id}`, '');
  if (!child) {
    window.hearthscale.viewWindows.close(view.id, null);
    throw new Error('the window of the view did not open');
  }
  change([...opened, { ...view, root: dress(child.document) }]);
}

/** Shows an app's view over other programs, as the platform asks. */
export function showOverlay(app: string, view: OverlayView): Promise<void> {
  return open(
    { id: view.overlay, kind: 'overlay', app, surface: view.surface, input: view.input },
    { kind: 'overlay', anchor: view.anchor, clickThrough: view.clickThrough },
  );
}

/** Closes a view's window; `reason` is what the platform hears for an
 *  overlay it did not close itself, null for one it closed. */
export function closeViewWindow(id: string, reason: string | null): void {
  change(opened.filter((o) => o.id !== id));
  window.hearthscale.viewWindows.close(id, reason);
}

function openPopover(app: string, surface: string): void {
  const id = `popover-${crypto.randomUUID()}`;
  open({ id, kind: 'popover', app, surface, input: {} }, { kind: 'popover' }).catch((e: unknown) =>
    console.error('the popover did not open', e),
  );
}

/** Draws every view in a window of its own, and names the popovers of the
 *  usable apps to the tray. */
export function ViewWindows() {
  const { platform, panels } = useShell();
  const shown = useSyncExternalStore(subscribe, () => opened);
  const { apps } = platform;
  const { views } = panels;
  const placed = useMemo(
    () =>
      apps
        .filter((a) => a.state === 'enabled' && a.available)
        .flatMap((a) =>
          (a.manifest.surfaces ?? []).flatMap((s): PlacedPopover[] =>
            s.kind === 'view' && s.placements.includes('popover')
              ? [{ app: a.id, appName: a.manifest.name, surface: s.id, title: s.title }]
              : [],
          ),
        ),
    [apps],
  );
  useEffect(() => window.hearthscale.viewWindows.popovers(placed), [placed]);
  useEffect(() => window.hearthscale.viewWindows.onPopover(openPopover), []);
  useEffect(
    () => window.hearthscale.viewWindows.onGone((id) => change(opened.filter((o) => o.id !== id))),
    [],
  );
  /** The tool the surface names, which its view opens with. */
  const toolOf = (o: Opened) => {
    const declared = apps
      .find((a) => a.id === o.app)
      ?.manifest.surfaces?.find((s) => s.id === o.surface);
    return declared?.kind === 'view' ? declared.tool : undefined;
  };
  return shown.map((o) => {
    const tool = toolOf(o);
    return createPortal(
      <WornRoot appearance={views.appearance} className="hs-view-window">
        <ViewFrame
          target={{ app: o.app, view: o.surface, arguments: o.input, ...(tool && { tool }) }}
          source={views}
          ownWindow={{
            kind: o.kind,
            fit: (size) => window.hearthscale.viewWindows.fit(o.id, size),
            close: () => closeViewWindow(o.id, 'the view asked to close'),
          }}
        />
      </WornRoot>,
      o.root,
      o.id,
    );
  });
}
