/**
 * The information-table rows the detail pages share: a label and a value,
 * and a tool with its description.
 */
import type { ReactNode } from 'react';

export function FactRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div
      className="hs-setrow"
      style={{ display: 'flex', alignItems: 'baseline', gap: 16, padding: '9px 18px' }}
    >
      <span style={{ width: 130, flex: 'none', fontSize: 'var(--fs-body)', color: 'var(--mut)' }}>
        {label}
      </span>
      <span
        style={{
          flex: 1,
          fontSize: 'var(--fs-body)',
          color: 'var(--text)',
          // `anywhere` counts in the span's min-content width, so a long
          // path or URL breaks inside the column instead of widening it,
          // and prose still breaks between words.
          overflowWrap: 'anywhere',
        }}
      >
        {value}
      </span>
    </div>
  );
}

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
