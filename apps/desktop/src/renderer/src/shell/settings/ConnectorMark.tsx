/**
 * A connector's mark: its initial on the shell's own plate, since an MCP
 * server ships no image; one an app publishes takes the plug. Square, so it
 * spans a row's text block from name to sub-line.
 */
import type { ConnectorInfo } from '@hearthscale/contract';
import { UiIcon } from '@hearthscale/ui';

export function ConnectorMark({
  connector,
  size = 40,
}: {
  connector: ConnectorInfo;
  size?: number;
}) {
  return (
    <span
      style={{
        display: 'grid',
        placeItems: 'center',
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.3),
        background: 'var(--hov)',
        boxShadow: 'inset 0 1px 0 var(--glossline), inset 0 0 0 1px var(--cardb)',
        color: 'var(--mut)',
        fontSize: Math.round(size * 0.42),
        fontWeight: 620,
        textTransform: 'uppercase',
        flex: 'none',
      }}
    >
      {connector.config.transport.kind === 'app' ? (
        <UiIcon name="publishes" size={Math.round(size * 0.45)} />
      ) : (
        connector.config.id.slice(0, 1)
      )}
    </span>
  );
}
