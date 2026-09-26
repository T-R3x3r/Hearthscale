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
    <div className="hs-unknown-part">
      <div className="hs-unknown-part-head" onClick={() => setOpen((v) => !v)}>
        {open ? '▾' : '▸'} {kind}
        {app ? ` — from ${app}` : ''}
        {context !== undefined ? ', with context for the model' : ''}
      </div>
      {context !== undefined && <pre className="hs-unknown-part-context">{context}</pre>}
      {open && <pre className="hs-unknown-part-data">{JSON.stringify(data, null, 2)}</pre>}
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
