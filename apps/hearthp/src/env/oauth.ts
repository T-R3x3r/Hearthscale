/**
 * The OAuth steps the connector relay and the apps' sign-ins share: PKCE,
 * the authorization address, the loopback redirect and the callback's
 * checks, an issuer's RFC 8414 or OIDC metadata, RFC 7591 registration of
 * a public client, the token endpoint's grants, the device grant with its
 * card, and the kept grants with their refresh and their RFC 7009
 * revocation. Every request goes through the caller's own fetch, which
 * holds that caller's address rules.
 */
import { createHash, randomBytes } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { isLoopbackUrl } from '@hearthscale/contract';
import type { KeychainStore } from '../boot/secrets.ts';

/** How long a loopback sign-in waits for the browser to come back. */
export const LOGIN_TTL_MS = 10 * 60_000;
/** How long one request of a sign-in may take. */
const REQUEST_MS = 30_000;
/** How often the device grant is polled when the server names no interval. */
const DEVICE_POLL_MS = 5_000;
const DEVICE_GRANT = 'urn:ietf:params:oauth:grant-type:device_code';

/** One request under the caller's address rules, with the body as text. */
export type OAuthFetch = (
  url: string,
  init: { method: 'GET' | 'POST'; headers?: Record<string, string>; body?: string },
) => Promise<{ status: number; body: string }>;

/** What the token endpoint issued. */
export interface Grant {
  accessToken: string;
  refreshToken?: string;
  expiresInMs?: number;
  /** The scope the server says it granted, when it says. */
  scope?: string;
}

/** An issuer's metadata document, as published. */
interface IssuerMetadata {
  issuer?: string;
  authorization_endpoint?: string;
  token_endpoint?: string;
  registration_endpoint?: string;
  device_authorization_endpoint?: string;
  revocation_endpoint?: string;
  code_challenge_methods_supported?: string[];
  token_endpoint_auth_methods_supported?: string[];
}

/** The code the device authorization endpoint handed out. */
export interface DeviceCode {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  intervalMs: number;
  /** Epoch ms. */
  deadline: number;
}

const ok = (status: number) => status >= 200 && status < 300;

/** One request of a sign-in to `url`, ended by the signal once it passes
 *  its time limit; it then rejects with words that say so. */
export async function withinLimit<T>(
  url: string,
  request: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const limit = AbortSignal.timeout(REQUEST_MS);
  try {
    return await request(limit);
  } catch (e) {
    if (!limit.aborted) throw e;
    throw new Error(`${url} did not answer within ${REQUEST_MS / 1000} seconds`);
  }
}

const FORM_HEADERS = {
  'content-type': 'application/x-www-form-urlencoded',
  accept: 'application/json',
};

/** A form body; fields left undefined are not sent. */
function formBody(fields: Record<string, string | undefined>): string {
  const body = new URLSearchParams();
  for (const [key, value] of Object.entries(fields)) if (value !== undefined) body.set(key, value);
  return body.toString();
}

/** A JSON object out of a body; null when the body holds none. */
function jsonObject(body: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(body) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** A lifetime in seconds as a server sends it, a number or a string of
 *  digits; undefined when it is neither or not above zero. */
function seconds(value: unknown): number | undefined {
  const n = typeof value === 'string' ? Number(value) : value;
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : undefined;
}

/** A PKCE verifier with its S256 challenge, and a state value. */
export function pkce(): { verifier: string; challenge: string; state: string } {
  const verifier = randomBytes(32).toString('base64url');
  return {
    verifier,
    challenge: createHash('sha256').update(verifier).digest('base64url'),
    state: randomBytes(16).toString('base64url'),
  };
}

/** The authorization address of a code grant with PKCE. `params` are the
 *  server's own extra fields; the protocol's fields are set after them. */
export function authorizationUrl(
  endpoint: string,
  request: {
    clientId: string;
    redirectUri: string;
    challenge: string;
    state: string;
    resource?: string;
    scope?: string;
    params?: Record<string, string>;
  },
): string {
  const url = new URL(endpoint);
  for (const [key, value] of Object.entries(request.params ?? {})) {
    url.searchParams.set(key, value);
  }
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', request.clientId);
  url.searchParams.set('redirect_uri', request.redirectUri);
  url.searchParams.set('code_challenge', request.challenge);
  url.searchParams.set('code_challenge_method', 'S256');
  url.searchParams.set('state', request.state);
  if (request.resource) url.searchParams.set('resource', request.resource);
  if (request.scope) url.searchParams.set('scope', request.scope);
  return url.toString();
}

/** The redirect address of a loopback grant: plain http on this
 *  computer's own address. */
export function loopbackRedirect(redirectUri: string): URL {
  const redirect = URL.parse(redirectUri);
  if (
    !redirect ||
    redirect.protocol !== 'http:' ||
    (redirect.hostname !== '127.0.0.1' && redirect.hostname !== 'localhost')
  ) {
    throw new Error('the redirect must be http://127.0.0.1:<port> or http://localhost:<port>');
  }
  return redirect;
}

/** The code of what the browser brought back, once the service's error,
 *  the state and the RFC 9207 issuer are checked. */
export function callbackCode(
  callback: { code?: string; state?: string; iss?: string; error?: string },
  login: { state: string; issuer: string },
): string {
  if (callback.error) throw new Error(`${login.issuer} answered ${callback.error}`);
  if (!callback.code) throw new Error('the sign-in page came back without a code');
  if (callback.state !== login.state) throw new Error('the callback state did not match');
  if (callback.iss && URL.parse(callback.iss)?.origin !== new URL(login.issuer).origin) {
    throw new Error('the callback issuer did not match');
  }
  return callback.code;
}

/** The JSON object an address answers; null when the answer is outside
 *  2xx or holds none. A request that fails rejects with its reason. */
export async function jsonAt(
  fetch: OAuthFetch,
  url: string,
): Promise<Record<string, unknown> | null> {
  const res = await fetch(url, { method: 'GET', headers: { accept: 'application/json' } });
  return ok(res.status) ? jsonObject(res.body) : null;
}

/** RFC 8414 metadata of an issuer, else its OIDC discovery document; null
 *  when it publishes neither. */
export async function issuerMetadata(
  fetch: OAuthFetch,
  issuer: string,
): Promise<IssuerMetadata | null> {
  const url = new URL(issuer);
  const path = url.pathname === '/' ? '' : url.pathname;
  for (const address of [
    `${url.origin}/.well-known/oauth-authorization-server${path}`,
    `${url.origin}${path}/.well-known/openid-configuration`,
  ]) {
    const found = await jsonAt(fetch, address);
    if (found) return found as IssuerMetadata;
  }
  return null;
}

/** RFC 7591 registration of a public (PKCE) client; null when the server
 *  answers without one. A request that fails rejects with its reason. */
export async function registerClient(
  fetch: OAuthFetch,
  endpoint: string,
  request: { name: string; redirectUri: string | null; grant: 'device' | 'loopback' },
): Promise<string | null> {
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      client_name: request.name,
      ...(request.redirectUri && { redirect_uris: [request.redirectUri] }),
      token_endpoint_auth_method: 'none',
      grant_types:
        request.grant === 'device'
          ? [DEVICE_GRANT, 'refresh_token']
          : ['authorization_code', 'refresh_token'],
      ...(request.grant === 'loopback' && { response_types: ['code'] }),
    }),
  });
  const clientId = ok(res.status) ? jsonObject(res.body)?.client_id : undefined;
  return typeof clientId === 'string' ? clientId : null;
}

/** One request at the token endpoint: the grant, or the status and the
 *  error the server named. Fields left undefined are not sent. */
export async function tokenRequest(
  fetch: OAuthFetch,
  endpoint: string,
  fields: Record<string, string | undefined>,
): Promise<{ status: number; grant?: Grant; error?: string }> {
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: FORM_HEADERS,
    body: formBody(fields),
  });
  const answer = jsonObject(res.body) ?? {};
  const error = typeof answer.error === 'string' ? answer.error : undefined;
  if (!ok(res.status) || typeof answer.access_token !== 'string') {
    return { status: res.status, ...(error && { error }) };
  }
  const lifetime = seconds(answer.expires_in);
  return {
    status: res.status,
    grant: {
      accessToken: answer.access_token,
      ...(typeof answer.refresh_token === 'string' && { refreshToken: answer.refresh_token }),
      ...(lifetime !== undefined && { expiresInMs: lifetime * 1000 }),
      ...(typeof answer.scope === 'string' && { scope: answer.scope }),
    },
  };
}

/** The token endpoint's refusal in words. */
export function refusedWords(answer: { status: number; error?: string }): string {
  if (answer.error) return `the token endpoint answered ${answer.error}`;
  return ok(answer.status)
    ? 'the token endpoint returned no access token'
    : `the token endpoint answered ${answer.status}`;
}

/** The device authorization grant's first step: a code for the person to
 *  enter at the verification address. */
export async function deviceCode(
  fetch: OAuthFetch,
  endpoint: string,
  fields: Record<string, string | undefined>,
): Promise<DeviceCode> {
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: FORM_HEADERS,
    body: formBody(fields),
  });
  if (!ok(res.status)) throw new Error(`the device authorization endpoint answered ${res.status}`);
  const device = (jsonObject(res.body) ?? {}) as {
    device_code?: string;
    user_code?: string;
    verification_uri?: string;
    verification_uri_complete?: string;
    interval?: number;
    expires_in?: unknown;
  };
  if (!device.device_code || !device.user_code || !device.verification_uri) {
    throw new Error('the device authorization endpoint answered without a code');
  }
  const lifetime = seconds(device.expires_in);
  if (lifetime === undefined) {
    throw new Error('the device authorization endpoint answered without the lifetime of the code');
  }
  const verificationUri = device.verification_uri_complete ?? device.verification_uri;
  if (!verificationUri.startsWith('https://') && !isLoopbackUrl(verificationUri)) {
    throw new Error(
      `the device authorization endpoint named ${verificationUri}, which is not https`,
    );
  }
  return {
    deviceCode: device.device_code,
    userCode: device.user_code,
    verificationUri,
    intervalMs: device.interval !== undefined ? device.interval * 1000 : DEVICE_POLL_MS,
    deadline: Date.now() + lifetime * 1000,
  };
}

/**
 * The device grant's wait for the person: `card` raises the card that
 * shows the code, with the signal that closes it. Turning the card down,
 * or the caller's signal, stops the poll; the card closes when the poll
 * ends. A grant that lands after a stop ends the wait as stopped.
 */
export async function deviceGrant(
  fetch: OAuthFetch,
  endpoint: string,
  code: DeviceCode,
  fields: Record<string, string | undefined>,
  card: (signal: AbortSignal) => Promise<{ allow: boolean }>,
  signal: AbortSignal,
): Promise<{ grant: Grant } | { ended: string }> {
  const stop = new AbortController();
  const until = AbortSignal.any([signal, stop.signal]);
  void card(until).then(
    (answer) => {
      if (!answer.allow) stop.abort();
    },
    () => stop.abort(),
  );
  try {
    const polled = await pollDevice(fetch, endpoint, code, fields, until);
    return until.aborted ? { ended: 'the device grant was stopped' } : polled;
  } finally {
    stop.abort();
  }
}

/** Polls the token endpoint until the person approved the code: the
 *  grant, or the words for why it ended. The signal stops the poll. */
async function pollDevice(
  fetch: OAuthFetch,
  endpoint: string,
  code: DeviceCode,
  fields: Record<string, string | undefined>,
  signal: AbortSignal,
): Promise<{ grant: Grant } | { ended: string }> {
  let wait = code.intervalMs;
  while (Date.now() < code.deadline) {
    await sleep(wait, undefined, { signal }).catch(() => {});
    if (signal.aborted) return { ended: 'the device grant was stopped' };
    const answer = await tokenRequest(fetch, endpoint, {
      ...fields,
      grant_type: DEVICE_GRANT,
      device_code: code.deviceCode,
    }).catch(() => null);
    if (!answer) continue;
    if (answer.grant) return { grant: answer.grant };
    if (answer.error === 'slow_down') wait += 5_000;
    else if (answer.error !== 'authorization_pending') {
      return { ended: `the device grant ended: ${answer.error ?? answer.status}` };
    }
  }
  return { ended: 'the device grant expired before the person approved it' };
}

/** A grant kept under one keychain account, with what its refresh needs. */
export interface KeptGrant {
  accessToken: string;
  refreshToken?: string;
  /** Epoch ms of the grant; `expiresInMs` absent when the server named no
   *  lifetime. */
  issuedAt: number;
  expiresInMs?: number;
  tokenEndpoint: string;
  /** The RFC 7009 endpoint the issuer's metadata names. */
  revocationEndpoint?: string;
  clientId: string;
  clientSecret?: string;
  resource?: string;
}

/** The token fields a fresh grant gives a kept one. */
export function freshTokens(
  grant: Grant,
): Pick<KeptGrant, 'accessToken' | 'refreshToken' | 'issuedAt' | 'expiresInMs'> {
  return {
    accessToken: grant.accessToken,
    ...(grant.refreshToken && { refreshToken: grant.refreshToken }),
    issuedAt: Date.now(),
    ...(grant.expiresInMs !== undefined && { expiresInMs: grant.expiresInMs }),
  };
}

/**
 * Grants kept in a keychain, one per account. A token past half its
 * lifetime is refreshed by one request that every caller waits on, so a
 * rotating refresh token is spent once. The answer is written only while
 * the account still holds the refresh token the request spent, so a
 * sign-out or a new sign-in during the request stands.
 */
export class KeptGrants<T extends KeptGrant> {
  private readonly refreshing = new Map<string, Promise<T | null>>();

  /** `renewed` sets what a refresh's grant changes beyond the tokens. */
  constructor(
    private readonly secrets: KeychainStore,
    private readonly renewed: (next: T, grant: Grant) => T = (next) => next,
  ) {}

  get(account: string): T | null {
    const raw = this.secrets.get(account);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  keep(account: string, grant: T): void {
    this.secrets.set(account, JSON.stringify(grant));
  }

  forget(account: string): void {
    this.secrets.delete(account);
  }

  /**
   * Forgets the account's grant once a refresh in flight settled, then
   * revokes it at the endpoint its issuer names (RFC 7009): the refresh
   * token when the grant holds one, else the access token, with the
   * client's credentials as the token request sends them. Null once the
   * service confirmed it, or when the issuer names no endpoint; else the
   * words that `service` may still hold the access.
   */
  async logout(account: string, fetch: OAuthFetch, service: string): Promise<string | null> {
    await this.refreshing.get(account)?.catch(() => null);
    const held = this.get(account);
    this.forget(account);
    if (!held?.revocationEndpoint) return null;
    let reason: string;
    try {
      const res = await fetch(held.revocationEndpoint, {
        method: 'POST',
        headers: FORM_HEADERS,
        body: formBody({
          token: held.refreshToken ?? held.accessToken,
          token_type_hint: held.refreshToken ? 'refresh_token' : 'access_token',
          client_id: held.clientId,
          client_secret: held.clientSecret,
        }),
      });
      if (ok(res.status)) return null;
      const error = jsonObject(res.body)?.error;
      reason = `it answered ${typeof error === 'string' ? error : res.status}`;
    } catch (e) {
      reason = e instanceof Error ? e.message : String(e);
    }
    return `Hearthscale forgot the sign-in, but ${service} did not confirm that it ended the access (${reason}). The service may still hold the access until it is ended on its own account page.`;
  }

  /** The access token, refreshed past half its lifetime; null when none
   *  is held or it expired beyond a refresh. `note` takes the words of a
   *  refresh that failed. */
  async token(
    account: string,
    fetch: OAuthFetch,
    note: (message: string) => Promise<void>,
  ): Promise<string | null> {
    let held = this.get(account);
    if (
      held?.refreshToken &&
      held.expiresInMs !== undefined &&
      Date.now() > held.issuedAt + held.expiresInMs / 2
    ) {
      held = await this.refresh(account, held, fetch, note);
    }
    if (!held) return null;
    return held.expiresInMs !== undefined && Date.now() > held.issuedAt + held.expiresInMs
      ? null
      : held.accessToken;
  }

  /** What the account holds once the refresh settled. A refresh token the
   *  server refuses as `invalid_grant` is dropped, so it is not sent
   *  again: the access token serves until it expires, and then the
   *  account needs a new sign-in. */
  private refresh(
    account: string,
    held: T,
    fetch: OAuthFetch,
    note: (message: string) => Promise<void>,
  ): Promise<T | null> {
    const running = this.refreshing.get(account);
    if (running) return running;
    const refreshing = (async () => {
      let words: string;
      try {
        const answer = await tokenRequest(fetch, held.tokenEndpoint, {
          grant_type: 'refresh_token',
          refresh_token: held.refreshToken,
          client_id: held.clientId,
          client_secret: held.clientSecret,
          resource: held.resource,
        });
        const current = this.get(account);
        if (answer.grant) {
          if (!current || current.refreshToken !== held.refreshToken) return current;
          const next = this.renewed({ ...current, ...freshTokens(answer.grant) }, answer.grant);
          this.keep(account, next);
          return next;
        }
        words = refusedWords(answer);
        if (
          answer.error === 'invalid_grant' &&
          current &&
          current.refreshToken === held.refreshToken
        ) {
          const { refreshToken: _spent, ...kept } = current;
          this.keep(account, kept as T);
        }
      } catch (e) {
        words = e instanceof Error ? e.message : String(e);
      }
      await note(`the refresh at ${held.tokenEndpoint} failed: ${words}`);
      return this.get(account);
    })().finally(() => this.refreshing.delete(account));
    this.refreshing.set(account, refreshing);
    return refreshing;
  }
}
