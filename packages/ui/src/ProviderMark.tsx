/**
 * A provider's mark: this device's Server and a paired one wear the place
 * they run at, a runtime its own brand, a cloud endpoint the vendor its
 * host names, or else a cloud.
 * @category Models
 */
import type { ProviderSummary } from '@hearthscale/contract';
import { BrandMark, brandOfHost } from './brand-marks.js';
import { CloudGlyph, LaptopGlyph, NetworkGlyph } from './shell-icons.js';

export function ProviderMark({
  provider,
  size = 16,
}: {
  provider: ProviderSummary;
  size?: number;
}) {
  if (provider.kind === 'hearthd') {
    return provider.remote ? (
      <NetworkGlyph size={size} className="hs-provider-mark" />
    ) : (
      <LaptopGlyph size={size} className="hs-provider-mark" />
    );
  }
  if (provider.kind === 'ollama' || provider.kind === 'lmstudio') {
    return <BrandMark brand={provider.kind} size={size} />;
  }
  const brand = provider.baseUrl ? brandOfHost(provider.baseUrl) : null;
  return brand ? (
    <BrandMark brand={brand} size={size} />
  ) : (
    <CloudGlyph size={size} className="hs-provider-mark" />
  );
}
