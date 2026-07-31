import { DownloadButton } from '@hearthscale/ui';

/** The pair flow: one button, the visitor's own OS, edge to edge. */
export function ForThisPlatform() {
  return (
    <div style={{ maxWidth: 420 }}>
      <DownloadButton href="/api/downloads/macos">Download for macOS</DownloadButton>
      <p style={{ margin: '10px 0 0', fontSize: 12.5, color: 'var(--fg3)' }}>
        For macOS 13+ and Windows 10+ · everything the model needs comes bundled
      </p>
    </div>
  );
}

export function Windows() {
  return (
    <div style={{ maxWidth: 420 }}>
      <DownloadButton href="/api/downloads/windows">Download for Windows</DownloadButton>
    </div>
  );
}

/** Only when the platform genuinely can't be told — Linux, phones. */
export function PlatformUnknown() {
  return (
    <div style={{ maxWidth: 420, display: 'flex', gap: 10 }}>
      <DownloadButton href="/api/downloads/macos">Download for macOS</DownloadButton>
      <DownloadButton href="/api/downloads/windows">Download for Windows</DownloadButton>
    </div>
  );
}
