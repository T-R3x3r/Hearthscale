import { ShellTextSheet } from '@hearthscale/ui';

/**
 * A small sheet over the shell holding one multi-line field. A `transform` on the wrapper makes it
 * the containing block for the sheet's `position: fixed`, so it is captured inside the card
 * instead of against the whole viewport; in the client it covers the window.
 */
const stage: React.CSSProperties = {
  position: 'relative',
  transform: 'translateZ(0)',
  height: 420,
  width: '100%',
  overflow: 'hidden',
  borderRadius: 12,
  background:
    'radial-gradient(320px 220px at 20% 10%, rgba(94,150,196,.22), transparent 70%), radial-gradient(300px 260px at 85% 90%, rgba(255,157,46,.16), transparent 70%), var(--bg)',
};

/** Empty, on the placeholder. */
export function Empty() {
  return (
    <div className="hs-shell" style={stage}>
      <ShellTextSheet
        title="Session instructions"
        hint="Read at the top of every turn in this session, before anything you write."
        placeholder="Reply in British English. Never edit files under vendor/."
        initial=""
        action="Save"
        onSave={() => {}}
        onCancel={() => {}}
      />
    </div>
  );
}

/** Holding text, which is what the field looks like once it is worth saving. */
export function WithText() {
  return (
    <div className="hs-shell" style={stage}>
      <ShellTextSheet
        title="Session instructions"
        hint="Read at the top of every turn in this session, before anything you write."
        placeholder="Reply in British English. Never edit files under vendor/."
        initial={
          'Reply in British English.\nNever edit files under vendor/.\nRun the typecheck before you say a change is done.'
        }
        action="Save"
        onSave={() => {}}
        onCancel={() => {}}
      />
    </div>
  );
}
