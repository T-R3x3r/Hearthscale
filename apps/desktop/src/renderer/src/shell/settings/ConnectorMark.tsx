/**
 * A connector's mark: the icon its `connector.json` declares, in the
 * scheme on screen, or the plug for one that declares none.
 */
import type { ConnectorInfo } from '@hearthscale/contract';
import { AppIcon, useScheme } from '@hearthscale/ui';

export function ConnectorMark({ connector, size }: { connector: ConnectorInfo; size: number }) {
  const scheme = useScheme();
  return <AppIcon src={connector.icon?.[scheme] ?? null} role="connector" size={size} />;
}
