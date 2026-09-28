/**
 * The window's one platform event stream, offered to whatever draws state
 * another surface can change. The shell holds the single subscription and
 * publishes this fan-out; a component that only needs to redraw takes the
 * hook instead of a second connection.
 */
import { createContext, useContext, useEffect, useRef } from 'react';
import type { PlatformEvent } from '@hearthscale/contract';

export type EventFanout = (listener: (event: PlatformEvent) => void) => () => void;

/** Set by the shell around the views that read it; the default lets a view
 *  render outside the shell without knowing it. */
export const PlatformEvents = createContext<EventFanout>(() => () => {});

/** Runs `onEvent` for every event of the named types. The types and the
 *  handler are read when the event arrives, so they may close over
 *  anything. */
export function usePlatformEvent(types: PlatformEvent['type'][], onEvent: () => void): void {
  const subscribe = useContext(PlatformEvents);
  const live = useRef({ types, onEvent });
  live.current = { types, onEvent };

  useEffect(() => {
    return subscribe((event) => {
      if (live.current.types.includes(event.type)) live.current.onEvent();
    });
  }, [subscribe]);
}
