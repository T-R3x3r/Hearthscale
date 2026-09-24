/**
 * The session API's wire vocabulary: what the platform daemon serves to
 * every surface and the shapes that cross it. Versioned by one integer
 * major, answered by `GET /hello` before any token; a peer on another
 * major is told so and fails visibly.
 *
 * This file is surface-facing protocol and stays free of Node imports:
 * browser renderers import it directly.
 */

/** The session API major. */
export const PLATFORM_API = 2;

/** The discovery file, `<data>/hearthp.json`, written last at boot and
 *  removed at close. No token is in it. A reader treats a dead pid as
 *  absent and compares `instanceId` and `api` against `GET /hello` before
 *  trusting the port. */
export interface DiscoveryFile {
  pid: number;
  port: number;
  instanceId: string;
  api: number;
}

/** One connector as `<data>/connectors.json` records it and as a
 *  Marketplace connector entry templates it. */
export interface ConnectorConfig {
  id: string;
  transport:
    | { kind: 'stdio'; command: string; args?: string[] }
    /** `headers` rides every request to the server. An `Authorization`
     *  key is refused when the connector is written, so OAuth stays the
     *  only credential path. */
    | { kind: 'http'; url: string; headers?: Record<string, string> };
  enabled: boolean;
  timeouts?: { connectMs?: number; callMs?: number };
  /** Environment variable → keychain reference; the reference must match
   *  `connector:<own id>/…`. */
  envSecrets?: Record<string, string>;
  /** The remote endpoints a stdio server talks to; its environment can
   *  reach nothing else. */
  endpoints?: string[];
  /** A pre-registered OAuth client id, when the server issued one. */
  clientId?: string;
  /** The space-separated scope every authorization request for this
   *  connector asks for. It wins over the scope a `WWW-Authenticate`
   *  challenge names, and only a registry entry authors it. */
  scope?: string;
}
