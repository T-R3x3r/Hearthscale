/**
 * The apps' hotkeys and tray items, registered from the list of triggers
 * the window page reads, each press fired on the platform. A hotkey that
 * another program already holds is answered back as not registered. A
 * tray item names its app before its own words.
 */
import { globalShortcut, type MenuItemConstructorOptions } from 'electron';
import type { Client } from '@hearthscale/client';
import type { TriggerState } from '@hearthscale/contract';

/** A trigger that could not be registered, and why. */
export interface Unregistered {
  app: string;
  name: string;
  reason: string;
}

export class TriggerKeys {
  private held: string[] = [];

  constructor(
    private readonly client: () => Client | null,
    private readonly trayItems: (items: MenuItemConstructorOptions[]) => void,
  ) {}

  private fire(state: TriggerState) {
    void this.client()
      ?.triggers.fire(state.app, state.trigger.name)
      .catch((e: unknown) => console.error(`triggers: ${state.app} ${state.trigger.name}`, e));
  }

  /** Registers the hotkeys and the tray items of the list in place of the
   *  last list's; answers the hotkeys another program holds. */
  set(states: TriggerState[]): Unregistered[] {
    for (const keys of this.held) globalShortcut.unregister(keys);
    this.held = [];
    const unregistered: Unregistered[] = [];
    for (const state of states) {
      const { trigger } = state;
      if (trigger.kind !== 'hotkey' || state.takenBy) continue;
      if (globalShortcut.register(trigger.keys, () => this.fire(state))) {
        this.held.push(trigger.keys);
      } else {
        unregistered.push({
          app: state.app,
          name: trigger.name,
          reason: 'Another program holds these keys.',
        });
      }
    }
    this.trayItems(
      states.flatMap((state) =>
        state.trigger.kind === 'tray'
          ? [{ label: `${state.appName}: ${state.trigger.title}`, click: () => this.fire(state) }]
          : [],
      ),
    );
    return unregistered;
  }

  stop(): void {
    for (const keys of this.held) globalShortcut.unregister(keys);
    this.held = [];
  }
}
