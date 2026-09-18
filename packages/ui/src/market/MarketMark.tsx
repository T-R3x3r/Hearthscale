import type { MarketEntry } from '@hearthscale/contract';
import { BrandMark, brandOfService } from '../brand-marks.js';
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
        <img src={icon} alt="" width={size} height={size} loading="lazy" />
      ) : (
        <UiIcon name={role} size={Math.round(size * 0.5)} />
      )}
    </span>
  );
}

/** The icon where it is one of the three sources a card draws, and null
 *  for every other scheme and for an entry that names none. */
function drawable(icon: string): string | null {
  return icon.startsWith('https:') ||
    icon.startsWith('data:image/svg+xml') ||
    icon.startsWith('data:image/png')
    ? icon
    : null;
}
