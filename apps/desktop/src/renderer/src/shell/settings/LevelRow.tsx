/**
 * The row that sets a permission level: the level every app follows, or
 * one app's own. The App and Permissions pages share it; the control
 * offers the four levels and warns before Bypass all permissions, and a
 * pick goes to the daemon from here.
 */
import type { LevelState } from '@hearthscale/contract';
import { InfoRow, PermissionLevelControl } from '@hearthscale/ui';
import { client } from '../../platform.ts';

const HELP = 'How much runs without asking. This covers every app; an app can set its own.';

export function LevelRow({
  app,
  levels,
}: {
  /** The app whose own level this is; none for the global level. */
  app?: { id: string; name: string };
  levels: LevelState;
}) {
  const own = app ? (levels.apps[app.id] ?? null) : levels.global;
  return (
    <InfoRow
      id={app ? `level-${app.id}` : 'level'}
      title="Permission level"
      {...(app
        ? { sub: own === null ? 'Follows the global level' : 'Set for this app' }
        : { help: HELP })}
      value={
        <PermissionLevelControl
          {...(app ? { scope: 'app' as const, appName: app.name } : { scope: 'global' as const })}
          level={own}
          inForce={own ?? levels.global}
          {...(levels.autoUnavailable && { autoUnavailable: levels.autoUnavailable })}
          onChange={(level) => void client.levels.set(app?.id, level).catch(() => {})}
        />
      }
    />
  );
}
