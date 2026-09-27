/**
 * @hearthscale/client: the typed client of the platform's session API for
 * the desktop, the CLI and any surface.
 */
export {
  connect,
  hello,
  register,
  type Client,
  type ConnectorLogin,
  type SessionPatch,
} from './client.ts';
export {
  ClientError,
  checkAnswer,
  httpTransport,
  sseFrames,
  type Answer,
  type Transport,
} from './transport.ts';
export type * from '@hearthscale/contract';
