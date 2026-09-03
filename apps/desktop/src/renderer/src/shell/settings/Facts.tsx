/**
 * The information-table rows the detail pages share: a label and a value,
 * and a tool with its description.
 */
import type { ReactNode } from 'react';

export function FactRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div
      className="hs-setrow"
      style={{ display: 'flex', alignItems: 'baseline', gap: 16, padding: '9px 2px' }}
    >
      <span style={{ width: 130, flex: 'none', fontSize: 12.5, color: 'var(--mut)' }}>{label}</span>
      <span style={{ flex: 1, fontSize: 12.5, color: 'var(--text)', wordBreak: 'break-all' }}>
        {value}
      </span>
    </div>
  );
}

export function ToolRow({ name, description }: { name: string; description: string }) {
  return (
    <div
      className="hs-setrow"
      style={{ display: 'flex', alignItems: 'baseline', gap: 12, padding: '8px 2px' }}
    >
      <span
        style={{
          width: 150,
          flex: 'none',
          fontFamily: 'var(--font-mono)',
          fontSize: 11.5,
          color: 'var(--text)',
        }}
      >
        {name}
      </span>
      <span style={{ flex: 1, fontSize: 12, color: 'var(--mut)' }}>{description}</span>
    </div>
  );
}
