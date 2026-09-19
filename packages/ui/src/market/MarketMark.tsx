import { perScheme, type MarketEntry, type Schemed } from '@hearthscale/contract';
import { BrandMark, brandOfService } from '../brand-marks.js';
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
  const brand =
    entry.kind === 'connector'
      ? brandOfService(
          entry.id,
          entry.config.transport.kind === 'http' ? entry.config.transport.url : undefined,
        )
      : null;
  const icon = entry.kind === 'connector' ? null : drawable(entry.icon);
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

/** The icon where every picture of it is one of the three sources a card
 *  draws, and null for any other address and for an entry that names none. */
function drawable(icon: Schemed<string>): Schemed<string> | null {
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
