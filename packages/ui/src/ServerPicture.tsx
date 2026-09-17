import { Mark } from './Logo.js';
import { MeshBackdrop, Tile } from './picture.js';
import { LockClosedGlyph } from './shell-icons.js';

function Line() {
  return <span style={{ width: 32, height: 1, background: 'rgba(255,255,255,0.45)' }} />;
}

/**
 * The Server and a computer it serves: a tile with the mark in white, a
 * tile with the mark in gold, and a lock on the line between them, over
 * the drifting mesh. It fills the box that holds it.
 * @category Media
 */
export function ServerPicture() {
  return (
    <div
      className="hs-server-picture"
      aria-hidden="true"
      style={{ position: 'relative', width: '100%', height: '100%', color: '#fff' }}
    >
      <MeshBackdrop />
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 12,
        }}
      >
        <Tile size={104}>
          <Mark width={58} height={45} mono />
        </Tile>
        <Line />
        <LockClosedGlyph size={24} />
        <Line />
        <Tile size={104}>
          <Mark width={58} height={45} />
        </Tile>
      </div>
    </div>
  );
}
