import { PermissionLevelControl } from '@hearthscale/ui';

// The control is the mark; the menu with the levels opens under it on a
// click.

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
      />
      <PermissionLevelControl
        scope="global"
        level="auto"
        inForce="auto"
        onChange={() => {}}
      />
      <PermissionLevelControl
        scope="global"
        level="skip"
        inForce="skip"
        onChange={() => {}}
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
        appName="Ash"
        level={null}
        inForce="auto"
        onChange={() => {}}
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
        appName="Ash"
        plain
        level="auto"
        inForce="auto"
        onChange={() => {}}
        dir="up"
      />
    </div>
  );
}

/** An app at Bypass all permissions: the name in the error colour with the
 *  warning mark; the composer's switch offers only the three levels. */
export function BypassAllPermissions() {
  return (
    <div className="hs-shell" style={row}>
      <PermissionLevelControl
        scope="app"
        appName="Ash"
        plain
        level="bypass"
        inForce="bypass"
        onChange={() => {}}
        dir="up"
      />
    </div>
  );
}

/** Auto while no model can review: the row is dimmed with the reason. */
export function AutoUnavailable() {
  return (
    <div className="hs-shell" style={row}>
      <PermissionLevelControl
        scope="global"
        level="manual"
        inForce="manual"
        autoUnavailable="No chat model is set and none is available on this computer."
        onChange={() => {}}
      />
    </div>
  );
}
