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
