/**
 * How a panel tab moves through its own history, so the pointer's back and
 * forward buttons mean the same thing whatever tab is on screen: a page
 * walks its pages, the tree walks the folders it came through, a view a
 * plugin brings walks whatever it has.
 *
 * It lives apart from the panel because the plugin runtime hands the hook
 * to plugins and the panel imports the runtime back.
 */
import { createContext, useContext, useEffect, useRef } from 'react';

export interface PanelHistory {
  back?: () => void;
  forward?: () => void;
}

/** Set by the panel around each tab's body; the default lets a body render
 *  outside a panel without knowing it. */
export const RegisterHistory = createContext<(history: PanelHistory | null) => void>(() => {});

/** A panel body declares the way back and the way forward. The handlers are
 *  read when the press arrives, so they may close over anything. */
export function usePanelHistory(history: PanelHistory): void {
  const register = useContext(RegisterHistory);
  const live = useRef(history);
  live.current = history;

  useEffect(() => {
    register({ back: () => live.current.back?.(), forward: () => live.current.forward?.() });
    return () => register(null);
  }, [register]);
}
