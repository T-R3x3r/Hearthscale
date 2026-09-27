/**
 * The OAuth relay for http connectors. A surface owns the loopback
 * listener and the browser; the daemon owns discovery, the client
 * identity, PKCE and the redemption, so the verifier never leaves it.
 * One single-use login binds the redirect, the state, the verifier and
 * the initiating principal together; a card names the connector, the
 * issuer and the port before any address is issued. A server that
 * offers the device authorization grant takes it instead: the card shows
 * the code and the address, and the daemon polls for the token. Tokens
 * live in the platform keychain under `connector:<id>/oauth` and are
 * refreshed at half their lifetime whenever the daemon runs. The relay
 * is also what an app's backend reaches through `oauth.login`.
 */
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { Agent } from 'undici';
import { isLoopbackUrl, type ConnectorConfig, type PrincipalRef } from '@hearthscale/contract';
import type { KeychainStore } from '../boot/secrets.ts';
import type { LocalLog } from '../boot/log.ts';
import type { Asks } from '../consent/asks.ts';

const LOGIN_TTL_MS = 10 * 60_000;
const REFRESH_SWEEP_MS = 5 * 60_000;
/** How often the device grant is polled when the server names no interval. */
const DEVICE_POLL_MS = 5_000;

export function tokenAccount(connectorId: string): string {
  return `connector:${connectorId}/oauth`;
}

interface StoredTokens {
  accessToken: string;
  refreshToken?: string;
  /** Epoch ms; `expiresInMs` absent when the server named no lifetime. */
  issuedAt: number;
  expiresInMs?: number;
  issuer: string;
  tokenEndpoint: string;
  clientId: string;
  /** The RFC 8707 resource the token was minted for. */
  resource: string;
  /** The scope the authorization request carried; absent when it carried
   *  none. A connector configured for another scope drops the token. */
  scope?: string;
}

interface OpenLogin {
  id: string;
  connector: string;
  issuer: string;
  tokenEndpoint: string;
  clientId: string;
  verifier: string;
  state: string;
  redirectUri: string;
  resource: string;
  scope?: string;
  principal: PrincipalRef;
  timer: NodeJS.Timeout;
}

/** What `startLogin` answers: an address the surface opens after the
 *  loopback grant's card, or a code the person types after the device
 *  grant's card, which the daemon completes on its own. */
export type LoginStart =
  | { kind: 'loopback'; loginId: string; authorizationUrl: string }
  | { kind: 'device'; loginId: string; userCode: string; verificationUri: string };

export interface OAuthRelayOptions {
  secrets: KeychainStore;
  asks: Asks;
  log: LocalLog;
  /** A login the principal started landed at the issuer: the act is
   *  logged and the connector reconnects with the fresh token. */
  onAuthorized: (connectorId: string, issuer: string, by: PrincipalRef) => void;
  /** The server's own metadata rules out every grant this relay can run,
   *  so the connector's card carries the reason. */
  onRefused: (connectorId: string, reason: string) => void;
}

export class OAuthRelay {
  private readonly logins = new Map<string, OpenLogin>();

  constructor(private readonly options: OAuthRelayOptions) {}

  /** The current access token, refreshed past half-life. `null` means no
   *  login has landed, or the refresh needs the person again. */
  async accessToken(connectorId: string): Promise<string | null> {
    const tokens = this.stored(connectorId);
    if (!tokens) return null;
    if (
      tokens.refreshToken &&
      tokens.expiresInMs !== undefined &&
      Date.now() > tokens.issuedAt + tokens.expiresInMs / 2
    ) {
      const refreshed = await this.refresh(connectorId, tokens).catch(() => null);
      if (refreshed) return refreshed.accessToken;
      if (Date.now() > tokens.issuedAt + tokens.expiresInMs) return null;
    }
    return tokens.accessToken;
  }

  private stored(connectorId: string): StoredTokens | null {
    const raw = this.options.secrets.get(tokenAccount(connectorId));
    if (!raw) return null;
    try {
      return JSON.parse(raw) as StoredTokens;
    } catch {
      return null;
    }
  }

  /** Drops a stored token that was issued for a scope other than the one
   *  the connector carries, so the next sign-in asks for the configured
   *  scope. A connector with no scope of its own takes whatever the token
   *  holds. */
  async dropTokenForOtherScope(connectorId: string, scope: string | undefined): Promise<void> {
    if (scope === undefined) return;
    const tokens = this.stored(connectorId);
    if (!tokens || tokens.scope === scope) return;
    this.options.secrets.delete(tokenAccount(connectorId));
    await this.note(
      connectorId,
      `the stored token was issued for the scope ${tokens.scope ?? '(none)'} and the connector carries ${scope}; the token was dropped`,
    );
  }

  forget(connectorId: string): void {
    this.options.secrets.delete(tokenAccount(connectorId));
  }

  /** One sweep over the given connectors on an interval, so refreshes
   *  happen while the daemon is up. */
  startSweep(ids: () => string[]): NodeJS.Timeout {
    const timer = setInterval(() => {
      for (const id of ids()) void this.accessToken(id);
    }, REFRESH_SWEEP_MS);
    timer.unref();
    return timer;
  }

  private async refresh(connectorId: string, tokens: StoredTokens): Promise<StoredTokens | null> {
    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: tokens.refreshToken!,
      client_id: tokens.clientId,
      resource: tokens.resource,
    });
    const res = await safeFetch(tokens.tokenEndpoint, isLoopbackUrl(tokens.tokenEndpoint), {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    if (!res.ok) return null;
    const grant = (await res.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
    };
    if (!grant.access_token) return null;
    const refreshToken = grant.refresh_token ?? tokens.refreshToken;
    const expiresInMs =
      grant.expires_in !== undefined ? grant.expires_in * 1000 : tokens.expiresInMs;
    const next: StoredTokens = {
      ...tokens,
      accessToken: grant.access_token,
      issuedAt: Date.now(),
      ...(refreshToken !== undefined && { refreshToken }),
      ...(expiresInMs !== undefined && { expiresInMs }),
    };
    this.options.secrets.set(tokenAccount(connectorId), JSON.stringify(next));
    return next;
  }

  private note(connectorId: string, message: string): Promise<void> {
    return this.options.log.write(`connector:${connectorId}`, 'info', message);
  }

  /** The grant the authorization server's own metadata chooses; there is
   *  no default. A device endpoint wins, because it needs neither a
   *  secret nor a listener. A server that admits an unauthenticated
   *  client at its token endpoint takes the loopback code flow. A server
   *  that accepts only a client secret is refused before any browser
   *  opens and before any card, because the secret is one Hearthscale
   *  will not ship. */
  private async chooseGrant(connectorId: string, meta: Discovery): Promise<'device' | 'loopback'> {
    if (meta.deviceAuthorizationEndpoint) {
      await this.note(connectorId, `grant: the device authorization grant`);
      return 'device';
    }
    if (meta.publicClient) {
      await this.note(connectorId, 'grant: the loopback redirect with PKCE');
      return 'loopback';
    }
    const reason = `${meta.issuer} only accepts a client secret, and Hearthscale ships none`;
    await this.note(connectorId, `grant: none - ${reason}`);
    this.options.onRefused(connectorId, reason);
    throw new Error(reason);
  }

  /**
   * Starts one login: discovery, the grant choice, a client identity,
   * the card, and the address or the code. Throws
   * `needs_client_registration` when a server that offers registration
   * issues no client, and `consent.refused` when the card is refused.
   */
  async startLogin(
    config: ConnectorConfig,
    redirectUri: string | null,
    principal: PrincipalRef,
  ): Promise<LoginStart> {
    if (config.transport.kind !== 'http') throw new Error('only an http connector signs in');
    // A connector the person pointed at their own machine may keep its
    // issuer there too; a remote connector's metadata must not steer the
    // daemon into a private range.
    const allowLoopback = isLoopbackUrl(config.transport.url);
    const meta = await discover(config.transport.url, allowLoopback);
    await this.note(
      config.id,
      `discovery for ${config.transport.url}: resource ${meta.resource}, authorization server ${meta.issuer}`,
    );
    const grant = await this.chooseGrant(config.id, meta);
    const scope = config.scope ?? meta.scope;
    let clientId = config.clientId ?? null;
    if (!clientId) {
      if (!meta.registrationEndpoint) {
        throw new Error(`${meta.issuer} issues no client identity and none is configured`);
      }
      clientId = await registerClient(meta.registrationEndpoint, redirectUri, grant, allowLoopback);
      if (!clientId) throw new Error('needs_client_registration');
    }
    if (grant === 'device') {
      return this.startDevice(config, meta, clientId, scope, principal, allowLoopback);
    }
    if (!redirectUri) throw new Error('the loopback grant needs a redirect address');
    const redirect = new URL(redirectUri);
    if (
      redirect.protocol !== 'http:' ||
      (redirect.hostname !== '127.0.0.1' && redirect.hostname !== 'localhost')
    ) {
      throw new Error('the redirect must be http://127.0.0.1:<port> or http://localhost:<port>');
    }
    const answer = await this.options.asks.askOutside({
      kind: 'connector.login',
      principal,
      chain: [principal],
      facts: { connector: config.id, issuer: meta.issuer, port: Number(redirect.port || 80) },
      options: [{ id: 'yes', label: 'Sign in' }],
    });
    if (!answer.allow) throw new Error('consent.refused');

    const verifier = randomBytes(32).toString('base64url');
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    const state = randomBytes(16).toString('base64url');
    const loginId = randomUUID();
    const url = new URL(meta.authorizationEndpoint);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('client_id', clientId);
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('code_challenge', challenge);
    url.searchParams.set('code_challenge_method', 'S256');
    url.searchParams.set('state', state);
    url.searchParams.set('resource', meta.resource);
    if (scope) url.searchParams.set('scope', scope);
    const timer = setTimeout(() => this.logins.delete(loginId), LOGIN_TTL_MS);
    timer.unref();
    this.logins.set(loginId, {
      id: loginId,
      connector: config.id,
      issuer: meta.issuer,
      tokenEndpoint: meta.tokenEndpoint,
      clientId,
      verifier,
      state,
      redirectUri,
      resource: meta.resource,
      ...(scope && { scope }),
      principal,
      timer,
    });
    return { kind: 'loopback', loginId, authorizationUrl: url.toString() };
  }

  /** The device authorization grant: the server hands out a code, the
   *  card shows it with the address, and the daemon polls the token
   *  endpoint until the person has approved it there. */
  private async startDevice(
    config: ConnectorConfig,
    meta: Discovery,
    clientId: string,
    scope: string | undefined,
    principal: PrincipalRef,
    allowLoopback: boolean,
  ): Promise<LoginStart> {
    const body = new URLSearchParams({ client_id: clientId, resource: meta.resource });
    if (scope) body.set('scope', scope);
    const res = await safeFetch(meta.deviceAuthorizationEndpoint!, allowLoopback, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    if (!res.ok) throw new Error(`the device authorization endpoint answered ${res.status}`);
    const device = (await res.json()) as {
      device_code?: string;
      user_code?: string;
      verification_uri?: string;
      verification_uri_complete?: string;
      interval?: number;
      expires_in?: number;
    };
    if (!device.device_code || !device.user_code || !device.verification_uri) {
      throw new Error('the device authorization endpoint answered without a code');
    }
    const verificationUri = device.verification_uri_complete ?? device.verification_uri;
    const loginId = randomUUID();
    const deadline = Date.now() + (device.expires_in ?? 600) * 1000;
    const interval = (device.interval ?? DEVICE_POLL_MS / 1000) * 1000;
    // The card carries the code; the person approves it in a browser of
    // their own, and the poll below lands the token.
    void this.options.asks
      .askOutside({
        kind: 'connector.login',
        principal,
        chain: [principal],
        facts: {
          connector: config.id,
          issuer: meta.issuer,
          userCode: device.user_code,
          verificationUri,
        },
        options: [{ id: 'yes', label: 'Done' }],
      })
      .catch(() => {});
    void this.pollDevice(
      config.id,
      meta,
      clientId,
      device.device_code,
      scope,
      interval,
      deadline,
      principal,
    );
    return { kind: 'device', loginId, userCode: device.user_code, verificationUri };
  }

  private async pollDevice(
    connectorId: string,
    meta: Discovery,
    clientId: string,
    deviceCode: string,
    scope: string | undefined,
    intervalMs: number,
    deadline: number,
    principal: PrincipalRef,
  ): Promise<void> {
    let wait = intervalMs;
    while (Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, wait));
      const body = new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
        device_code: deviceCode,
        client_id: clientId,
        resource: meta.resource,
      });
      const res = await safeFetch(meta.tokenEndpoint, isLoopbackUrl(meta.tokenEndpoint), {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      }).catch(() => null);
      if (!res) continue;
      const grant = (await res.json().catch(() => ({}))) as {
        access_token?: string;
        refresh_token?: string;
        expires_in?: number;
        error?: string;
      };
      if (res.ok && grant.access_token) {
        this.options.secrets.set(
          tokenAccount(connectorId),
          JSON.stringify({
            accessToken: grant.access_token,
            ...(grant.refresh_token && { refreshToken: grant.refresh_token }),
            issuedAt: Date.now(),
            ...(grant.expires_in !== undefined && { expiresInMs: grant.expires_in * 1000 }),
            issuer: meta.issuer,
            tokenEndpoint: meta.tokenEndpoint,
            clientId,
            resource: meta.resource,
            ...(scope && { scope }),
          } satisfies StoredTokens),
        );
        await this.note(connectorId, 'the device grant landed');
        this.options.onAuthorized(connectorId, meta.issuer, principal);
        return;
      }
      if (grant.error === 'slow_down') wait += 5_000;
      else if (grant.error !== 'authorization_pending') {
        await this.note(connectorId, `the device grant ended: ${grant.error ?? res.status}`);
        return;
      }
    }
    await this.note(connectorId, 'the device grant expired before the person approved it');
  }

  /** The surface posts back what the browser delivered; the daemon
   *  validates and redeems with the verifier that never left it. */
  async finishLogin(
    loginId: string,
    callback: { code?: string; state?: string; iss?: string },
  ): Promise<string> {
    const login = this.logins.get(loginId);
    this.logins.delete(loginId);
    if (!login) throw new Error('no such login');
    clearTimeout(login.timer);
    if (!callback.code || callback.state !== login.state) {
      throw new Error('the callback state did not match');
    }
    if (callback.iss && new URL(callback.iss).origin !== new URL(login.issuer).origin) {
      throw new Error('the callback issuer did not match');
    }
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code: callback.code,
      redirect_uri: login.redirectUri,
      client_id: login.clientId,
      code_verifier: login.verifier,
      resource: login.resource,
    });
    const res = await safeFetch(login.tokenEndpoint, isLoopbackUrl(login.tokenEndpoint), {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    if (!res.ok) throw new Error(`the token endpoint answered ${res.status}`);
    const grant = (await res.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
    };
    if (!grant.access_token) throw new Error('the token endpoint returned no access token');
    const tokens: StoredTokens = {
      accessToken: grant.access_token,
      ...(grant.refresh_token && { refreshToken: grant.refresh_token }),
      issuedAt: Date.now(),
      ...(grant.expires_in !== undefined && { expiresInMs: grant.expires_in * 1000 }),
      issuer: login.issuer,
      tokenEndpoint: login.tokenEndpoint,
      clientId: login.clientId,
      resource: login.resource,
      ...(login.scope && { scope: login.scope }),
    };
    this.options.secrets.set(tokenAccount(login.connector), JSON.stringify(tokens));
    this.options.onAuthorized(login.connector, login.issuer, login.principal);
    return login.connector;
  }
}

interface Challenge {
  resourceMetadata?: string;
  scope?: string;
  error?: string;
}

interface Discovery {
  /** The RFC 8707 resource identifier the protected-resource document
   *  states; it is not the configured URL. */
  resource: string;
  issuer: string;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  registrationEndpoint?: string;
  deviceAuthorizationEndpoint?: string;
  /** The token endpoint accepts a client that proves nothing but PKCE. */
  publicClient: boolean;
  /** The scope the challenge named; a resource's `scopes_supported` is
   *  every scope it knows and is read nowhere. */
  scope?: string;
}

/** RFC 9110 auth-params out of one `WWW-Authenticate` challenge. */
function parseChallenge(header: string | null): Challenge {
  const challenge: Challenge = {};
  if (!header) return challenge;
  for (const match of header.matchAll(/([A-Za-z_-]+)\s*=\s*(?:"([^"]*)"|([^\s,]+))/g)) {
    const value = match[2] ?? match[3];
    if (value === undefined) continue;
    if (match[1] === 'resource_metadata') challenge.resourceMetadata = value;
    else if (match[1] === 'scope') challenge.scope = value;
    else if (match[1] === 'error') challenge.error = value;
  }
  return challenge;
}

/** The card line a `403 insufficient_scope` earns: the scope the server
 *  asked for is named to the person and never added to a request. */
export function insufficientScope(response: Response): string | null {
  if (response.status !== 403) return null;
  const challenge = parseChallenge(response.headers.get('www-authenticate'));
  if (challenge.error !== 'insufficient_scope') return null;
  return challenge.scope
    ? `the server refused a call and asked for the scope ${challenge.scope}`
    : 'the server refused a call as outside the scope its token carries';
}

/** The MCP authorization discovery: the server's `WWW-Authenticate`
 *  challenge names its protected-resource document (RFC 9728), the
 *  document names the resource and its authorization server, and RFC
 *  8414 or OIDC discovery on that server names the endpoints. Every
 *  missing step is a refusal: none of it can be guessed. */
async function discover(serverUrl: string, allowLoopback: boolean): Promise<Discovery> {
  const server = new URL(serverUrl);
  const challenge = parseChallenge(
    (await safeFetch(serverUrl, allowLoopback, { method: 'GET' })).headers.get('www-authenticate'),
  );
  const resourceMetadataUrl =
    challenge.resourceMetadata ??
    `${server.origin}/.well-known/oauth-protected-resource${server.pathname === '/' ? '' : server.pathname}`;
  const prm = (await fetchJson(resourceMetadataUrl, allowLoopback).catch(() => null)) as {
    resource?: string;
    authorization_servers?: string[];
  } | null;
  if (!prm?.resource) {
    throw new Error(
      `${serverUrl} publishes no protected-resource document at ${resourceMetadataUrl}`,
    );
  }
  const issuer = prm.authorization_servers?.[0];
  if (!issuer) throw new Error(`${resourceMetadataUrl} names no authorization server`);
  const issuerUrl = new URL(issuer);
  const issuerLoopback = allowLoopback && isLoopbackUrl(issuer);
  if (!issuerLoopback) await assertPublicHost(issuerUrl.hostname);
  const path = issuerUrl.pathname === '/' ? '' : issuerUrl.pathname;
  const meta =
    (await fetchJson(
      `${issuerUrl.origin}/.well-known/oauth-authorization-server${path}`,
      issuerLoopback,
    ).catch(() => null)) ??
    (await fetchJson(
      `${issuerUrl.origin}${path}/.well-known/openid-configuration`,
      issuerLoopback,
    ).catch(() => null));
  const m = meta as {
    issuer?: string;
    authorization_endpoint?: string;
    token_endpoint?: string;
    registration_endpoint?: string;
    device_authorization_endpoint?: string;
    code_challenge_methods_supported?: string[];
    token_endpoint_auth_methods_supported?: string[];
  } | null;
  if (!m?.authorization_endpoint || !m.token_endpoint) {
    throw new Error(`no authorization-server metadata was found for ${issuer}`);
  }
  if (!m.code_challenge_methods_supported?.length) {
    throw new Error(
      `${issuer} advertises no code_challenge_methods_supported, and every request Hearthscale sends carries PKCE`,
    );
  }
  return {
    resource: prm.resource,
    issuer: m.issuer ?? issuer,
    authorizationEndpoint: m.authorization_endpoint,
    tokenEndpoint: m.token_endpoint,
    ...(m.registration_endpoint && { registrationEndpoint: m.registration_endpoint }),
    ...(m.device_authorization_endpoint && {
      deviceAuthorizationEndpoint: m.device_authorization_endpoint,
    }),
    publicClient: (m.token_endpoint_auth_methods_supported ?? []).includes('none'),
    ...(challenge.scope && { scope: challenge.scope }),
  };
}

/** RFC 7591 dynamic registration with a public (PKCE) client. */
async function registerClient(
  registrationEndpoint: string,
  redirectUri: string | null,
  grant: 'device' | 'loopback',
  allowLoopback: boolean,
): Promise<string | null> {
  const res = await safeFetch(registrationEndpoint, allowLoopback, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      client_name: 'Hearthscale',
      ...(redirectUri && { redirect_uris: [redirectUri] }),
      token_endpoint_auth_method: 'none',
      grant_types:
        grant === 'device'
          ? ['urn:ietf:params:oauth:grant-type:device_code', 'refresh_token']
          : ['authorization_code', 'refresh_token'],
      ...(grant === 'loopback' && { response_types: ['code'] }),
    }),
  }).catch(() => null);
  if (!res?.ok) return null;
  const body = (await res.json()) as { client_id?: string };
  return body.client_id ?? null;
}

async function fetchJson(url: string, allowLoopback: boolean): Promise<unknown> {
  const res = await safeFetch(url, allowLoopback, {});
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  return res.json();
}

/** A fetch that resolves the host itself, refuses private and link-local
 *  ranges at every hop, dials the address it checked, and follows only
 *  https redirects: a 303 turns into a GET without a body as the
 *  standard says, every other redirect keeps the method and the body. */
export async function safeFetch(
  url: string,
  allowLoopback: boolean,
  init: RequestInit,
): Promise<Response> {
  let current = url;
  let request = init;
  for (let hop = 0; hop < 5; hop++) {
    const target = new URL(current);
    const address = await checkedAddress(target.hostname, allowLoopback);
    const res = await fetch(current, {
      ...request,
      redirect: 'manual',
      ...(address && { dispatcher: pinnedDispatcher(address) }),
    } as unknown as RequestInit);
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) return res;
      const next = new URL(location, current);
      if (next.protocol !== 'https:' && !(allowLoopback && isLoopbackHost(next.hostname))) {
        throw new Error(`refused: ${current} redirects to ${next.protocol} ${next.hostname}`);
      }
      current = next.toString();
      if (res.status === 303) {
        const { body: _dropped, ...rest } = init;
        request = { ...rest, method: 'GET' };
      }
      continue;
    }
    return res;
  }
  throw new Error('too many redirects');
}

/** An undici dispatcher that connects to the address the check saw, so
 *  a name cannot resolve one way for the check and another for the dial. */
function pinnedDispatcher(address: string): Agent {
  return new Agent({
    connect: {
      lookup: (_host, _options, callback) =>
        callback(null, [{ address, family: address.includes(':') ? 6 : 4 }]),
    },
  });
}

function isLoopbackHost(host: string): boolean {
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
}

/** The address a host is dialled at: a loopback name where that is
 *  allowed, else one resolved and checked address. */
async function checkedAddress(host: string, allowLoopback: boolean): Promise<string | null> {
  if (allowLoopback && isLoopbackHost(host)) return null;
  const addresses = await resolveAll(host);
  for (const address of addresses) {
    if (isPrivateAddress(address)) {
      throw new Error(`refused: ${host} resolves into a private address range (${address})`);
    }
  }
  return addresses[0] ?? null;
}

async function assertPublicHost(host: string): Promise<void> {
  await checkedAddress(host, false);
}

async function resolveAll(host: string): Promise<string[]> {
  if (isIP(host)) return [host];
  if (isLoopbackHost(host)) return ['127.0.0.1'];
  const found = await lookup(host, { all: true }).catch(() => []);
  const addresses = found.map((a) => a.address);
  if (addresses.length === 0) throw new Error(`${host} did not resolve`);
  return addresses;
}

function isPrivateAddress(address: string): boolean {
  const lower = address.toLowerCase();
  if (lower.startsWith('::ffff:')) return isPrivateAddress(lower.slice('::ffff:'.length));
  if (lower.includes(':')) {
    return (
      lower === '::1' ||
      lower === '::' ||
      lower.startsWith('fe80:') ||
      lower.startsWith('fc') ||
      lower.startsWith('fd')
    );
  }
  const parts = address.split('.').map(Number);
  const [a, b] = parts;
  return (
    a === 127 ||
    a === 10 ||
    a === 0 ||
    (a === 172 && b! >= 16 && b! <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254) ||
    (a === 100 && b! >= 64 && b! <= 127)
  );
}
