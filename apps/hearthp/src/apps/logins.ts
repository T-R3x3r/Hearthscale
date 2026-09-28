/**
 * An app's sign-ins to online services of its own. The backend names the
 * issuer and its own client; the daemon runs the grant, keeps the tokens
 * in the apps' keychain under `app:<id>/login/<issuer>`, refreshes them
 * past half their lifetime, and hands the backend only the access token.
 * Every request goes through the app's relay, and every endpoint must be
 * a host the app may reach. A card names the service and the scopes
 * before anything opens. With the loopback grant, the window that
 * answers the card opens the listener and the browser, and the daemon
 * redeems the code with the verifier that never leaves it; with the
 * device grant, the card shows the code and the address, and the daemon
 * polls until the person has approved it.
 */
import { randomUUID } from 'node:crypto';
import {
  isLoopbackUrl,
  type AppSignIn,
  type AskFacts,
  type AskKind,
  type AskOption,
  type OAuthLogin,
  type PrincipalRef,
} from '@hearthscale/contract';
import type { AuthorityLog } from '../authority/log.ts';
import { Refusal } from '../authority/principals.ts';
import type { LocalLog } from '../boot/log.ts';
import type { KeychainStore } from '../boot/secrets.ts';
import type { AskResolution, Asks } from '../consent/asks.ts';
import { allows } from '../env/hosts.ts';
import {
  authorizationUrl,
  deviceCode,
  issuerMetadata,
  pkce,
  pollDevice,
  registerClient,
  tokenRequest,
  type Grant,
  type OAuthFetch,
} from '../env/oauth.ts';
import type { Relay } from '../env/relay.ts';

/** How long a loopback sign-in waits for the browser to come back, from
 *  the window's start. */
const LOGIN_TTL_MS = 10 * 60_000;

/** The authorization-address fields the protocol sets itself. */
const PROTOCOL_PARAMS = new Set([
  'response_type',
  'client_id',
  'redirect_uri',
  'code_challenge',
  'code_challenge_method',
  'state',
  'scope',
  'resource',
]);

/** The app a sign-in is for: its name for a registered client, and the
 *  hosts it may reach now. */
export interface LoginCaller {
  app: string;
  name: string;
  hosts: string[];
}

/** Raises the sign-in card where the call that asked for it is. */
export type LoginAsk = (
  input: { kind: AskKind; facts: AskFacts; options: AskOption[] },
  signal?: AbortSignal,
) => Promise<AskResolution>;

interface HeldLogin {
  accessToken: string;
  refreshToken?: string;
  /** Epoch ms of the grant; `expiresInMs` absent when the server named no
   *  lifetime. */
  issuedAt: number;
  expiresInMs?: number;
  /** Epoch ms of the sign-in. */
  since: number;
  tokenEndpoint: string;
  clientId: string;
  clientSecret?: string;
  resource?: string;
  /** The scopes the person was asked for. */
  scopes: string[];
}

interface Endpoints {
  authorization?: string;
  token: string;
  device?: string;
  registration?: string;
}

/** A loopback sign-in that waits for a window: the card first, then the
 *  window's start, then the browser's callback. */
interface Pending {
  caller: LoginCaller;
  request: OAuthLogin;
  endpoints: Endpoints;
  verifier: string;
  challenge: string;
  state: string;
  started: { redirectUri: string; clientId: string; by: PrincipalRef } | null;
  settle: (landed: boolean) => void;
  /** Ends the wait for the browser once the window started. */
  timer?: NodeJS.Timeout;
}

interface AppLoginsOptions {
  secrets: KeychainStore;
  relay: Relay;
  asks: Asks;
  authority: AuthorityLog;
  log: LocalLog;
}

const account = (app: string, issuer: string) => `app:${app}/login/${issuer}`;

export class AppLogins {
  private readonly pending = new Map<string, Pending>();
  /** One sign-in at a time per app and issuer. */
  private readonly running = new Map<string, Promise<boolean>>();
  /** One refresh at a time per app and issuer, so a rotating refresh
   *  token is spent once. */
  private readonly refreshing = new Map<string, Promise<HeldLogin | null>>();

  constructor(private readonly options: AppLoginsOptions) {}

  /** True once a token for the issuer covers the scopes: at once when one
   *  is held, else after the card and the grant. The signal ends the wait
   *  with false. */
  async login(
    caller: LoginCaller,
    raw: unknown,
    ask: LoginAsk,
    signal: AbortSignal,
  ): Promise<boolean> {
    const request = parseLogin(raw);
    const key = `${caller.app}\n${request.issuer}`;
    for (let running = this.running.get(key); running; running = this.running.get(key)) {
      await running.catch(() => false);
    }
    if (await this.covered(caller, request)) return true;
    const running = this.run(caller, request, ask, signal);
    this.running.set(key, running);
    try {
      return await running;
    } finally {
      if (this.running.get(key) === running) this.running.delete(key);
    }
  }

  /** The access token for the issuer, refreshed past half its lifetime;
   *  null when none is held or it expired beyond a refresh. */
  async token(caller: Pick<LoginCaller, 'app' | 'hosts'>, issuer: string): Promise<string | null> {
    const held = this.held(caller.app, issuer);
    if (!held) return null;
    if (held.expiresInMs === undefined) return held.accessToken;
    const now = Date.now();
    if (now <= held.issuedAt + held.expiresInMs / 2) return held.accessToken;
    if (held.refreshToken) {
      const refreshed = await this.refresh(caller, issuer, held);
      if (refreshed) return refreshed.accessToken;
    }
    return now > held.issuedAt + held.expiresInMs ? null : held.accessToken;
  }

  /** Forgets the app's tokens for the issuer. */
  async logout(app: string, issuer: string, by: PrincipalRef): Promise<void> {
    if (!this.held(app, issuer)) return;
    this.options.secrets.delete(account(app, issuer));
    await this.options.authority.append(by, { type: 'app.logout', app, issuer });
  }

  /** The services the app is signed in to. */
  list(app: string): AppSignIn[] {
    const prefix = account(app, '');
    return this.options.secrets.accounts(prefix).flatMap((name) => {
      const issuer = name.slice(prefix.length);
      const held = this.held(app, issuer);
      return held
        ? [{ issuer, scopes: held.scopes, since: new Date(held.since).toISOString() }]
        : [];
    });
  }

  /** A window's start of a loopback sign-in it drew the card for: the
   *  card is answered in the window's name, and the answer is the address
   *  its browser opens. */
  async start(loginId: string, redirectUri: string, by: PrincipalRef): Promise<string> {
    const pending = this.pending.get(loginId);
    if (!pending || pending.started) {
      throw new Refusal('not-found', 'no sign-in waits for a window under this id');
    }
    const redirect = URL.parse(redirectUri);
    if (
      !redirect ||
      redirect.protocol !== 'http:' ||
      (redirect.hostname !== '127.0.0.1' && redirect.hostname !== 'localhost')
    ) {
      throw new Refusal(
        'invalid',
        'the redirect must be http://127.0.0.1:<port> or http://localhost:<port>',
      );
    }
    const card = this.options.asks
      .list()
      .find((a) => a.kind === 'app.login' && a.facts.login === loginId);
    if (!card) throw new Refusal('not-found', 'the sign-in card is no longer open');
    const { caller, request, endpoints } = pending;
    const clientId =
      request.clientId ??
      (await registerClient(this.via(caller), endpoints.registration!, {
        name: caller.name,
        redirectUri,
        grant: 'loopback',
      }).catch(() => null));
    if (!clientId) throw new Refusal('refused', `${request.issuer} registered no client`);
    pending.started = { redirectUri, clientId, by };
    if (!(await this.options.asks.answer(card.id, { allow: true, option: 'yes' }, by))) {
      pending.started = null;
      throw new Refusal('not-found', 'the sign-in card was answered already');
    }
    pending.timer = setTimeout(() => pending.settle(false), LOGIN_TTL_MS);
    return authorizationUrl(endpoints.authorization!, {
      clientId,
      redirectUri,
      challenge: pending.challenge,
      state: pending.state,
      ...(request.resource && { resource: request.resource }),
      ...(request.scopes?.length && { scope: request.scopes.join(' ') }),
      ...(request.params && { params: request.params }),
    });
  }

  /** What the browser brought back to the window's listener: checked,
   *  and redeemed with the verifier. */
  async finish(
    loginId: string,
    callback: { code?: string; state?: string; iss?: string; error?: string },
  ): Promise<void> {
    const pending = this.pending.get(loginId);
    if (!pending?.started) throw new Refusal('not-found', 'no sign-in waits for this callback');
    this.pending.delete(loginId);
    const { caller, request, endpoints, started } = pending;
    try {
      if (callback.error) throw new Error(`${request.issuer} answered ${callback.error}`);
      if (!callback.code) throw new Error('the sign-in page came back without a code');
      if (callback.state !== pending.state) throw new Error('the callback state did not match');
      if (callback.iss && new URL(callback.iss).origin !== new URL(request.issuer).origin) {
        throw new Error('the callback issuer did not match');
      }
      const answer = await tokenRequest(this.via(caller), endpoints.token, {
        grant_type: 'authorization_code',
        code: callback.code,
        redirect_uri: started.redirectUri,
        client_id: started.clientId,
        client_secret: request.clientSecret,
        code_verifier: pending.verifier,
        resource: request.resource,
      });
      if (!answer.grant) throw new Error(refusedWords(answer));
      await this.keep(
        caller.app,
        request,
        started.clientId,
        endpoints.token,
        answer.grant,
        started.by,
      );
      pending.settle(true);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      await this.note(caller.app, `the sign-in to ${request.issuer} failed: ${message}`);
      pending.settle(false);
      throw new Refusal('refused', message);
    }
  }

  /** Whether a held token already covers the request: the same client,
   *  every scope asked for, and a token that is still good. */
  private async covered(caller: LoginCaller, request: OAuthLogin): Promise<boolean> {
    const held = this.held(caller.app, request.issuer);
    if (!held) return false;
    if (request.clientId && request.clientId !== held.clientId) return false;
    if (!(request.scopes ?? []).every((scope) => held.scopes.includes(scope))) return false;
    return (await this.token(caller, request.issuer)) !== null;
  }

  private async run(
    caller: LoginCaller,
    request: OAuthLogin,
    ask: LoginAsk,
    signal: AbortSignal,
  ): Promise<boolean> {
    const endpoints = await this.endpointsOf(caller, request);
    return (request.grant ?? 'loopback') === 'device'
      ? this.device(caller, request, endpoints, ask, signal)
      : this.loopback(caller, request, endpoints, ask, signal);
  }

  /** The endpoints the app named, or the ones the issuer's metadata
   *  names, each an https address of a host the app may reach. */
  private async endpointsOf(caller: LoginCaller, request: OAuthLogin): Promise<Endpoints> {
    let endpoints: Endpoints;
    if (request.endpoints) {
      endpoints = request.endpoints;
    } else {
      reachable(caller, request.issuer);
      const meta = await issuerMetadata(this.via(caller), request.issuer);
      if (!meta?.token_endpoint) {
        throw new Error(
          `${request.issuer} publishes no authorization-server metadata; name its endpoints`,
        );
      }
      if (meta.issuer && meta.issuer !== request.issuer) {
        throw new Error(`the metadata at ${request.issuer} names the issuer ${meta.issuer}`);
      }
      endpoints = {
        token: meta.token_endpoint,
        ...(meta.authorization_endpoint && { authorization: meta.authorization_endpoint }),
        ...(meta.device_authorization_endpoint && {
          device: meta.device_authorization_endpoint,
        }),
        ...(meta.registration_endpoint && { registration: meta.registration_endpoint }),
      };
    }
    if (!request.clientId && !endpoints.registration) {
      throw new Error(`${request.issuer} registers no clients itself; pass clientId`);
    }
    return endpoints;
  }

  private async loopback(
    caller: LoginCaller,
    request: OAuthLogin,
    endpoints: Endpoints,
    ask: LoginAsk,
    signal: AbortSignal,
  ): Promise<boolean> {
    if (!endpoints.authorization) {
      throw new Error(`${request.issuer} names no authorization endpoint`);
    }
    for (const address of [
      endpoints.authorization,
      endpoints.token,
      ...(request.clientId ? [] : [endpoints.registration!]),
    ]) {
      reachable(caller, address);
    }
    const { verifier, challenge, state } = pkce();
    const id = randomUUID();
    let settle!: (landed: boolean) => void;
    const landed = new Promise<boolean>((resolve) => (settle = resolve));
    const stop = () => settle(false);
    signal.addEventListener('abort', stop, { once: true });
    const pending: Pending = {
      caller,
      request,
      endpoints,
      verifier,
      challenge,
      state,
      started: null,
      settle,
    };
    this.pending.set(id, pending);
    try {
      const answer = await ask(
        {
          kind: 'app.login',
          facts: { issuer: request.issuer, scopes: request.scopes ?? [], login: id },
          options: [{ id: 'yes', label: 'Sign in' }],
        },
        signal,
      );
      if (!answer.allow) return false;
      if (!pending.started) {
        await this.note(
          caller.app,
          `the sign-in card for ${request.issuer} was answered where no browser could open`,
        );
        return false;
      }
      return await landed;
    } finally {
      clearTimeout(pending.timer);
      signal.removeEventListener('abort', stop);
      this.pending.delete(id);
    }
  }

  private async device(
    caller: LoginCaller,
    request: OAuthLogin,
    endpoints: Endpoints,
    ask: LoginAsk,
    signal: AbortSignal,
  ): Promise<boolean> {
    if (!endpoints.device) {
      throw new Error(`${request.issuer} offers no device authorization endpoint`);
    }
    for (const address of [
      endpoints.device,
      endpoints.token,
      ...(request.clientId ? [] : [endpoints.registration!]),
    ]) {
      reachable(caller, address);
    }
    const fetch = this.via(caller);
    const clientId =
      request.clientId ??
      (await registerClient(fetch, endpoints.registration!, {
        name: caller.name,
        redirectUri: null,
        grant: 'device',
      }));
    if (!clientId) throw new Error(`${request.issuer} registered no client`);
    const code = await deviceCode(fetch, endpoints.device, {
      client_id: clientId,
      client_secret: request.clientSecret,
      scope: request.scopes?.length ? request.scopes.join(' ') : undefined,
      resource: request.resource,
    });
    // The card shows the code until the grant lands; turning it down, or
    // the call's end, stops the poll.
    const stop = new AbortController();
    const end = () => stop.abort();
    signal.addEventListener('abort', end, { once: true });
    void ask(
      {
        kind: 'app.login',
        facts: {
          issuer: request.issuer,
          scopes: request.scopes ?? [],
          userCode: code.userCode,
          verificationUri: code.verificationUri,
        },
        options: [{ id: 'yes', label: 'Done' }],
      },
      stop.signal,
    ).then(
      (answer) => {
        if (!answer.allow) stop.abort();
      },
      () => stop.abort(),
    );
    try {
      const polled = await pollDevice(
        fetch,
        endpoints.token,
        code,
        { client_id: clientId, client_secret: request.clientSecret, resource: request.resource },
        stop.signal,
      );
      if ('ended' in polled) {
        await this.note(caller.app, `the sign-in to ${request.issuer}: ${polled.ended}`);
        return false;
      }
      await this.keep(caller.app, request, clientId, endpoints.token, polled.grant, {
        kind: 'core',
      });
      return true;
    } finally {
      stop.abort();
      signal.removeEventListener('abort', end);
    }
  }

  private held(app: string, issuer: string): HeldLogin | null {
    const raw = this.options.secrets.get(account(app, issuer));
    if (!raw) return null;
    try {
      return JSON.parse(raw) as HeldLogin;
    } catch {
      return null;
    }
  }

  private async keep(
    app: string,
    request: OAuthLogin,
    clientId: string,
    tokenEndpoint: string,
    grant: Grant,
    by: PrincipalRef,
  ): Promise<void> {
    const now = Date.now();
    const held: HeldLogin = {
      accessToken: grant.accessToken,
      ...(grant.refreshToken && { refreshToken: grant.refreshToken }),
      issuedAt: now,
      ...(grant.expiresInMs !== undefined && { expiresInMs: grant.expiresInMs }),
      since: now,
      tokenEndpoint,
      clientId,
      ...(request.clientSecret && { clientSecret: request.clientSecret }),
      ...(request.resource && { resource: request.resource }),
      scopes: request.scopes ?? [],
    };
    this.options.secrets.set(account(app, request.issuer), JSON.stringify(held));
    await this.options.authority.append(by, { type: 'app.login', app, issuer: request.issuer });
  }

  private refresh(
    caller: Pick<LoginCaller, 'app' | 'hosts'>,
    issuer: string,
    held: HeldLogin,
  ): Promise<HeldLogin | null> {
    const key = `${caller.app}\n${issuer}`;
    const running = this.refreshing.get(key);
    if (running) return running;
    const refreshing = (async () => {
      const answer: { status: number; grant?: Grant; error?: string } = await tokenRequest(
        this.via(caller),
        held.tokenEndpoint,
        {
          grant_type: 'refresh_token',
          refresh_token: held.refreshToken,
          client_id: held.clientId,
          client_secret: held.clientSecret,
          resource: held.resource,
        },
      ).catch((e: unknown) => ({ status: 0, error: e instanceof Error ? e.message : String(e) }));
      if (!answer.grant) {
        await this.note(caller.app, `the refresh at ${issuer} failed: ${refusedWords(answer)}`);
        return null;
      }
      const next: HeldLogin = {
        ...held,
        accessToken: answer.grant.accessToken,
        issuedAt: Date.now(),
        ...(answer.grant.refreshToken && { refreshToken: answer.grant.refreshToken }),
        ...(answer.grant.expiresInMs !== undefined && { expiresInMs: answer.grant.expiresInMs }),
      };
      this.options.secrets.set(account(caller.app, issuer), JSON.stringify(next));
      return next;
    })().finally(() => this.refreshing.delete(key));
    this.refreshing.set(key, refreshing);
    return refreshing;
  }

  /** The shared OAuth steps' fetch for an app: its relay, under its
   *  hosts. */
  private via(caller: Pick<LoginCaller, 'app' | 'hosts'>): OAuthFetch {
    return async (url, init) => {
      const answer = await this.options.relay.fetch(caller.app, caller.hosts, {
        url,
        method: init.method,
        ...(init.headers && { headers: init.headers }),
        ...(init.body !== undefined && { body: Buffer.from(init.body).toString('base64') }),
      });
      return { status: answer.status, body: Buffer.from(answer.body, 'base64').toString('utf8') };
    };
  }

  private note(app: string, message: string): Promise<void> {
    return this.options.log.write(`app:${app}`, 'info', message);
  }
}

/** The token endpoint's refusal in words. */
function refusedWords(answer: { status: number; error?: string }): string {
  if (answer.error) return answer.error;
  return answer.status >= 200 && answer.status < 300
    ? 'the token endpoint returned no access token'
    : `the token endpoint answered ${answer.status}`;
}

/** An endpoint the sign-in may use: https, or http on this computer, at a
 *  host the app may reach. */
function reachable(caller: LoginCaller, address: string): void {
  const url = new URL(address);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLoopbackUrl(address))) {
    throw new Error(`${address} is not an https address`);
  }
  const port = url.port ? Number(url.port) : url.protocol === 'https:' ? 443 : 80;
  if (!allows(caller.hosts, url.hostname, port)) {
    throw new Error(
      `${url.host} is not a host ${caller.name} may reach; name it in environment.network`,
    );
  }
}

/** An address the request names: a URL without a fragment. */
function address(value: unknown, name: string): string {
  if (typeof value !== 'string') throw new Error(`"${name}" is a URL`);
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`"${name}" is a URL`);
  }
  if (url.hash) throw new Error(`"${name}" carries no fragment`);
  return value;
}

/** The request as the backend sent it, checked field by field. */
function parseLogin(raw: unknown): OAuthLogin {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('params is an object');
  const p = raw as Record<string, unknown>;
  const issuer = address(p.issuer, 'issuer');
  if (new URL(issuer).search) throw new Error('"issuer" carries no query');
  const text = (value: unknown, name: string): string | undefined => {
    if (value === undefined) return undefined;
    if (typeof value !== 'string' || !value) throw new Error(`"${name}" is a non-empty string`);
    return value;
  };
  const clientId = text(p.clientId, 'clientId');
  const clientSecret = text(p.clientSecret, 'clientSecret');
  let scopes: string[] | undefined;
  if (p.scopes !== undefined) {
    if (
      !Array.isArray(p.scopes) ||
      !p.scopes.every((s) => typeof s === 'string' && s && !/\s/.test(s))
    ) {
      throw new Error('"scopes" is a list of scope names');
    }
    scopes = p.scopes as string[];
  }
  const resource = p.resource === undefined ? undefined : address(p.resource, 'resource');
  let endpoints: OAuthLogin['endpoints'];
  if (p.endpoints !== undefined) {
    const e = p.endpoints as Record<string, unknown> | null;
    if (!e || typeof e !== 'object') throw new Error('"endpoints" is an object');
    endpoints = {
      token: address(e.token, 'endpoints.token'),
      ...(e.authorization !== undefined && {
        authorization: address(e.authorization, 'endpoints.authorization'),
      }),
      ...(e.device !== undefined && { device: address(e.device, 'endpoints.device') }),
    };
  }
  if (p.grant !== undefined && p.grant !== 'loopback' && p.grant !== 'device') {
    throw new Error('"grant" is "loopback" or "device"');
  }
  let params: Record<string, string> | undefined;
  if (p.params !== undefined) {
    const entries =
      p.params && typeof p.params === 'object' && !Array.isArray(p.params)
        ? Object.entries(p.params)
        : null;
    if (!entries || entries.some(([, v]) => typeof v !== 'string')) {
      throw new Error('"params" maps names to strings');
    }
    const taken = entries.find(([k]) => PROTOCOL_PARAMS.has(k));
    if (taken) throw new Error(`"params" may not set ${taken[0]}, which the sign-in sets itself`);
    params = Object.fromEntries(entries) as Record<string, string>;
  }
  return {
    issuer,
    ...(clientId && { clientId }),
    ...(clientSecret && { clientSecret }),
    ...(scopes && { scopes }),
    ...(resource && { resource }),
    ...(endpoints && { endpoints }),
    ...(p.grant !== undefined && { grant: p.grant as 'loopback' | 'device' }),
    ...(params && { params }),
  };
}
