/**
 * The window's part of the triggers: it reads the apps' triggers when it
 * attaches and when an app changes, has the main process register their
 * hotkeys and tray items, and keeps the list, with the hotkeys another
 * program holds, for each app's Settings page.
 */
import { useEffect, useState } from 'react';
import type { PlatformEvent, TriggerState } from '@hearthscale/contract';
import { client } from '../platform.ts';
import type { PlatformState } from './platform.ts';

export interface TriggersWindow {
  states: TriggerState[];
  /** Why a hotkey is not registered, by `<app>/<name>`. */
  unregistered: Record<string, string>;
}

export function useTriggers({ platform }: { platform: PlatformState }): TriggersWindow {
  const [held, setHeld] = useState<TriggersWindow>({ states: [], unregistered: {} });
  const { subscribeTurn, daemon } = platform;
  const instance = daemon?.kind === 'running' ? daemon.instanceId : null;

  useEffect(() => {
    if (!instance) return;
    let current = true;
    const read = async () => {
      const states = await client.triggers.list();
      const unregistered = await window.hearthscale.triggers.set(states);
      if (!current) return;
      setHeld({
        states,
        unregistered: Object.fromEntries(unregistered.map((u) => [`${u.app}/${u.name}`, u.reason])),
      });
    };
    const again = () => void read().catch(() => {});
    again();
    const off = subscribeTurn((event: PlatformEvent) => {
      if (event.type === 'app.changed' || event.type === 'resync') again();
    });
    return () => {
      current = false;
      off();
    };
  }, [subscribeTurn, instance]);

  return held;
}
