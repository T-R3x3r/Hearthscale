import { useState } from 'react';

/**
 * The host renderer for transcript parts and app entries no registered
 * view claims: a collapsed row naming the kind and the app, with the raw
 * JSON behind a disclosure. An entry carrying model-visible context is
 * never skipped — the transcript must show what the model saw.
 * @category Chat
 */
export function UnknownPart({
  kind,
  app,
  data,
  context,
}: {
  kind: string;
  app?: string;
  data: unknown;
  /** Text the entry fed the model, shown so nothing invisible shapes a
   *  reply. */
  context?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div
      className="hs-unknown-part"
      style={{
        margin: '6px 0',
        padding: '8px 12px',
        borderRadius: 'var(--r-row)',
        border: 'var(--bw) solid var(--tipline, rgba(128,128,128,0.25))',
        fontSize: 'var(--fs-sm)',
      }}
    >
      <div
        onClick={() => setOpen((v) => !v)}
        style={{ cursor: 'pointer', color: 'var(--mut, #888)', userSelect: 'none' }}
      >
        {open ? '▾' : '▸'} {kind}
        {app ? ` — from ${app}` : ''}
        {context !== undefined ? ' · added context for the model' : ''}
      </div>
      {context !== undefined && (
        <pre
          style={{
            margin: '6px 0 0',
            whiteSpace: 'pre-wrap',
            fontFamily: 'var(--font-mono, monospace)',
            fontSize: 'var(--fs-mono)',
            color: 'var(--text, inherit)',
          }}
        >
          {context}
        </pre>
      )}
      {open && (
        <pre
          style={{
            margin: '6px 0 0',
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-all',
            fontFamily: 'var(--font-mono, monospace)',
            fontSize: 'var(--fs-mono)',
            color: 'var(--mut, #888)',
          }}
        >
          {JSON.stringify(data, null, 2)}
        </pre>
      )}
    </div>
  );
}

export type PartRenderer = (props: { data: unknown; context?: string }) => unknown;

/**
 * The part-to-view derivation: app-declared part kinds map to registered
 * renderers, and everything else falls to the host renderer above. The
 * registry is filled from `contributes.partKinds`; a kind nobody
 * registered still renders, always.
 */
export function derivePartView(
  registry: Map<string, PartRenderer>,
  kind: string,
): PartRenderer | null {
  return registry.get(kind) ?? null;
}
