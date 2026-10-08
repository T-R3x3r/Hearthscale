/**
 * The sheet the person gives a room's ticket in, when a view of an app
 * asks to join a room or a `hearthscale://join` link opens: the one way a
 * ticket reaches the platform, so the room an app joins is always one the
 * person gave it. A view's ask starts empty for the person to paste in; a
 * link's starts with its ticket, and the person still presses Join. The
 * shell draws the sheet over every app frame, at every level, as it draws
 * the system's folder picker; one ticket is asked for at a time.
 */
import { useCallback, useRef, useState } from 'react';
import { ShellTextSheet } from '@hearthscale/ui';
import { useShell } from './context.ts';
import type { PlatformState } from './platform.ts';

/** A ticket asked for: the app that joins, by name, the ticket the sheet
 *  starts with, and where the person's answer goes. */
interface Asked {
  name: string;
  ticket: string;
  answer: (ticket: string | null) => void;
}

export function useTickets({ platform }: { platform: PlatformState }) {
  const [asked, setAsked] = useState<Asked | null>(null);
  const open = useRef(false);
  const { appsRef } = platform;

  /** The ticket the person gives for an app, starting from `ticket`;
   *  null when they cancel. */
  const ask = useCallback(
    (app: string, ticket = '') =>
      new Promise<string | null>((resolve, reject) => {
        if (open.current) {
          reject(new Error('the person is giving the ticket of another room'));
          return;
        }
        open.current = true;
        setAsked({
          name: appsRef.current.find((a) => a.id === app)?.manifest.name ?? app,
          ticket,
          answer: (ticket) => {
            open.current = false;
            setAsked(null);
            resolve(ticket);
          },
        });
      }),
    [appsRef],
  );
  return { asked, ask };
}

export type TicketsState = ReturnType<typeof useTickets>;

export function TicketSheet() {
  const { asked } = useShell().tickets;
  if (!asked) return null;
  return (
    <ShellTextSheet
      title={`Join a room with ${asked.name}`}
      placeholder="Paste the room's ticket"
      initial={asked.ticket}
      action="Join"
      onSave={(text) => asked.answer(text.trim() || null)}
      onCancel={() => asked.answer(null)}
    />
  );
}
