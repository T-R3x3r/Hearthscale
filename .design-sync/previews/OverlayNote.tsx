import { OverlayNote } from '@hearthscale/ui';

/** A note with its title, as an app's handoff shows its answer. */
export function WithTitle() {
  return (
    <OverlayNote
      app="Meeting Notes"
      title="Summary"
      text="The meeting moved to Friday at ten. Anna brings the figures."
      onDismiss={() => {}}
    />
  );
}

/** A bare note: the app's name and the text. */
export function TextOnly() {
  return (
    <OverlayNote
      app="Dictation"
      text="Recording. Press Ctrl+Shift+Y to stop."
      onDismiss={() => {}}
    />
  );
}
