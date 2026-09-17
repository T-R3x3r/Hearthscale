import { MeshBackdrop, Tile } from './picture.js';
import {
  BrainGlyph,
  ChartGlyph,
  ChatGlyph,
  ClockGlyph,
  CodeGlyph,
  DiagramGlyph,
  DocGlyph,
  FolderGlyph,
  GlobeGlyph,
  HammerGlyph,
  ImageGlyph,
  KeyboardGlyph,
  PackageGlyph,
  PaletteGlyph,
  SearchGlyph,
  SkillsGlyph,
  TableGlyph,
  TerminalGlyph,
} from './shell-icons.js';

/** The glyphs of the kinds of app a reader can add, in the order the
 *  tiles take them. */
const GLYPHS = [
  ChatGlyph,
  ClockGlyph,
  TerminalGlyph,
  GlobeGlyph,
  ImageGlyph,
  CodeGlyph,
  TableGlyph,
  ChartGlyph,
  DiagramGlyph,
  FolderGlyph,
  BrainGlyph,
  PaletteGlyph,
  KeyboardGlyph,
  PackageGlyph,
  DocGlyph,
  SkillsGlyph,
  HammerGlyph,
  SearchGlyph,
];

const SIZE = 96;
const PITCH = SIZE + 20;
const COLUMNS = 5;
const ROWS = 4;

/**
 * A wall of app tiles over the drifting mesh: columns of glass tiles,
 * every other column dropped by half a tile, running past every edge of
 * the box that holds it.
 * @category Media
 */
export function AppsPicture() {
  const tiles = [];
  for (let column = 0; column < COLUMNS; column += 1) {
    for (let row = 0; row < ROWS; row += 1) {
      const Glyph = GLYPHS[(column * ROWS + row) % GLYPHS.length]!;
      tiles.push(
        <div
          key={`${column}-${row}`}
          style={{
            position: 'absolute',
            left: -30 + column * PITCH,
            top: -60 + row * PITCH + (column % 2 === 1 ? PITCH / 2 : 0),
          }}
        >
          <Tile size={SIZE}>
            <Glyph size={36} />
          </Tile>
        </div>,
      );
    }
  }
  return (
    <div
      className="hs-apps-picture"
      aria-hidden="true"
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        color: '#fff',
      }}
    >
      <MeshBackdrop />
      {tiles}
    </div>
  );
}
