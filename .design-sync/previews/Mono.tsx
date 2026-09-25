import { InfoRow, Mono } from '@hearthscale/ui';

/** Machine text inside a row: a key, an id, a path. */
export function InARow() {
  return (
    <div className="hs-shell" style={{ maxWidth: 480 }}>
      <InfoRow title="Device key" value={<Mono>4f2a9c1e</Mono>} />
      <InfoRow title="Folder" value={<Mono>~/Documents/notes</Mono>} />
    </div>
  );
}
