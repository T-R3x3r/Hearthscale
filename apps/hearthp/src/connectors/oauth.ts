/**
 * The OAuth relay for http connectors. A surface owns the loopback
 * listener and the browser; the daemon owns discovery, the client
 * identity, PKCE and the redemption, so the verifier never leaves it.
 * One single-use login binds the redirect, the state, the verifier and
 * the initiating principal together; a card names the connector, the
 * issuer and the sign-in page before any address is issued. A server that
 * offers the device authorization grant takes it instead: the card shows
 * the code and the address, and the daemon polls for the token until it
 * lands, the code expires, the person turns the card down, or the
 * connector signs out or is removed. Tokens live in the platform keychain
 * under `connector:<id>/oauth` and are refreshed at half their lifetime
 * whenever the daemon runs; a sign-out revokes them where the issuer's
 * metadata names a revocation endpoint, and forgets them either way.
 */
import { randomUUID } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { Agent, fetch, type RequestInit, type Response } from 'undici';
import type { ConnectorConfig, ConnectorLogin, PrincipalRef } from '@hearthscale/contract';
import type { KeychainStore } from '../boot/secrets.ts';
import type { LocalLog } from '../boot/log.ts';
import type { Asks } from '../consent/asks.ts';
import {
  authorizationUrl,
  callbackCode,
  deviceCode,
  deviceGrant,
  freshTokens,
  issuerMetadata,
  jsonAt,
  KeptGrants,
  LOGIN_TTL_MS,
  loopbackRedirect,
  pkce,
  refusedWords,
  registerClient,
  tokenRequest,
  withinLimit,
  type DeviceCode,
  type Grant,
  type KeptGrant,
  type OAuthFetch,
} from '../env/oauth.ts';

const REFRESH_SWEEP_MS = 5 * 60_000;

const tokenAccount = (connectorId: string) => `connector:${connectorId}/oauth`;

interface StoredTokens extends KeptGrant {
  issuer: string;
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
  revocationEndpoint?: string;
  clientId: string;
  verifier: string;
  state: string;
  redirectUri: string;
  resource: string;
  scope?: string;
  principal: PrincipalRef;
  /** The connector is on this computer or the local network, so its
   *  sign-in may reach addresses there. */
  local: boolean;
  timer: NodeJS.Timeout;
}

interface OAuthRelayOptions {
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
  private readonly grants: KeptGrants<StoredTokens>;
  /** The sign-in each connector waits on, from its discovery to its
   *  loopback card or to the end of its device poll; a new sign-in, a
   *  sign-out or a removal stops it. */
  private readonly waits = new Map<string, AbortController>();

  constructor(private readonly options: OAuthRelayOptions) {
    this.grants = new KeptGrants<StoredTokens>(options.secrets);
  }

  /** The current access token, refreshed past half-life. `null` means no
   *  login has landed, or the refresh needs the person again. */
  accessToken(config: ConnectorConfig): Promise<string | null> {
    return this.grants.token(tokenAccount(config.id), viaConnector(config), (message) =>
      this.note(config.id, message),
    );
  }

  /** Drops a stored token that was issued for a scope other than the one
   *  the connector carries, so the next sign-in asks for the configured
   *  scope. A connector with no scope of its own takes whatever the token
   *  holds. */
  async dropTokenForOtherScope(connectorId: string, scope: string | undefined): Promise<void> {
    if (scope === undefined) return;
    const tokens = this.grants.get(tokenAccount(connectorId));
    if (!tokens || tokens.scope === scope) return;
    this.grants.forget(tokenAccount(connectorId));
    await this.note(
      connectorId,
      `the stored token was issued for the scope ${tokens.scope ?? '(none)'} and the connector carries ${scope}; the token was dropped`,
    );
  }

  /** Stops the connector's sign-ins, the ones that wait for the browser
   *  included, and forgets its tokens, revoked at the server where its
   *  issuer names a revocation endpoint; the answer is the words when the
   *  server may still hold the access. */
  logout(config: ConnectorConfig): Promise<string | null> {
    this.waits.get(config.id)?.abort();
    this.waits.delete(config.id);
    for (const [id, login] of this.logins) {
      if (login.connector !== config.id) continue;
      clearTimeout(login.timer);
      this.logins.delete(id);
    }
    return this.grants.logout(tokenAccount(config.id), viaConnector(config), config.name);
  }

  /** The wait of a new sign-in of the connector, which stops the one
   *  before it. */
  private nextWait(connectorId: string): AbortController {
    this.waits.get(connectorId)?.abort();
    const wait = new AbortController();
    this.waits.set(connectorId, wait);
    return wait;
  }

  private release(connectorId: string, wait: AbortController): void {
    if (this.waits.get(connectorId) === wait) this.waits.delete(connectorId);
  }

  /** One sweep over the given connectors on an interval, so refreshes
   *  happen while the daemon is up. */
  startSweep(configs: () => ConnectorConfig[]): void {
    const timer = setInterval(() => {
      for (const config of configs()) void this.accessToken(config);
    }, REFRESH_SWEEP_MS);
    timer.unref();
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
   * issues no client, and `consent.refused` when the card is refused or
   * a sign-out, a removal or a new sign-in closes it.
   */
  async startLogin(
    config: ConnectorConfig,
    redirectUri: string | null,
    principal: PrincipalRef,
  ): Promise<ConnectorLogin> {
    if (config.transport.kind !== 'http') throw new Error('only an http connector signs in');
    const wait = this.nextWait(config.id);
    try {
      const local = await isLocal(config);
      const fetch = via(local);
      const meta = await discover(config.transport.url, local);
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
        clientId = await registerClient(fetch, meta.registrationEndpoint, {
          name: 'Hearthscale',
          redirectUri,
          grant,
        });
        if (!clientId) throw new Error('needs_client_registration');
      }
      if (grant === 'device') {
        return await this.startDevice(config, meta, clientId, scope, principal, local, wait);
      }
      if (!redirectUri) throw new Error('the loopback grant needs a redirect address');
      loopbackRedirect(redirectUri);
      const answer = await this.options.asks.askOutside({
        kind: 'connector.login',
        principal,
        chain: [principal],
        facts: {
          connector: config.id,
          issuer: meta.issuer,
          authorizationEndpoint: meta.authorizationEndpoint,
        },
        options: [{ id: 'yes', label: 'Sign in' }],
        signal: wait.signal,
      });
      this.release(config.id, wait);
      if (!answer.allow) throw new Error('consent.refused');

      const { verifier, challenge, state } = pkce();
      const loginId = randomUUID();
      const url = authorizationUrl(meta.authorizationEndpoint, {
        clientId,
        redirectUri,
        challenge,
        state,
        resource: meta.resource,
        ...(scope && { scope }),
      });
      const timer = setTimeout(() => this.logins.delete(loginId), LOGIN_TTL_MS);
      timer.unref();
      this.logins.set(loginId, {
        id: loginId,
        connector: config.id,
        issuer: meta.issuer,
        tokenEndpoint: meta.tokenEndpoint,
        ...(meta.revocationEndpoint && { revocationEndpoint: meta.revocationEndpoint }),
        clientId,
        verifier,
        state,
        redirectUri,
        resource: meta.resource,
        ...(scope && { scope }),
        principal,
        local,
        timer,
      });
      return { kind: 'loopback', loginId, authorizationUrl: url };
    } catch (e) {
      this.release(config.id, wait);
      throw e;
    }
  }

  /** The device authorization grant: the server hands out a code, the
   *  card shows it with the address, and the daemon polls the token
   *  endpoint until the person has approved it there. The address the
   *  person opens follows the connector's reach, as every sign-in address
   *  does. */
  private async startDevice(
    config: ConnectorConfig,
    meta: Discovery,
    clientId: string,
    scope: string | undefined,
    principal: PrincipalRef,
    local: boolean,
    poll: AbortController,
  ): Promise<ConnectorLogin> {
    const fetch = via(local);
    const code = await deviceCode(fetch, meta.deviceAuthorizationEndpoint!, {
      client_id: clientId,
      resource: meta.resource,
      scope,
    });
    await checkedAddress(new URL(code.verificationUri), local);
    void this.landDevice(config.id, meta, clientId, code, scope, principal, fetch, poll);
    return { kind: 'device', userCode: code.userCode, verificationUri: code.verificationUri };
  }

  /** The card carries the code until the grant lands, the code expires,
   *  the person turns the card down, or the connector signs out or is
   *  removed; the person approves the code in a browser of their own. */
  private async landDevice(
    connectorId: string,
    meta: Discovery,
    clientId: string,
    code: DeviceCode,
    scope: string | undefined,
    principal: PrincipalRef,
    fetch: OAuthFetch,
    poll: AbortController,
  ): Promise<void> {
    const polled = await deviceGrant(
      fetch,
      meta.tokenEndpoint,
      code,
      { client_id: clientId, resource: meta.resource },
      (until) =>
        this.options.asks.askOutside({
          kind: 'connector.login',
          principal,
          chain: [principal],
          facts: {
            connector: connectorId,
            issuer: meta.issuer,
            userCode: code.userCode,
            verificationUri: code.verificationUri,
          },
          options: [{ id: 'yes', label: 'Done' }],
          deadline: code.deadline,
          signal: until,
        }),
      poll.signal,
    );
    this.release(connectorId, poll);
    if ('ended' in polled) {
      await this.note(connectorId, polled.ended);
      return;
    }
    this.keep(connectorId, polled.grant, {
      issuer: meta.issuer,
      tokenEndpoint: meta.tokenEndpoint,
      ...(meta.revocationEndpoint && { revocationEndpoint: meta.revocationEndpoint }),
      clientId,
      resource: meta.resource,
      ...(scope && { scope }),
    });
    await this.note(connectorId, 'the device grant landed');
    this.options.onAuthorized(connectorId, meta.issuer, principal);
  }

  /** Stores a fresh grant with what its refresh needs. */
  private keep(
    connectorId: string,
    grant: Grant,
    origin: Omit<StoredTokens, 'accessToken' | 'refreshToken' | 'issuedAt' | 'expiresInMs'>,
  ): void {
    this.grants.keep(tokenAccount(connectorId), { ...freshTokens(grant), ...origin });
  }

  /** The surface posts back what the browser delivered; the daemon
   *  validates and redeems with the verifier that never left it. */
  async finishLogin(
    loginId: string,
    callback: { code?: string; state?: string; iss?: string; error?: string },
  ): Promise<string> {
    const login = this.logins.get(loginId);
    this.logins.delete(loginId);
    if (!login) throw new Error('no such login');
    clearTimeout(login.timer);
    const code = callbackCode(callback, login);
    const answer = await tokenRequest(via(login.local), login.tokenEndpoint, {
      grant_type: 'authorization_code',
      code,
      redirect_uri: login.redirectUri,
      client_id: login.clientId,
      code_verifier: login.verifier,
      resource: login.resource,
    });
    if (!answer.grant) throw new Error(refusedWords(answer));
    this.keep(login.connector, answer.grant, {
      issuer: login.issuer,
      tokenEndpoint: login.tokenEndpoint,
      ...(login.revocationEndpoint && { revocationEndpoint: login.revocationEndpoint }),
      clientId: login.clientId,
      resource: login.resource,
      ...(login.scope && { scope: login.scope }),
    });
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
  revocationEndpoint?: string;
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
export function insufficientScope(response: globalThis.Response): string | null {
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
async function discover(serverUrl: string, local: boolean): Promise<Discovery> {
  const server = new URL(serverUrl);
  const challenge = parseChallenge(
    (
      await withinLimit(serverUrl, (signal) =>
        safeFetch(serverUrl, local, { method: 'GET', signal }),
      )
    ).headers.get('www-authenticate'),
  );
  const resourceMetadataUrl =
    challenge.resourceMetadata ??
    `${server.origin}/.well-known/oauth-protected-resource${server.pathname === '/' ? '' : server.pathname}`;
  const prm = (await jsonAt(via(local), resourceMetadataUrl)) as {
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
  const m = await issuerMetadata(via(local), issuer);
  if (!m?.authorization_endpoint || !m.token_endpoint) {
    throw new Error(`no authorization-server metadata was found for ${issuer}`);
  }
  if (m.issuer && m.issuer !== issuer) {
    throw new Error(`the metadata at ${issuer} names the issuer ${m.issuer}`);
  }
  if (!m.code_challenge_methods_supported?.length) {
    throw new Error(
      `${issuer} advertises no code_challenge_methods_supported, and every request Hearthscale sends carries PKCE`,
    );
  }
  // Every endpoint passes the checks its requests will, before any card.
  for (const endpoint of [
    m.authorization_endpoint,
    m.token_endpoint,
    m.registration_endpoint,
    m.device_authorization_endpoint,
    m.revocation_endpoint,
  ]) {
    if (endpoint) await checkedAddress(new URL(endpoint), local);
  }
  return {
    resource: prm.resource,
    issuer,
    authorizationEndpoint: m.authorization_endpoint,
    tokenEndpoint: m.token_endpoint,
    ...(m.registration_endpoint && { registrationEndpoint: m.registration_endpoint }),
    ...(m.device_authorization_endpoint && {
      deviceAuthorizationEndpoint: m.device_authorization_endpoint,
    }),
    ...(m.revocation_endpoint && { revocationEndpoint: m.revocation_endpoint }),
    publicClient: (m.token_endpoint_auth_methods_supported ?? []).includes('none'),
    ...(challenge.scope && { scope: challenge.scope }),
  };
}

/** The shared OAuth steps' fetch for a connector: the safe fetch, each
 *  request within a time limit, with this computer and the local network
 *  reachable only where the connector is local. */
function via(local: boolean): OAuthFetch {
  return (url, init) =>
    withinLimit(url, async (signal) => {
      const res = await safeFetch(url, local, { ...init, signal });
      return { status: res.status, body: await res.text() };
    });
}

/** The fetch of a connector's refresh and revoke, under the reach its
 *  own address gives when each request is sent. */
function viaConnector(config: ConnectorConfig): OAuthFetch {
  return async (url, init) => via(await isLocal(config))(url, init);
}

/** Whether the connector's server is on this computer or the local
 *  network. Only then may its sign-in reach addresses there: a remote
 *  connector's metadata cannot steer a request, the token request
 *  included, to this computer or into the local network. */
async function isLocal(config: ConnectorConfig): Promise<boolean> {
  if (config.transport.kind !== 'http') return false;
  const addresses = await resolveAll(bare(new URL(config.transport.url).hostname));
  return addresses.every(isPrivateAddress);
}

/** A fetch that resolves the host itself and checks every hop, the
 *  redirects included, as `checkedAddress` does, then dials the address
 *  it checked: a 303 turns into a GET without a body as the standard
 *  says, every other redirect keeps the method and the body. */
export async function safeFetch(url: string, local: boolean, init: RequestInit): Promise<Response> {
  let current = url;
  let request = init;
  for (let hop = 0; hop < 5; hop++) {
    const address = await checkedAddress(new URL(current), local);
    const res = await fetch(current, {
      ...request,
      redirect: 'manual',
      ...(address && { dispatcher: pinnedDispatcher(address) }),
    });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) return res;
      current = new URL(location, current).toString();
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
 *  a name cannot resolve one way for the check and another for the dial.
 *  Only undici's own fetch drives it: the fetch Node ships runs an older
 *  undici, whose requests this dispatcher refuses. */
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

/** A URL's hostname without the brackets of an IPv6 address. */
function bare(hostname: string): string {
  return hostname.startsWith('[') && hostname.endsWith(']') ? hostname.slice(1, -1) : hostname;
}

/** The address a request to `url` is dialled at, or the refusal: a
 *  loopback name as it is where `local` allows it, else one resolved and
 *  checked address. An address on this computer or the local network is
 *  reached only where `local` allows it, and it alone may take plain
 *  http; every other request goes over https. */
async function checkedAddress(url: URL, local: boolean): Promise<string | null> {
  const host = bare(url.hostname);
  if (local && isLoopbackHost(host)) return null;
  const addresses = await resolveAll(host);
  if (!local) {
    for (const address of addresses) {
      if (isPrivateAddress(address)) {
        throw new Error(`refused: ${host} resolves into a private address range (${address})`);
      }
    }
  }
  const inside = addresses.every(isPrivateAddress);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && inside)) {
    throw new Error(`refused: ${url.href} is not an https address`);
  }
  return addresses[0] ?? null;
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
