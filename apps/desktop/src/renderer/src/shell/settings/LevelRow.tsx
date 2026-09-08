/**
 * The settings row that sets a permission level: the global one with no
 * `app`, an app's own with one. The control is a mark, so the row names in
 * words the level actually in force.
 */
import type { LevelState, PermissionLevel } from '@hearthscale/contract';
import { PermissionLevelControl, PERMISSION_LEVEL_LABELS } from '@hearthscale/ui';
import { levelOf } from '../../levels.ts';

export function LevelRow({
  app,
  levels,
  enforced,
  onChange,
}: {
  /** Absent for the global level. */
  app?: string;
  levels: LevelState;
  enforced: boolean;
  onChange: (level: PermissionLevel | null) => void;
}) {
  const { own, inForce } = levelOf(levels, app);
  return (
    <div
      className="hs-setrow"
      data-row={app ? `level-${app}` : 'level'}
      style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '13px 2px' }}
    >
      <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ fontSize: 'var(--fs-md)', color: 'var(--text)' }}>Permission level</span>
        <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--mut)' }}>
          {own === null
            ? `Follows the global level (${PERMISSION_LEVEL_LABELS[inForce]})`
            : PERMISSION_LEVEL_LABELS[inForce]}
        </span>
      </span>
      <PermissionLevelControl
        scope={app ? 'app' : 'global'}
        level={own}
        inForce={inForce}
        onChange={onChange}
        sandboxEnforced={enforced}
      />
    </div>
  );
}
