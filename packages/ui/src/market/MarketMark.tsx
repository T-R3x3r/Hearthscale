import { perScheme, type MarketEntry, type Schemed } from '@hearthscale/contract';
import { BrandMark, brandOfService, type Brand } from '../brand-marks.js';
import { SchemedImage } from '../SchemedImage.js';
import { UiIcon, type UiIconName } from '../ui-icons.js';

/** The share of its plate a picture fills, the share an app icon fills of
 *  its plate on the rail. */
const PICTURE_FILL = 2 / 3;

/**
 * An entry's picture, in full colour: the icon the listing carries, drawn
 * as an image so an SVG runs no script; a connector's is the mark of the
 * service it reaches where that service has one, and an entry with no
 * picture wears its kind's mark.
 * @category Market
 */
export function MarketMark({ entry, size }: { entry: MarketEntry; size: number }) {
  const role: UiIconName =
    entry.kind === 'connector' ? 'connectors' : entry.kind === 'theme' ? 'appearance' : 'app';
  const { brand, icon } = pictureOf(entry);
  const side = Math.round(size * PICTURE_FILL);
  return (
    <span className="hs-market-logo" style={{ width: size, height: size }}>
      {brand ? (
        <BrandMark brand={brand} size={Math.round(size * 0.55)} />
      ) : icon ? (
        <SchemedImage src={icon} alt="" width={side} height={side} loading="lazy" />
      ) : (
        <UiIcon name={role} size={Math.round(size * 0.5)} />
      )}
    </span>
  );
}

/** The service mark a connector wears, by its id or the address of its
 *  remote MCP server, and the listing icon every entry carries; null
 *  where there is none. */
export function pictureOf(entry: MarketEntry): { brand: Brand | null; icon: Schemed | null } {
  const remote =
    entry.kind === 'connector'
      ? entry.facts.find((fact) => fact.startsWith('mcp:'))?.slice('mcp:'.length)
      : undefined;
  const brand = entry.kind === 'connector' ? brandOfService(entry.id, remote) : null;
  const icon = drawable(entry.icon);
  return { brand, icon };
}

/** The icon where every picture of it is one of the three sources a card
 *  draws, and null for any other address. */
function drawable(icon: Schemed): Schemed | null {
  const { light, dark } = perScheme(icon);
  return [light, dark].every(
    (address) =>
      address.startsWith('https:') ||
      address.startsWith('data:image/svg+xml') ||
      address.startsWith('data:image/png'),
  )
    ? icon
    : null;
}
