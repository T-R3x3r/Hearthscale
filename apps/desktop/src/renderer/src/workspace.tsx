/**
 * The view registry: plugins register full-surface views here and the
 * shell renders the active one inside the inner window. Registration is
 * hot in both directions — the returned function unregisters.
 */
import { useSyncExternalStore, type ComponentType, type ReactNode } from 'react';

export interface WorkspaceView {
  id: string;
  /** Sidebar tooltip and accessible name. */
  title: string;
  /** Sidebar glyph — an icon component or a plugin's own logo node. */
  icon: ReactNode;
  component: ComponentType;
  /** An immersive view owns the whole inner window with no header. */
  immersive?: boolean;
}

let views: WorkspaceView[] = [];
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emit(): void {
  for (const listener of listeners) listener();
}

/** Adds a view; returns its removal, so a plugin's cleanup registry can
 *  unregister on disable. */
export function registerView(view: WorkspaceView): () => void {
  views = [...views, view];
  emit();
  return () => {
    views = views.filter((v) => v !== view);
    emit();
  };
}

export function getViews(): WorkspaceView[] {
  return views;
}

export function useViews(): WorkspaceView[] {
  return useSyncExternalStore(subscribe, getViews);
}
