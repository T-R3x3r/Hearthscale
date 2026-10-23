/**
 * An app's note over the person's other programs: its title, when it has
 * one, above its text. A press anywhere on it dismisses it.
 * @category Surfaces
 */
export function OverlayNote({
  title,
  text,
  onDismiss,
}: {
  title?: string;
  text: string;
  onDismiss: () => void;
}) {
  return (
    <div className="hs-overlay-note" onPointerDown={onDismiss}>
      {title && <div className="hs-overlay-note-title">{title}</div>}
      <div className="hs-overlay-note-text">{text}</div>
    </div>
  );
}
