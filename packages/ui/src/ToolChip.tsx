/**
 * Which verbs are worth a reader's attention. Anything that changes the
 * machine takes gold; reads and lookups stay quiet, so a glance down a
 * transcript finds the writes. Keep this to verbs `toolChipOf` can actually
 * produce — a verb listed here that nothing emits is a rule nobody can see.
 */
const LOUD = new Set(['write', 'edit', 'run']);

export interface ToolChipProps {
  /** The tool or server, e.g. `files`, `shell`, `exa`. */
  name: string;
  /** What it did with it, e.g. `read`, `write`, `run`. */
  verb: string;
}

/**
 * The mono pill under a timeline entry: which tool ran, and what kind of
 * access it used. Purely a readout — never a control.
 * @category Chat
 */
export function ToolChip({ name, verb }: ToolChipProps) {
  return (
    <span
      className="hs-tool-chip inline-flex items-center gap-1.5 rounded-full border px-[7px] py-px font-mono text-[10px] whitespace-nowrap"
      style={{
        borderColor: 'var(--line)',
        background: 'var(--panel2)',
        color: 'var(--fg3)',
      }}
    >
      {name}
      <span style={{ color: LOUD.has(verb) ? 'var(--gold)' : 'var(--fg3)' }}>{verb}</span>
    </span>
  );
}
