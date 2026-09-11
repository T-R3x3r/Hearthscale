import { PermissionLevelControl } from '@hearthscale/ui';

// The control is the mark; the menu with the three levels and the two foot
// lines opens under it on a click.

const row: React.CSSProperties = {
  position: 'relative',
  display: 'flex',
  alignItems: 'center',
  gap: 18,
  padding: '8px 12px',
};

/** The three levels, as the global control sets them: the hand for
 *  Supervised, the filled shield for Auto, the open lock for Full access. */
export function Levels() {
  return (
    <div className="hs-shell" style={row}>
      <PermissionLevelControl
        scope="global"
        level="manual"
        inForce="manual"
        onChange={() => {}}
        sandboxEnforced
      />
      <PermissionLevelControl
        scope="global"
        level="auto"
        inForce="auto"
        onChange={() => {}}
        sandboxEnforced
      />
      <PermissionLevelControl
        scope="global"
        level="skip"
        inForce="skip"
        onChange={() => {}}
        sandboxEnforced
      />
    </div>
  );
}

/** An app with no level of its own follows the global one, and its mark is
 *  the mark of the level it follows. */
export function FollowingTheGlobalLevel() {
  return (
    <div className="hs-shell" style={row}>
      <PermissionLevelControl
        scope="app"
        level={null}
        inForce="auto"
        onChange={() => {}}
        sandboxEnforced
      />
    </div>
  );
}

/** In a composer, at the foot of the window, the menu rises instead. */
export function InTheComposer() {
  return (
    <div className="hs-shell" style={row}>
      <PermissionLevelControl
        scope="app"
        level="auto"
        inForce="auto"
        onChange={() => {}}
        sandboxEnforced={false}
        dir="up"
      />
    </div>
  );
}
