/** A tab's title, edited in place: Enter or leaving the field keeps a
 *  title that is not empty, and Escape keeps the old one. */
export function TitleField({
  initial,
  onDone,
}: {
  initial: string;
  /** The new title, or null to keep the old one. */
  onDone: (title: string | null) => void;
}) {
  const finish = (value: string) => onDone(value.trim() || null);
  return (
    <input
      className="hs-in hs-lane-title-field"
      autoFocus
      defaultValue={initial}
      onFocus={(e) => e.currentTarget.select()}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === 'Enter') finish(e.currentTarget.value);
        else if (e.key === 'Escape') onDone(null);
      }}
      onBlur={(e) => finish(e.currentTarget.value)}
    />
  );
}
