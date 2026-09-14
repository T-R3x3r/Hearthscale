/**
 * The marketing page's download action: the public release assets, one per
 * platform, under the feed's `latest` URL, so the page names no version and
 * makes no API call.
 */
export type LandingOs = 'windows' | 'mac' | 'linux';

const FEED = 'https://github.com/T-R3x3r/hearthscale-releases/releases/latest/download/';

const ASSET: Record<LandingOs, string> = {
  windows: 'Hearthscale-Setup-x64.exe',
  mac: 'Hearthscale-arm64.dmg',
  linux: 'Hearthscale-x86_64.AppImage',
};

/**
 * Which installer this visitor most likely wants. UA sniffing is enough here:
 * a wrong answer swaps which of three working links is offered, nothing more.
 */
export function landingOs(): LandingOs {
  const platform = (
    (navigator as { userAgentData?: { platform?: string } }).userAgentData?.platform ??
    navigator.platform ??
    ''
  ).toLowerCase();
  if (platform.startsWith('win')) return 'windows';
  if (platform.startsWith('mac')) return 'mac';
  return 'linux';
}

/** Where a Download button goes: the installer for the visitor's platform. */
export function downloadHref(): string {
  return FEED + ASSET[landingOs()];
}
