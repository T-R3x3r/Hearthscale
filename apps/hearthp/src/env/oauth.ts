/**
 * The OAuth steps the connector relay and the apps' sign-ins share: PKCE,
 * the authorization address, an issuer's RFC 8414 or OIDC metadata, RFC
 * 7591 registration of a public client, and the token endpoint's grants.
 * Every request goes through the caller's own fetch, which holds that
 * caller's address rules.
 */
import { createHash, randomBytes } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';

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
export interface IssuerMetadata {
  issuer?: string;
  authorization_endpoint?: string;
  token_endpoint?: string;
  registration_endpoint?: string;
  device_authorization_endpoint?: string;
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

/** A JSON document; a status outside 2xx is an error. */
export async function getJson(fetch: OAuthFetch, url: string): Promise<unknown> {
  const res = await fetch(url, { method: 'GET', headers: { accept: 'application/json' } });
  if (!ok(res.status)) throw new Error(`${url} answered ${res.status}`);
  return JSON.parse(res.body) as unknown;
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
    const found = await getJson(fetch, address).catch(() => null);
    if (found && typeof found === 'object') return found as IssuerMetadata;
  }
  return null;
}

/** RFC 7591 registration of a public (PKCE) client; null when the server
 *  issues none. */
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
  }).catch(() => null);
  if (!res || !ok(res.status)) return null;
  const body = JSON.parse(res.body) as { client_id?: string };
  return body.client_id ?? null;
}

/** One request at the token endpoint: the grant, or the status and the
 *  error the server named. Fields left undefined are not sent. */
export async function tokenRequest(
  fetch: OAuthFetch,
  endpoint: string,
  fields: Record<string, string | undefined>,
): Promise<{ status: number; grant?: Grant; error?: string }> {
  const body = new URLSearchParams();
  for (const [key, value] of Object.entries(fields)) if (value !== undefined) body.set(key, value);
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body: body.toString(),
  });
  let answer: {
    access_token?: unknown;
    refresh_token?: unknown;
    expires_in?: unknown;
    scope?: unknown;
    error?: unknown;
  } = {};
  try {
    answer = JSON.parse(res.body) as typeof answer;
  } catch {
    // A body that is not JSON carries neither a grant nor an error name.
  }
  const error = typeof answer.error === 'string' ? answer.error : undefined;
  if (!ok(res.status) || typeof answer.access_token !== 'string') {
    return { status: res.status, ...(error && { error }) };
  }
  return {
    status: res.status,
    grant: {
      accessToken: answer.access_token,
      ...(typeof answer.refresh_token === 'string' && { refreshToken: answer.refresh_token }),
      ...(typeof answer.expires_in === 'number' && { expiresInMs: answer.expires_in * 1000 }),
      ...(typeof answer.scope === 'string' && { scope: answer.scope }),
    },
  };
}

/** The device authorization grant's first step: a code for the person to
 *  enter at the verification address. */
export async function deviceCode(
  fetch: OAuthFetch,
  endpoint: string,
  fields: Record<string, string | undefined>,
): Promise<DeviceCode> {
  const body = new URLSearchParams();
  for (const [key, value] of Object.entries(fields)) if (value !== undefined) body.set(key, value);
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body: body.toString(),
  });
  if (!ok(res.status)) throw new Error(`the device authorization endpoint answered ${res.status}`);
  const device = JSON.parse(res.body) as {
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
  return {
    deviceCode: device.device_code,
    userCode: device.user_code,
    verificationUri: device.verification_uri_complete ?? device.verification_uri,
    intervalMs: device.interval !== undefined ? device.interval * 1000 : DEVICE_POLL_MS,
    deadline: Date.now() + (device.expires_in ?? 600) * 1000,
  };
}

/** Polls the token endpoint until the person approved the code: the
 *  grant, or the words for why it ended. The signal stops the poll. */
export async function pollDevice(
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
