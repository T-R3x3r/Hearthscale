/**
 * The workspace: the view registry and the shell that renders the active
 * view. Chrome is offered, never imposed — the rail exists only once a
 * second view registers, and an immersive view owns the entire surface
 * with no chrome around it at all.
 */
import { useSyncExternalStore, type ComponentType, type ReactNode } from 'react';
import { IconButton } from '@hearthscale/ui';

export interface WorkspaceView {
  id: string;
  /** Rail tooltip and accessible name. */
  title: string;
  /** Rail glyph — an icon from @hearthscale/ui. */
  icon: ReactNode;
  component: ComponentType;
  /** An immersive view suppresses all shell chrome, the rail included,
   *  and lays out its whole surface itself. */
  immersive?: boolean;
}

let views: WorkspaceView[] = [];
let activeId: string | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emit(): void {
  for (const listener of listeners) listener();
}

/** Adds a view to the workspace; returns its removal, so a plugin's
 *  cleanup registry can unregister on disable. */
export function registerView(view: WorkspaceView): () => void {
  views = [...views, view];
  activeId ??= view.id;
  emit();
  return () => {
    views = views.filter((v) => v !== view);
    if (activeId === view.id) activeId = views[0]?.id ?? null;
    emit();
  };
}

export function activateView(id: string): void {
  if (!views.some((v) => v.id === id)) return;
  activeId = id;
  emit();
}

export function Workspace() {
  const list = useSyncExternalStore(subscribe, () => views);
  const active = useSyncExternalStore(subscribe, () => activeId);
  const view = list.find((v) => v.id === active) ?? list[0];
  if (!view) return null;
  const Body = view.component;

  // A single view is the whole product; the rail would be chrome with no
  // choice on it.
  if (view.immersive || list.length < 2) return <Body />;

  return (
    <div className="hs-workspace" style={{ display: 'flex', height: '100vh' }}>
      <nav
        className="hs-workspace-rail"
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 6,
          padding: '10px 7px',
          background: 'var(--side)',
          borderRight: '1px solid var(--line)',
        }}
      >
        {list.map((v) => (
          <IconButton
            key={v.id}
            aria-label={v.title}
            title={v.title}
            variant={v.id === view.id ? 'bordered' : 'ghost'}
            onClick={() => activateView(v.id)}
          >
            {v.icon}
          </IconButton>
        ))}
      </nav>
      <div style={{ flex: 1, minWidth: 0 }}>
        <Body />
      </div>
    </div>
  );
}
