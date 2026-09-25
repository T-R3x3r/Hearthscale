/**
 * A tool of an app's manifest as a detail-page row: its name and its
 * description.
 */

export function ToolRow({ name, description }: { name: string; description: string }) {
  return (
    <div
      className="hs-setrow"
      style={{ display: 'flex', alignItems: 'baseline', gap: 12, padding: '8px 18px' }}
    >
      <span
        style={{
          width: 150,
          flex: 'none',
          fontFamily: 'var(--font-mono)',
          fontSize: 'var(--fs-cap)',
          color: 'var(--text)',
        }}
      >
        {name}
      </span>
      <span style={{ flex: 1, fontSize: 'var(--fs-sm)', color: 'var(--mut)' }}>{description}</span>
    </div>
  );
}
