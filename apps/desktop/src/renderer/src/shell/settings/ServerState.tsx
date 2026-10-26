/**
 * The state of an MCP server in words, a connector's or an app's own: the
 * word and its tone, live while it connects.
 */
import type { ConnectorState } from '@hearthscale/contract';
import { StatusWord, type StatusTone } from '@hearthscale/ui';

const STATE: Record<ConnectorState, [string, StatusTone]> = {
  connected: ['Connected', 'ok'],
  connecting: ['Connecting', 'dim'],
  disabled: ['Disconnected', 'dim'],
  needs_auth: ['Not signed in', 'warn'],
  needs_client_registration: ['Cannot sign in', 'warn'],
  failed: ['Failed', 'bad'],
  unavailable: ['Not available', 'bad'],
};

export function ServerStateWord({ state }: { state: ConnectorState }) {
  const [words, tone] = STATE[state];
  return (
    <StatusWord tone={tone} live={state === 'connecting'}>
      {words}
    </StatusWord>
  );
}
