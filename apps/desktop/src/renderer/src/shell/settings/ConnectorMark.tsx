/**
 * A connector's mark: the logo of the service its id or its URL names,
 * else its initial on the shell's own plate, since an MCP server ships no
 * image; one an app publishes takes the plug. Square, so it spans a row's
 * text block from name to sub-line.
 */
import type { ConnectorInfo } from '@hearthscale/contract';
import { BrandMark, brandOfService, UiIcon } from '@hearthscale/ui';

export function ConnectorMark({
  connector,
  size = 40,
}: {
  connector: ConnectorInfo;
  size?: number;
}) {
  const transport = connector.config.transport;
  const brand = brandOfService(
    connector.config.id,
    transport.kind === 'http' ? transport.url : undefined,
  );
  return (
    <span
      style={{
        display: 'grid',
        placeItems: 'center',
        width: size,
        height: size,
        borderRadius: 'var(--r-row)',
        background: 'var(--hov)',
        boxShadow: 'inset 0 1px 0 var(--glossline), var(--ring)',
        color: 'var(--mut)',
        fontSize: Math.round(size * 0.5),
        fontWeight: 'var(--fw-strong)',
        textTransform: 'uppercase',
        flex: 'none',
      }}
    >
      {brand ? (
        <BrandMark brand={brand} size={Math.round(size * 0.55)} />
      ) : transport.kind === 'app' ? (
        <UiIcon name="publishes" size={Math.round(size * 0.55)} />
      ) : (
        connector.config.id.slice(0, 1)
      )}
    </span>
  );
}
