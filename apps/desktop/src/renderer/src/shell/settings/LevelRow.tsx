/**
 * The row that sets a permission level: the level every app follows, or
 * one app's own. The App and Permissions pages share it; on the App page
 * the control also offers Bypass all permissions, behind its warning. A
 * pick goes to the daemon from here; a refused pick shows its refusal
 * until the next pick or until the level moves.
 */
import { useEffect, useState } from 'react';
import type { LevelState } from '@hearthscale/contract';
import { InfoRow, PermissionLevelControl, SettingsNote } from '@hearthscale/ui';
import { client } from '../../platform.ts';
import { levelChanged } from '../telemetry.ts';
import { problemWords } from '../words.ts';

const HELP =
  'How much runs without asking. It applies to every app, unless you set a different level in the app’s settings.';

export function LevelRow({
  app,
  levels,
  bypass = false,
}: {
  /** The app whose own level this is; none for the global level. */
  app?: { id: string; name: string };
  levels: LevelState;
  /** Offers Bypass all permissions, as the app's settings page does. */
  bypass?: boolean;
}) {
  const own = app ? (levels.apps[app.id] ?? null) : levels.global;
  const inForce = own ?? levels.global;
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => setProblem(null), [own, inForce]);
  return (
    <>
      <InfoRow
        id={app ? `level-${app.id}` : 'level'}
        title="Permission level"
        {...(app
          ? { sub: own === null ? 'Follows the global level' : 'Set for this app' }
          : { help: HELP })}
        value={
          <PermissionLevelControl
            {...(app
              ? { scope: 'app' as const, appName: app.name, bypass }
              : { scope: 'global' as const })}
            level={own}
            inForce={inForce}
            {...(levels.autoUnavailable && { autoUnavailable: levels.autoUnavailable })}
            onChange={(level) => {
              setProblem(null);
              void client.levels
                .set(app?.id, level)
                .then(() => levelChanged(app !== undefined, level))
                .catch((e: unknown) => setProblem(problemWords(e)));
            }}
          />
        }
      />
      {problem && <SettingsNote tone="bad">{problem}</SettingsNote>}
    </>
  );
}
