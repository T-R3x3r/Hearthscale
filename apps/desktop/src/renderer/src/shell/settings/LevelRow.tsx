/**
 * The settings row that sets a permission level: the global one with no
 * `app`, an app's own with one. The control is a mark, so the row names in
 * words the level actually in force.
 */
import type { LevelState, PermissionLevel } from '@hearthscale/contract';
import { HelpTip, PermissionLevelControl, PERMISSION_LEVEL_LABELS } from '@hearthscale/ui';
import { levelOf } from '../../levels.ts';

const HELP = 'How much runs without asking. This covers every app; an app can set its own.';

export function LevelRow({
  app,
  levels,
  enforced,
  onChange,
  helpOpen,
}: {
  /** Absent for the global level. */
  app?: string;
  levels: LevelState;
  enforced: boolean;
  onChange: (level: PermissionLevel | null) => void;
  /** The documentation behind the row, on the one row that offers it. */
  helpOpen?: () => void;
}) {
  const { own, inForce } = levelOf(levels, app);
  return (
    <div
      className="hs-setrow"
      data-row={app ? `level-${app}` : 'level'}
      style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '13px 18px' }}
    >
      <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ fontSize: 'var(--fs-md)', color: 'var(--text)' }}>Permission level</span>
          {helpOpen && <HelpTip text={HELP} onOpen={helpOpen} />}
        </span>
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
