/**
 * An app's sign-ins to online services of its own. The backend names the
 * issuer and its own client; the daemon runs the grant, keeps the tokens
 * in the apps' keychain under `app:<id>/login/<issuer>`, refreshes them
 * past half their lifetime, and hands the backend only the access token.
 * Every request goes through the app's relay, and every endpoint must be
 * a host the app may reach. A card names the page the person signs in at
 * and the scopes before anything opens. With the loopback grant, the
 * window that answers the card opens the listener and the browser, and
 * the daemon redeems the code with the verifier that never leaves it;
 * with the device grant, the card shows the code and the address, and
 * the daemon polls until the person has approved it. A sign-out revokes
 * the tokens where the issuer's metadata names a revocation endpoint,
 * and forgets them either way.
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
import { Refusal, refusing } from '../authority/principals.ts';
import type { LocalLog } from '../boot/log.ts';
import type { KeychainStore } from '../boot/secrets.ts';
import type { AskResolution, Asks } from '../consent/asks.ts';
import { allows, bare } from '../env/hosts.ts';
import {
  authorizationUrl,
  callbackCode,
  deviceCode,
  deviceGrant,
  freshTokens,
  issuerMetadata,
  KeptGrants,
  LOGIN_TTL_MS,
  loopbackRedirect,
  pkce,
  refusedWords,
  registerClient,
  tokenRequest,
  withinLimit,
  type Grant,
  type KeptGrant,
  type OAuthFetch,
} from '../env/oauth.ts';
import type { Relay } from '../env/relay.ts';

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
interface LoginCaller {
  app: string;
  name: string;
  hosts: string[];
}

/** Raises the sign-in card where the call that asked for it is; a
 *  deadline, in epoch ms, replaces the card's own. */
type LoginAsk = (
  input: { kind: AskKind; facts: AskFacts; options: AskOption[]; deadline?: number },
  signal?: AbortSignal,
) => Promise<AskResolution>;

interface HeldLogin extends KeptGrant {
  /** Epoch ms of the sign-in. */
  since: number;
  /** The scopes the token covers. */
  scopes: string[];
  /** The scopes the sign-in asked for. */
  asked: string[];
}

interface Endpoints {
  authorization?: string;
  token: string;
  device?: string;
  registration?: string;
  revocation?: string;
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

/** The scopes a grant covers: the ones the service names, split at spaces
 *  and at the commas some services put between them, else the ones asked
 *  for. */
const grantedScopes = (grant: Grant, asked: string[]): string[] =>
  grant.scope ? grant.scope.split(/[\s,]+/).filter(Boolean) : asked;

export class AppLogins {
  private readonly pending = new Map<string, Pending>();
  /** One sign-in at a time per app and issuer. */
  private readonly running = new Map<string, Promise<boolean>>();
  private readonly grants: KeptGrants<HeldLogin>;

  constructor(private readonly options: AppLoginsOptions) {
    this.grants = new KeptGrants<HeldLogin>(options.secrets, (next, grant) => ({
      ...next,
      scopes: grantedScopes(grant, next.scopes),
    }));
  }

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
    const key = account(caller.app, request.issuer);
    for (let running = this.running.get(key); running; running = this.running.get(key)) {
      await settled(running, signal);
      if (signal.aborted) return false;
    }
    const running = (async () =>
      (await this.covered(caller, request)) || this.run(caller, request, ask, signal))();
    this.running.set(key, running);
    try {
      return await running;
    } finally {
      if (this.running.get(key) === running) this.running.delete(key);
    }
  }

  /** The access token for the issuer, refreshed past half its lifetime;
   *  null when none is held or it expired beyond a refresh. */
  token(caller: Pick<LoginCaller, 'app' | 'hosts'>, issuer: string): Promise<string | null> {
    return this.grants.token(account(caller.app, issuer), this.via(caller), (message) =>
      this.note(caller.app, message),
    );
  }

  /** Forgets the app's tokens for the issuer, revoked at the service
   *  where its metadata names a revocation endpoint; the answer is the
   *  words when the service may still hold the access. */
  async logout(caller: LoginCaller, issuer: string, by: PrincipalRef): Promise<string | null> {
    const key = account(caller.app, issuer);
    if (!this.grants.get(key)) return null;
    const via = this.via(caller);
    const words = await this.grants.logout(
      key,
      async (url, init) => {
        const target = secure(url);
        if (!mayReach(caller, target)) {
          await this.note(
            caller.app,
            `the revocation endpoint ${target.host} is not in environment.network, so the revoke was not sent`,
          );
          throw new Error(`${caller.name} may not reach ${target.host}`);
        }
        return via(url, init);
      },
      new URL(issuer).host,
    );
    await this.options.authority.append(by, { type: 'app.logout', app: caller.app, issuer });
    if (words) await this.note(caller.app, words);
    return words;
  }

  /** Forgets every sign-in of an app that is not installed, each
   *  revoked at the revocation endpoint kept with it: with no manifest,
   *  that endpoint's host is the one host the request may reach. Naming
   *  the host lifts the relay's refusal of a private address, so only an
   *  https endpoint is sent to, where a host on this computer or the local
   *  network would need a certificate for its name. The answer is the
   *  words, as a sign-out's, for each service that may still hold the
   *  access. */
  async forgetAll(app: string): Promise<string | null> {
    const prefix = account(app, '');
    const words: string[] = [];
    for (const name of this.options.secrets.accounts(prefix)) {
      const said = await this.grants.logout(
        name,
        async (url, init) => {
          const target = new URL(url);
          if (target.protocol !== 'https:') throw new Error(`${url} is not an https address`);
          return this.via({ app, hosts: [target.host] })(url, init);
        },
        new URL(name.slice(prefix.length)).host,
      );
      if (said) words.push(said);
    }
    for (const said of words) await this.note(app, said);
    return words.length > 0 ? words.join(' ') : null;
  }

  /** The services the app is signed in to. */
  list(app: string): AppSignIn[] {
    const prefix = account(app, '');
    return this.options.secrets.accounts(prefix).flatMap((name) => {
      const issuer = name.slice(prefix.length);
      const held = this.grants.get(name);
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
    await refusing('invalid', () => loopbackRedirect(redirectUri));
    const card = this.options.asks
      .list()
      .find((a) => a.kind === 'app.login' && a.facts.login === loginId);
    if (!card) throw new Refusal('not-found', 'the sign-in card is no longer open');
    const { caller, request, endpoints } = pending;
    const clientId =
      request.clientId ??
      (await refusing('refused', () =>
        registerClient(this.via(caller), endpoints.registration!, {
          name: caller.name,
          redirectUri,
          grant: 'loopback',
        }),
      ));
    if (!clientId) throw new Refusal('refused', `${request.issuer} registered no client`);
    // Another window's start may have taken the sign-in during the
    // registration.
    if (pending.started) {
      throw new Refusal('not-found', 'no sign-in waits for a window under this id');
    }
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
      const code = callbackCode(callback, { state: pending.state, issuer: request.issuer });
      const answer = await tokenRequest(this.via(caller), endpoints.token, {
        grant_type: 'authorization_code',
        code,
        redirect_uri: started.redirectUri,
        client_id: started.clientId,
        client_secret: request.clientSecret,
        code_verifier: pending.verifier,
        resource: request.resource,
      });
      if (!answer.grant) throw new Error(refusedWords(answer));
      await this.keep(caller.app, request, started.clientId, endpoints, answer.grant, started.by);
      pending.settle(true);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      await this.note(caller.app, `the sign-in to ${request.issuer} failed: ${message}`);
      pending.settle(false);
      throw new Refusal('refused', message);
    }
  }

  /** Whether a held token already covers the request: the same client,
   *  each scope asked for at the held sign-in or granted, and a token that
   *  is still good. A second card for the scopes of the held sign-in
   *  cannot change the service's answer. */
  private async covered(caller: LoginCaller, request: OAuthLogin): Promise<boolean> {
    const held = this.grants.get(account(caller.app, request.issuer));
    if (!held) return false;
    if (request.clientId && request.clientId !== held.clientId) return false;
    const known = new Set([...held.asked, ...held.scopes]);
    if (!(request.scopes ?? []).every((scope) => known.has(scope))) return false;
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
        ...(meta.revocation_endpoint && { revocation: meta.revocation_endpoint }),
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
          facts: {
            issuer: request.issuer,
            authorizationEndpoint: endpoints.authorization,
            scopes: request.scopes ?? [],
            login: id,
          },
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
    secure(code.verificationUri);
    let answeredBy: PrincipalRef | undefined;
    const polled = await deviceGrant(
      fetch,
      endpoints.token,
      code,
      { client_id: clientId, client_secret: request.clientSecret, resource: request.resource },
      async (until) => {
        const answer = await ask(
          {
            kind: 'app.login',
            facts: {
              issuer: request.issuer,
              scopes: request.scopes ?? [],
              userCode: code.userCode,
              verificationUri: code.verificationUri,
            },
            options: [{ id: 'yes', label: 'Done' }],
            deadline: code.deadline,
          },
          until,
        );
        answeredBy = answer.answeredBy;
        return answer;
      },
      signal,
    );
    if ('ended' in polled) {
      await this.note(caller.app, `the sign-in to ${request.issuer}: ${polled.ended}`);
      return false;
    }
    // A grant that lands before anyone pressed Done is the app's act.
    await this.keep(
      caller.app,
      request,
      clientId,
      endpoints,
      polled.grant,
      answeredBy ?? { kind: 'app', id: caller.app },
    );
    return true;
  }

  private async keep(
    app: string,
    request: OAuthLogin,
    clientId: string,
    endpoints: Endpoints,
    grant: Grant,
    by: PrincipalRef,
  ): Promise<void> {
    const fresh = freshTokens(grant);
    this.grants.keep(account(app, request.issuer), {
      ...fresh,
      since: fresh.issuedAt,
      tokenEndpoint: endpoints.token,
      ...(endpoints.revocation && { revocationEndpoint: endpoints.revocation }),
      clientId,
      ...(request.clientSecret && { clientSecret: request.clientSecret }),
      ...(request.resource && { resource: request.resource }),
      scopes: grantedScopes(grant, request.scopes ?? []),
      asked: request.scopes ?? [],
    });
    await this.options.authority.append(by, { type: 'app.login', app, issuer: request.issuer });
  }

  /** The shared OAuth steps' fetch for an app: its relay, under its
   *  hosts, each request within a time limit, and its redirects only to
   *  https or to this computer. */
  private via(caller: Pick<LoginCaller, 'app' | 'hosts'>): OAuthFetch {
    return async (url, init) => {
      const answer = await withinLimit(url, (signal) =>
        this.options.relay.fetch(
          caller.app,
          caller.hosts,
          {
            url,
            method: init.method,
            ...(init.headers && { headers: init.headers }),
            ...(init.body !== undefined && { body: Buffer.from(init.body).toString('base64') }),
          },
          { secure: true, signal },
        ),
      );
      return { status: answer.status, body: Buffer.from(answer.body, 'base64').toString('utf8') };
    };
  }

  private note(app: string, message: string): Promise<void> {
    return this.options.log.write(`app:${app}`, 'info', message);
  }
}

/** Resolves once the promise settles or the signal ends the wait. */
function settled(promise: Promise<unknown>, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const done = () => {
      signal.removeEventListener('abort', done);
      resolve();
    };
    signal.addEventListener('abort', done, { once: true });
    promise.then(done, done);
  });
}

/** An address a sign-in may name: https, or http on this computer. */
function secure(address: string): URL {
  const url = new URL(address);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLoopbackUrl(address))) {
    throw new Error(`${address} is not an https address`);
  }
  return url;
}

/** Whether the app may reach the host of an address. */
function mayReach(caller: Pick<LoginCaller, 'hosts'>, url: URL): boolean {
  const port = url.port ? Number(url.port) : url.protocol === 'https:' ? 443 : 80;
  return allows(caller.hosts, bare(url.hostname), port);
}

/** An endpoint the sign-in may use: a secure address at a host the app
 *  may reach. */
function reachable(caller: LoginCaller, address: string): void {
  const url = secure(address);
  if (!mayReach(caller, url)) {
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
  if (secure(issuer).search) throw new Error('"issuer" carries no query');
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
