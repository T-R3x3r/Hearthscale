import { ShellConfirm } from '@hearthscale/ui';

/**
 * The shell's approval dialog. A `transform` on the wrapper makes it the containing block for the
 * dialog's `position: fixed`, so it is captured inside the card instead of against the whole
 * viewport; in the client it covers the window.
 *
 * The size and the ink of the title, the body and the two buttons come from `theme.css`'s
 * `hs.guard` layer, so no theme can shrink the way out or hide the sentence being agreed to.
 */
const stage: React.CSSProperties = {
  position: 'relative',
  transform: 'translateZ(0)',
  height: 300,
  width: '100%',
  overflow: 'hidden',
  borderRadius: 12,
  background:
    'radial-gradient(320px 220px at 20% 10%, rgba(94,150,196,.22), transparent 70%), radial-gradient(300px 260px at 85% 90%, rgba(255,157,46,.16), transparent 70%), var(--bg)',
};

/** A destructive action, which is what this dialog exists for. */
export function Destructive() {
  return (
    <div className="hs-shell" style={stage}>
      <ShellConfirm
        title="Delete 3 sessions?"
        body="Their transcripts and everything the agent wrote in them go with them. This cannot be undone."
        action="Delete 3 sessions"
        onConfirm={() => {}}
        onCancel={() => {}}
      />
    </div>
  );
}

/** A short question: the box keeps its width and its two buttons stay where they are. */
export function Short() {
  return (
    <div className="hs-shell" style={stage}>
      <ShellConfirm
        title="Regenerate this reply?"
        body="The reply on screen is replaced."
        action="Regenerate"
        onConfirm={() => {}}
        onCancel={() => {}}
      />
    </div>
  );
}
