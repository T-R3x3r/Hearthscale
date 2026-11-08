/**
 * The apps' triggers this client hears, registered from the list of
 * triggers the window page reads, each fired on the platform with the
 * data of its kind, one fire of a trigger after the other. A hotkey that
 * fires only `pressed` is Electron's global shortcut; a held hotkey, a
 * program, a device in use and a device are the native helper's watches;
 * a system trigger reads Electron's power monitor and network state; a
 * tray item names its app before its own words. A held hotkey that is
 * down fires `released` also when it goes, its keys change, the hotkeys
 * are suspended or the helper ends. A trigger that cannot be registered
 * is answered back with the reason, and the answer is told again when the
 * helper's changes.
 */
import { globalShortcut, net, powerMonitor, type MenuItemConstructorOptions } from 'electron';
import type { Client } from '@hearthscale/client';
import {
  heldByHooks,
  type HotkeyFire,
  type SystemEvent,
  type SystemFire,
  type TriggerDeclaration,
  type TriggerState,
} from '@hearthscale/contract';
import type { Helper, HelperFire, HelperWatch, Refused } from './helper.ts';
import { platform } from './platform/index.ts';

/** A trigger that could not be registered, and why. */
export interface Unregistered {
  app: string;
  name: string;
  reason: string;
}

/** How often the idle time, the power source and the network are read
 *  while a system trigger hears them. */
const SYSTEM_POLL_MS = 1000;

type SystemTrigger = Extract<TriggerDeclaration, { kind: 'system' }>;

/** A trigger's name among all apps' triggers. */
function watchOf(state: TriggerState): string {
  return `${state.app}/${state.trigger.name}`;
}

/** Whether a hotkey fires `released` and `cancelled` of its own. */
function holds(state: TriggerState): boolean {
  return state.trigger.kind === 'hotkey' && state.trigger.hold === true;
}

/** The keys of a held hotkey's watch; none for any other watch. */
function heldKeys(asked: HelperWatch | undefined): string | undefined {
  return asked?.kind === 'hotkey' ? asked.keys : undefined;
}

export class Triggers {
  private shortcuts: string[] = [];
  /** The triggers refused here, beside the helper's answer. */
  private refused: Unregistered[] = [];
  /** The helper's watches by name, and the ones it refused. */
  private watched = new Map<string, { state: TriggerState; asked: HelperWatch }>();
  private helperRefused: Refused = {};
  /** The person recorded keys, which answers a question they refused before. */
  private recorded = false;
  /** The held hotkeys down now, by name. */
  private readonly pressed = new Map<string, TriggerState>();
  /** The last fire of each trigger on its way, by name. */
  private readonly sending = new Map<string, Promise<void>>();
  /** The list the window gave last. */
  private states: TriggerState[] = [];
  /** Whether the hotkeys are let go while the person records keys. */
  private suspended = false;
  /** The registrations, one after the other. */
  private registering: Promise<Unregistered[]> = Promise.resolve([]);
  private readonly system: SystemTriggers;

  constructor(
    private readonly client: () => Client | null,
    private readonly trayItems: (items: MenuItemConstructorOptions[]) => void,
    private readonly helper: Helper,
    /** Hears the triggers not registered once the helper's answer changes. */
    changed: (unregistered: Unregistered[]) => void,
  ) {
    helper.hearWatches({
      fired: (watch, data) => this.heard(watch, data),
      ended: () => this.letGo(() => true),
      changed: (refused) => {
        this.helperRefused = refused;
        changed(this.unregistered());
      },
    });
    this.system = new SystemTriggers((state, data) => this.fire(state, data));
  }

  /** Registers the triggers of the list in place of the last list's;
   *  answers the triggers it could not register. */
  set(states: TriggerState[]): Promise<Unregistered[]> {
    this.states = states;
    return this.register();
  }

  /** Registers the triggers again, after a change of what the system lets
   *  them hear; answers the triggers it could not register. */
  refresh(): Promise<Unregistered[]> {
    return this.register();
  }

  /** Lets go of every hotkey while the person records keys, so a press
   *  of keys a hotkey holds reaches the window; registers them again
   *  after, once `recorded` says whether keys were recorded. */
  async suspend(on: boolean, recorded: boolean): Promise<void> {
    this.suspended = on;
    if (recorded) this.recorded = true;
    await this.register();
  }

  stop(): void {
    this.letGo(() => true);
    for (const keys of this.shortcuts) globalShortcut.unregister(keys);
    this.shortcuts = [];
    this.system.stop();
  }

  private register(): Promise<Unregistered[]> {
    const next = () => this.registered(this.states);
    this.registering = this.registering.then(next, next);
    return this.registering;
  }

  private async registered(states: TriggerState[]): Promise<Unregistered[]> {
    for (const keys of this.shortcuts) globalShortcut.unregister(keys);
    this.shortcuts = [];
    const refused: Unregistered[] = [];
    const refuse = (state: TriggerState, reason: string) =>
      refused.push({ app: state.app, name: state.trigger.name, reason });
    const watches: HelperWatch[] = [];
    const watched = new Map<string, { state: TriggerState; asked: HelperWatch }>();
    const watch = (state: TriggerState, asked: HelperWatch) => {
      watches.push(asked);
      watched.set(asked.watch, { state, asked });
    };
    const shortcuts: { state: TriggerState; keys: string }[] = [];
    const system: { state: TriggerState; trigger: SystemTrigger }[] = [];
    for (const state of states) {
      const { trigger, keys } = state;
      const name = watchOf(state);
      switch (trigger.kind) {
        case 'hotkey':
          if (!keys || state.takenBy || this.suspended) break;
          if (trigger.armed === false && !state.armed) break;
          if (trigger.hold === true || heldByHooks(keys) || platform.hotkeysThroughHelper()) {
            watch(state, { kind: 'hotkey', watch: name, keys });
          } else shortcuts.push({ state, keys });
          break;
        case 'program':
          watch(state, {
            kind: 'program',
            watch: name,
            events: trigger.events,
            ...(trigger.programs && { programs: trigger.programs }),
          });
          break;
        case 'device-in-use':
          watch(state, { kind: 'device-in-use', watch: name, devices: trigger.devices });
          break;
        case 'device':
          watch(state, { kind: 'device', watch: name, filters: trigger.filters });
          break;
        case 'system': {
          const reason = trigger.events
            .map((event) => platform.systemEventReason(event))
            .find((r) => r !== null);
          if (reason) refuse(state, reason);
          else system.push({ state, trigger });
          break;
        }
        case 'tray':
        case 'inbound':
        case 'time':
        case 'folder':
        case 'event':
          break;
      }
    }
    this.letGo(
      (name) => heldKeys(watched.get(name)?.asked) !== heldKeys(this.watched.get(name)?.asked),
    );
    this.system.set(system);
    this.trayItems(
      states.flatMap((state) =>
        state.trigger.kind === 'tray'
          ? [{ label: `${state.appName}: ${state.trigger.title}`, click: () => this.fire(state) }]
          : [],
      ),
    );
    this.refused = refused;
    this.watched = watched;
    const needsKeys = watches.some((asked) => asked.kind === 'hotkey');
    const noKeys = needsKeys ? await platform.heldKeysReason(this.recorded) : null;
    this.recorded = false;
    this.helperRefused = await this.helper.watch(
      noKeys ? watches.filter((asked) => asked.kind !== 'hotkey') : watches,
    );
    if (noKeys) {
      for (const asked of watches) {
        if (asked.kind === 'hotkey') this.helperRefused[asked.watch] = noKeys;
      }
    }
    // The helper's answer comes after it let go of the keys of the held
    // hotkeys that went, which a hotkey here may take.
    for (const { state, keys } of shortcuts) {
      if (globalShortcut.register(keys, () => this.fire(state, { phase: 'pressed' }))) {
        this.shortcuts.push(keys);
      } else {
        refuse(state, 'Another program holds these keys.');
      }
    }
    return this.unregistered();
  }

  /** A watch of the helper fired. A held hotkey fires `pressed` only while
   *  it is up, and `released` or `cancelled` only while it is down. A key
   *  alone on a hotkey that is not held fires `pressed` when it comes up,
   *  which a second key going down rules out. */
  private heard(watch: string, data: HelperFire): void {
    const state = this.watched.get(watch)?.state;
    if (!state) return;
    if (!('phase' in data)) {
      this.fire(state, data);
      return;
    }
    if (data.phase === 'pressed') {
      if (this.pressed.has(watch)) return;
      this.pressed.set(watch, state);
    } else if (!this.pressed.delete(watch)) {
      return;
    }
    if (holds(state)) this.fire(state, data);
    else if (data.phase === 'released') this.fire(state, { phase: 'pressed' });
  }

  /** Fires `released` for each held hotkey down now that `goes` names. */
  private letGo(goes: (watch: string) => boolean): void {
    for (const [watch, state] of this.pressed) {
      if (!goes(watch)) continue;
      this.pressed.delete(watch);
      if (holds(state)) this.fire(state, { phase: 'released' });
    }
  }

  /** Fires a trigger on the platform once its last fire has been sent. */
  private fire(state: TriggerState, data?: HotkeyFire | HelperFire | SystemFire): void {
    const name = watchOf(state);
    const sent = (this.sending.get(name) ?? Promise.resolve())
      .then(() => this.client()?.triggers.fire(state.app, state.trigger.name, data))
      .catch((e: unknown) => console.error(`triggers: ${name}`, e))
      .then(() => {
        if (this.sending.get(name) === sent) this.sending.delete(name);
      });
    this.sending.set(name, sent);
  }

  private unregistered(): Unregistered[] {
    return [
      ...this.refused,
      ...Object.entries(this.helperRefused).flatMap(([watch, reason]) => {
        const state = this.watched.get(watch)?.state;
        return state ? [{ app: state.app, name: state.trigger.name, reason }] : [];
      }),
    ];
  }
}

/**
 * The system triggers: lock, unlock, sleep and wake as Electron's power
 * monitor tells them; idle and active against each trigger's
 * `idleSeconds`, the power source and the network, read each
 * `SYSTEM_POLL_MS` while a trigger hears them. The state when a trigger
 * is registered fires nothing.
 */
class SystemTriggers {
  private triggers: { state: TriggerState; trigger: SystemTrigger }[] = [];
  /** Whether each trigger with `idleSeconds` counts the computer idle. */
  private idle = new Map<string, boolean>();
  private battery = false;
  private online = false;
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly fire: (state: TriggerState, data: SystemFire) => void) {
    const told = (event: SystemEvent) => () => this.heard({ event });
    powerMonitor.on('lock-screen', told('lock'));
    powerMonitor.on('unlock-screen', told('unlock'));
    powerMonitor.on('suspend', told('sleep'));
    powerMonitor.on('resume', told('wake'));
  }

  set(triggers: { state: TriggerState; trigger: SystemTrigger }[]): void {
    this.triggers = triggers;
    const idleTime = powerMonitor.getSystemIdleTime();
    this.idle = new Map(
      triggers.flatMap(({ state, trigger }) =>
        trigger.idleSeconds === undefined
          ? []
          : [[watchOf(state), idleTime >= trigger.idleSeconds]],
      ),
    );
    this.battery = powerMonitor.isOnBatteryPower();
    this.online = net.isOnline();
    const polled: SystemEvent[] = ['idle', 'active', 'power', 'network'];
    const polls = triggers.some(({ trigger }) => trigger.events.some((e) => polled.includes(e)));
    if (polls && !this.timer) this.timer = setInterval(() => this.poll(), SYSTEM_POLL_MS);
    if (!polls) this.stop();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private heard(data: SystemFire): void {
    for (const { state, trigger } of this.triggers) {
      if (trigger.events.includes(data.event)) this.fire(state, data);
    }
  }

  private poll(): void {
    const idleTime = powerMonitor.getSystemIdleTime();
    for (const { state, trigger } of this.triggers) {
      if (trigger.idleSeconds === undefined) continue;
      const idle = idleTime >= trigger.idleSeconds;
      if (idle === this.idle.get(watchOf(state))) continue;
      this.idle.set(watchOf(state), idle);
      const event = idle ? 'idle' : 'active';
      if (trigger.events.includes(event)) this.fire(state, { event });
    }
    const battery = powerMonitor.isOnBatteryPower();
    if (battery !== this.battery) {
      this.battery = battery;
      this.heard({ event: 'power', power: battery ? 'battery' : 'ac' });
    }
    const online = net.isOnline();
    if (online !== this.online) {
      this.online = online;
      this.heard({ event: 'network', online });
    }
  }
}
