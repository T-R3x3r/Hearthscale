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
import { usePlatformEvent } from './events.ts';

/** Whether the machine holds a shell command's writes and network. */
export const sandboxEnforced = (sandbox: SandboxCapabilities | null | undefined): boolean =>
  sandbox?.fsWrite === 'enforced' && sandbox.net === 'enforced';

export function useLevels(): {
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
  usePlatformEvent('level/changed', refresh);

  return {
    levels,
    enforced: sandboxEnforced(sandbox),
    set: (app, level) => void setLevel(app, level).then(setLevels),
  };
}
