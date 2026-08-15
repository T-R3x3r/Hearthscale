import { ToolChip } from '@hearthscale/ui';

// The mono pill under a timeline entry: which tool ran, what access it used.

const row: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' };
const caption: React.CSSProperties = {
  fontFamily: 'var(--font-mono)',
  fontSize: 9.5,
  letterSpacing: '0.12em',
  textTransform: 'uppercase',
  color: 'var(--fg3)',
  marginRight: 6,
};

/** Quiet verbs — reads and lookups stay in the row's grey. */
export function Reads() {
  return (
    <div style={row}>
      <span style={caption}>quiet</span>
      <ToolChip name="files" verb="read" />
      <ToolChip name="exa" verb="search" />
      <ToolChip name="notion" verb="list" />
    </div>
  );
}

/** Loud verbs — anything that changes the machine takes gold. */
export function Writes() {
  return (
    <div style={row}>
      <span style={caption}>loud</span>
      <ToolChip name="files" verb="write" />
      <ToolChip name="docs" verb="edit" />
      <ToolChip name="shell" verb="run" />
    </div>
  );
}

/** As they sit in a transcript: a wrap of everything one step touched. */
export function UnderAnEntry() {
  return (
    <div style={{ ...row, maxWidth: 340 }}>
      <ToolChip name="files" verb="read" />
      <ToolChip name="files" verb="read" />
      <ToolChip name="excel" verb="read" />
      <ToolChip name="files" verb="write" />
      <ToolChip name="shell" verb="run" />
    </div>
  );
}
