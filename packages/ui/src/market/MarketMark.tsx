import { perScheme, type MarketEntry, type Schemed } from '@hearthscale/contract';
import { BrandMark, brandOfService, type Brand } from '../brand-marks.js';
import { SchemedImage } from '../SchemedImage.js';
import { UiIcon, type UiIconName } from '../ui-icons.js';

/**
 * An entry's picture, in full colour: the icon the listing carries, drawn
 * as an image so an SVG runs no script; a connector's is the mark of the
 * service it reaches, and an entry with no picture wears its kind's mark.
 * @category Market
 */
export function MarketMark({ entry, size }: { entry: MarketEntry; size: number }) {
  const role: UiIconName =
    entry.kind === 'connector'
      ? 'connectors'
      : entry.kind === 'plugin'
        ? 'plugin'
        : entry.kind === 'theme'
          ? 'appearance'
          : 'app';
  const { brand, icon } = pictureOf(entry);
  return (
    <span className="hs-market-logo" style={{ width: size, height: size }}>
      {brand ? (
        <BrandMark brand={brand} size={Math.round(size * 0.55)} />
      ) : icon ? (
        <SchemedImage src={icon} alt="" width={size} height={size} loading="lazy" />
      ) : (
        <UiIcon name={role} size={Math.round(size * 0.5)} />
      )}
    </span>
  );
}

/** Whether the entry has a picture of its own to draw large: a listing
 *  icon a card draws, or a connector's service mark. */
export function hasPicture(entry: MarketEntry): boolean {
  const { brand, icon } = pictureOf(entry);
  return brand !== null || icon !== null;
}

/** The service mark a connector wears, and the listing icon any other
 *  entry does; null where there is none. */
function pictureOf(entry: MarketEntry): { brand: Brand | null; icon: Schemed | null } {
  const brand =
    entry.kind === 'connector'
      ? brandOfService(
          entry.id,
          entry.config.transport.kind === 'http' ? entry.config.transport.url : undefined,
        )
      : null;
  const icon = entry.kind === 'connector' ? null : drawable(entry.icon);
  return { brand, icon };
}

/** The icon where every picture of it is one of the three sources a card
 *  draws, and null for any other address and for an entry that names none. */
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
