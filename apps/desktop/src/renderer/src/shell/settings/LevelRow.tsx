/**
 * The row that sets a permission level: the level every app follows, or
 * one app's own. The App and Permissions pages share it; the control
 * offers the four levels and warns before Bypass all permissions.
 */
import type { LevelState, PermissionLevel } from '@hearthscale/contract';
import { InfoRow, PermissionLevelControl } from '@hearthscale/ui';

const HELP = 'How much runs without asking. This covers every app; an app can set its own.';

export function LevelRow({
  app,
  levels,
  onChange,
}: {
  /** The app whose own level this is; none for the global level. */
  app?: { id: string; name: string };
  levels: LevelState;
  onChange: (level: PermissionLevel | null) => void;
}) {
  const own = app ? (levels.apps[app.id] ?? null) : levels.global;
  const inForce = own ?? levels.global;
  const auto = levels.autoUnavailable ? { autoUnavailable: levels.autoUnavailable } : {};
  return (
    <InfoRow
      id={app ? `level-${app.id}` : 'level'}
      title="Permission level"
      {...(app
        ? { sub: own === null ? 'Follows the global level' : 'Set for this app' }
        : { help: HELP })}
      value={
        app ? (
          <PermissionLevelControl
            scope="app"
            appName={app.name}
            level={own}
            inForce={inForce}
            {...auto}
            onChange={onChange}
          />
        ) : (
          <PermissionLevelControl
            scope="global"
            level={own}
            inForce={inForce}
            {...auto}
            onChange={onChange}
          />
        )
      }
    />
  );
}
