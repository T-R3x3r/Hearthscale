/**
 * The validated OAuth relay for HTTP connectors (`docs/PLATFORM.md` §8).
 * The surface owns the loopback listener and the browser; the daemon owns
 * discovery, client identity, PKCE and the redemption, so the verifier
 * never leaves it. One single-use `loginId` binds `redirectUri`, `state`,
 * the verifier and the initiating principal together; a card names the
 * connector, the issuer and the port before any URL is issued.
 *
 * Tokens live in the OS keychain under `connector:<id>/oauth` and are
 * refreshed at half their lifetime whenever the daemon runs.
 */
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import type { ConnectorConfig, Principal } from '@hearthscale/contract';
import type { ConsentBroker } from './consent.ts';
import type { SecretStore } from './secrets.ts';

const LOGIN_TTL_MS = 10 * 60_000;
const REFRESH_SWEEP_MS = 5 * 60_000;

export function tokenAccount(connectorId: string): string {
  return `connector:${connectorId}/oauth`;
}

interface StoredTokens {
  accessToken: string;
  refreshToken?: string;
  /** Epoch ms; absent when the server named no lifetime. */
  issuedAt: number;
  expiresInMs?: number;
  issuer: string;
  tokenEndpoint: string;
  clientId: string;
  /** The RFC 8707 resource the token was minted for. */
  resource: string;
}

interface OpenLogin {
  id: string;
  connector: string;
  issuer: string;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  clientId: string;
  verifier: string;
  state: string;
  redirectUri: string;
  resource: string;
  principal: Principal;
  timer: NodeJS.Timeout;
}

export interface OAuthRelayOptions {
  secrets: SecretStore;
  broker: ConsentBroker;
  /** Called when a login lands, so the connector reconnects with the
   *  fresh token. */
  onAuthorized: (connectorId: string) => void;
}

export class OAuthRelay {
  private readonly logins = new Map<string, OpenLogin>();

  constructor(private readonly options: OAuthRelayOptions) {}

  /** The current access token, refreshed past half-life. `null` means no
   *  login has landed (or the refresh needs the user again). */
  async accessToken(connectorId: string): Promise<string | null> {
    const raw = await this.options.secrets.get(tokenAccount(connectorId));
    if (!raw) return null;
    let tokens: StoredTokens;
    try {
      tokens = JSON.parse(raw) as StoredTokens;
    } catch {
      return null;
    }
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

  /** One sweep over the given connectors; the supervisor runs it on an
   *  interval so refreshes happen while the daemon is up. */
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
    const next: StoredTokens = {
      ...tokens,
      accessToken: grant.access_token,
      refreshToken: grant.refresh_token ?? tokens.refreshToken,
      issuedAt: Date.now(),
      expiresInMs: grant.expires_in !== undefined ? grant.expires_in * 1000 : tokens.expiresInMs,
    };
    await this.options.secrets.set(tokenAccount(connectorId), JSON.stringify(next));
    return next;
  }

  /**
   * Starts one login. Runs discovery and client identity, raises the
   * card, and answers `{ loginId, authorizationUrl }`. Throws
   * `needs_client_registration` when no client identity can be
   * established, `consent.refused` when the card is refused.
   */
  async startLogin(
    config: ConnectorConfig,
    redirectUri: string,
    principal: Principal,
  ): Promise<{ loginId: string; authorizationUrl: string }> {
    if (config.transport.kind !== 'http') {
      throw new Error('only an http connector logs in');
    }
    const redirect = new URL(redirectUri);
    if (
      redirect.protocol !== 'http:' ||
      (redirect.hostname !== '127.0.0.1' && redirect.hostname !== 'localhost')
    ) {
      throw new Error('the redirect must be http://127.0.0.1:<port> or http://localhost:<port>');
    }

    // A connector the user pointed at their own machine may keep its
    // issuer there too; a remote connector's metadata must not steer the
    // daemon into a private range.
    const allowLoopback = isLoopbackUrl(config.transport.url);
    const meta = await discover(config.transport.url, allowLoopback);

    let clientId = config.clientId ?? null;
    if (!clientId && meta.registrationEndpoint) {
      clientId = await registerClient(meta.registrationEndpoint, redirectUri, allowLoopback);
    }
    if (!clientId) throw new Error('needs_client_registration');

    const resolution = await this.options.broker.ask('connector.login', principal, {
      connector: config.id,
      issuer: meta.issuer,
      port: Number(redirect.port || 80),
    });
    if (!resolution?.answer.allow) throw new Error('consent.refused');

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
    url.searchParams.set('resource', config.transport.url);

    const timer = setTimeout(() => this.logins.delete(loginId), LOGIN_TTL_MS);
    timer.unref();
    this.logins.set(loginId, {
      id: loginId,
      connector: config.id,
      issuer: meta.issuer,
      authorizationEndpoint: meta.authorizationEndpoint,
      tokenEndpoint: meta.tokenEndpoint,
      clientId,
      verifier,
      state,
      redirectUri,
      resource: config.transport.url,
      principal,
      timer,
    });
    return { loginId, authorizationUrl: url.toString() };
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
    };
    await this.options.secrets.set(tokenAccount(login.connector), JSON.stringify(tokens));
    this.options.onAuthorized(login.connector);
    return login.connector;
  }
}

interface AuthServerMeta {
  issuer: string;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  registrationEndpoint?: string;
}

/** RFC 9728 first (the resource names its authorization server), then
 *  RFC 8414, then OIDC discovery on the issuer. */
async function discover(serverUrl: string, allowLoopback: boolean): Promise<AuthServerMeta> {
  const server = new URL(serverUrl);
  let issuer = server.origin;
  // A resource that publishes no RFC 9728 metadata keeps its own origin
  // as the issuer.
  const prm = await fetchJson(
    `${server.origin}/.well-known/oauth-protected-resource${server.pathname === '/' ? '' : server.pathname}`,
    allowLoopback,
  )
    .catch(() => fetchJson(`${server.origin}/.well-known/oauth-protected-resource`, allowLoopback))
    .catch(() => null);
  const named = (prm as { authorization_servers?: string[] } | null)?.authorization_servers?.[0];
  if (named) issuer = named;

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
  } | null;
  if (!m?.authorization_endpoint || !m.token_endpoint) {
    throw new Error(`no authorization-server metadata was found for ${issuer}`);
  }
  return {
    issuer: m.issuer ?? issuer,
    authorizationEndpoint: m.authorization_endpoint,
    tokenEndpoint: m.token_endpoint,
    ...(m.registration_endpoint && { registrationEndpoint: m.registration_endpoint }),
  };
}

/** RFC 7591 dynamic registration with a public (PKCE) client. */
async function registerClient(
  registrationEndpoint: string,
  redirectUri: string,
  allowLoopback: boolean,
): Promise<string | null> {
  const res = await safeFetch(registrationEndpoint, allowLoopback, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      client_name: 'Hearthscale',
      redirect_uris: [redirectUri],
      token_endpoint_auth_method: 'none',
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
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

/** A fetch that re-checks the host on every redirect, not only the first
 *  URL, and refuses private and link-local ranges. */
export async function safeFetch(
  url: string,
  allowLoopback: boolean,
  init: RequestInit,
): Promise<Response> {
  let current = url;
  for (let hop = 0; hop < 5; hop++) {
    const host = new URL(current).hostname;
    if (!(allowLoopback && isLoopbackHost(host))) await assertPublicHost(host);
    const res = await fetch(current, { ...init, redirect: 'manual' });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) return res;
      current = new URL(location, current).toString();
      continue;
    }
    return res;
  }
  throw new Error('too many redirects');
}

function isLoopbackHost(host: string): boolean {
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
}

export function isLoopbackUrl(url: string): boolean {
  try {
    return isLoopbackHost(new URL(url).hostname);
  } catch {
    return false;
  }
}

/** Refuses loopback, RFC 1918, link-local, CGNAT and unique-local hosts;
 *  a name is resolved and every address is checked. */
async function assertPublicHost(host: string): Promise<void> {
  const addresses: string[] = [];
  if (isIP(host)) {
    addresses.push(host);
  } else if (isLoopbackHost(host)) {
    addresses.push('127.0.0.1');
  } else {
    const found = await lookup(host, { all: true }).catch(() => []);
    for (const a of found) addresses.push(a.address);
    if (addresses.length === 0) throw new Error(`${host} did not resolve`);
  }
  for (const address of addresses) {
    if (isPrivateAddress(address)) {
      throw new Error(`refused: ${host} resolves into a private address range (${address})`);
    }
  }
}

function isPrivateAddress(address: string): boolean {
  if (address.includes(':')) {
    const lower = address.toLowerCase();
    return (
      lower === '::1' ||
      lower.startsWith('fe80:') ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('::ffff:127.') ||
      lower === '::'
    );
  }
  const parts = address.split('.').map(Number);
  const [a, b] = parts;
  return (
    a === 127 ||
    a === 10 ||
    a === 0 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254) ||
    (a === 100 && b >= 64 && b <= 127)
  );
}
