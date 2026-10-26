/**
 * An app's note over the person's other programs: the app's name, then
 * the note's title when it has one, above its text. A press anywhere on
 * it dismisses it.
 * @category Surfaces
 */
export function OverlayNote({
  app,
  title,
  text,
  onDismiss,
}: {
  /** The name of the app the note is from, which the shell sets. */
  app: string;
  title?: string;
  text: string;
  onDismiss: () => void;
}) {
  return (
    <div className="hs-overlay-note" onPointerDown={onDismiss}>
      <div className="hs-overlay-note-title">{title ? `${app}: ${title}` : app}</div>
      <div className="hs-overlay-note-text">{text}</div>
    </div>
  );
}
