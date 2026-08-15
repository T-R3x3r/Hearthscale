import { PermissionCard, GuardIcon } from '@hearthscale/ui';

// The gate: dashed border because nothing has happened yet. Enter grants,
// Escape declines — the key chips on the buttons say so.

const stage: React.CSSProperties = { width: 520 };
const path: React.CSSProperties = {
  fontFamily: 'var(--font-mono)',
  fontSize: '0.92em',
  color: 'var(--fg)',
};

/** The canonical ask: scope in a sentence, the path in mono. */
export function WriteAccess() {
  return (
    <div style={stage}>
      <PermissionCard
        icon={<GuardIcon size={20} />}
        label="Permission · read + write"
        onAccept={() => {}}
        onDecline={() => {}}
      >
        Let the agent read and edit files in <span style={path}>~/Documents/Quarterly</span>?
      </PermissionCard>
    </div>
  );
}

/** With the agent's own reason for asking, and task-specific button labels. */
export function WithDetail() {
  return (
    <div style={stage}>
      <PermissionCard
        icon={<GuardIcon size={20} />}
        label="Permission · run command"
        detail="The agent wants to run `pandoc report.md -o report.pdf` to produce the PDF you asked for."
        acceptLabel="Run it"
        declineLabel="Skip"
        onAccept={() => {}}
        onDecline={() => {}}
      >
        Allow one command in <span style={path}>~/Documents/Quarterly</span>?
      </PermissionCard>
    </div>
  );
}
