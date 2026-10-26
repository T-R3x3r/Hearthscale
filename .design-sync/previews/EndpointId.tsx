import { EndpointId, ListRow } from '@hearthscale/ui';

/** A computer by the name it gives itself, with its endpoint id beside it. */
export function BesideAName() {
  return (
    <div className="hs-shell" style={{ maxWidth: 480 }}>
      <ListRow
        title={
          <>
            Studio{' '}
            <EndpointId id="6f1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c" />
          </>
        }
      />
    </div>
  );
}
