import { PermissionCard } from '@hearthscale/ui';

// The gate: dashed border because nothing has happened yet. Enter grants,
// Escape declines — the key chips on the buttons say so.

const stage: React.CSSProperties = { width: 520 };
const chip: React.CSSProperties = {
  fontFamily: 'var(--font-mono)',
  fontSize: 'var(--fs-cap)',
  padding: '1px 6px',
  borderRadius: 'var(--r-ctl)',
  background: 'var(--hov)',
};

/** The canonical ask: what will happen, in a sentence, with the path in mono. */
export function FileWrite() {
  return (
    <div className="hs-shell" style={stage}>
      <PermissionCard label="PERMISSION · FILE WRITE" onAccept={() => {}} onDecline={() => {}}>
        The agent wants to write <span style={chip}>~/Documents/Quarterly/notes.md</span>.
      </PermissionCard>
    </div>
  );
}

/** With the reason the ask reached the user, and the durable allowance the
 *  card offers beside the two answers. */
export function WithReviewAndGrant() {
  return (
    <div className="hs-shell" style={stage}>
      <PermissionCard
        label="PERMISSION · RUN COMMAND"
        detail="The review sent this to you: it deletes a directory outside the session's roots."
        extra={
          <span
            className="hs-glassbtn hs-hovink hs-inkmut"
            style={{ padding: '5px 12px', fontSize: 'var(--fs-sm)', cursor: 'pointer' }}
          >
            Always allow in this folder
          </span>
        }
        onAccept={() => {}}
        onDecline={() => {}}
      >
        The agent wants to run <span style={chip}>rm -rf build</span>.
      </PermissionCard>
    </div>
  );
}
