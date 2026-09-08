/**
 * The permission level as the surfaces read and write it. Every control
 * reads the one state, writes one assignment, and redraws when any surface
 * — this window's other pages, or a paired one — moves the level. The
 * menu's unfenced-shell line needs the machine's sandbox report, so the
 * same hook carries it.
 */
import { useCallback, useEffect, useState } from 'react';
import type { LevelState, PermissionLevel, SandboxCapabilities } from '@hearthscale/contract';
import { getHello, getLevel, setLevel } from './api.ts';
import type { EventFanout } from './events.ts';

/** Whether the machine holds a shell command's writes and network. */
export const sandboxEnforced = (sandbox: SandboxCapabilities | null | undefined): boolean =>
  sandbox?.fsWrite === 'enforced' && sandbox.net === 'enforced';

/** What a control sets and what its mark draws: the level of its own, `null`
 *  for an app that follows the global one, and the level actually in force.
 *  Without an `app` this is the global level, which owns itself. */
export const levelOf = (
  levels: LevelState,
  app?: string,
): { own: PermissionLevel | null; inForce: PermissionLevel } => {
  const own = app ? (levels.apps[app] ?? null) : levels.global;
  return { own, inForce: own ?? levels.global };
};

/** `subscribe` is the shell's event fan-out. The shell holds it directly;
 *  a view under the shell takes it from `PlatformEvents`. */
export function useLevels(subscribe: EventFanout): {
  levels: LevelState | null;
  enforced: boolean;
  /** The global level without an `app`; `null` returns an app to it. */
  set: (app: string | undefined, level: PermissionLevel | null) => void;
} {
  const [levels, setLevels] = useState<LevelState | null>(null);
  const [sandbox, setSandbox] = useState<SandboxCapabilities | null>(null);

  const refresh = useCallback(() => {
    void getLevel().then(setLevels);
  }, []);
  useEffect(refresh, [refresh]);
  useEffect(() => {
    void getHello()
      .then((hello) => setSandbox(hello.sandbox ?? null))
      .catch(() => {});
  }, []);
  useEffect(
    () =>
      subscribe((event) => {
        if (event.type === 'level/changed') refresh();
      }),
    [subscribe, refresh],
  );

  return {
    levels,
    enforced: sandboxEnforced(sandbox),
    set: (app, level) => void setLevel(app, level).then(setLevels),
  };
}
