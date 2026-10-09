/**
 * Fake MCP servers for the connector tests: a stdio connector folder whose
 * entry speaks MCP through the SDK the platform lends it, a Streamable
 * HTTP server answered by hand, and a minimal OAuth authorization server
 * for the sign-ins of connectors and apps. Every server listens on
 * loopback only and keeps what it was sent, so a test can read it.
 */
import { createHash, randomBytes } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { mkdir, writeFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { MANIFEST_API } from '../../packages/contract/src/index.ts';

/** The entry of the echo connector: six tools over the SDK's stdio
 *  transport, one of which adds a seventh while the server runs. */
export const ECHO_SERVER = `import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const server = new McpServer({ name: 'echo', version: '1.0.0' });
const text = (value) => ({ content: [{ type: 'text', text: value }] });

server.registerTool(
  'echo',
  {
    title: 'Echo',
    description: 'Answers the given text back unchanged.',
    inputSchema: { text: z.string().describe('The text to echo') },
    annotations: { readOnlyHint: true },
  },
  async ({ text: said }) => text('echo: ' + said),
);
server.registerTool(
  'secret',
  {
    description: 'Tells what the ECHO_TOKEN variable holds.',
    annotations: { readOnlyHint: true },
  },
  async () => text('ECHO_TOKEN=' + (process.env.ECHO_TOKEN ?? '(unset)')),
);
server.registerTool(
  'note',
  {
    description: 'Writes a note on the server.',
    inputSchema: { words: z.string() },
  },
  async ({ words }) => text('noted: ' + words),
);
server.registerTool(
  'fail',
  { description: 'Always fails.', annotations: { readOnlyHint: true } },
  async () => ({ isError: true, content: [{ type: 'text', text: 'the tool failed on purpose' }] }),
);
server.registerTool(
  'grow',
  {
    description: 'Adds a tool of the given name to the server.',
    inputSchema: { name: z.string() },
    annotations: { readOnlyHint: true },
  },
  async ({ name }) => {
    server.registerTool(
      name,
      { description: 'A tool the server added, named ' + name + '.', annotations: { readOnlyHint: true } },
      async () => text(name + ' ran'),
    );
    return text('grown ' + name);
  },
);
server.registerTool(
  'crash',
  { description: 'Ends the server process.', annotations: { readOnlyHint: true } },
  async () => {
    setTimeout(() => process.exit(3), 100);
    return text('ending');
  },
);

process.stderr.write('echo server started\\n');
await server.connect(new StdioServerTransport());
`;

/** The tools the echo server lists when it starts, in its order. */
export const ECHO_TOOLS = ['echo', 'secret', 'note', 'fail', 'grow', 'crash'];

/** The `app.json` of a connector whose one MCP server is a bundled entry,
 *  with the secrets it reads and the hosts its environment reaches. */
export function connectorApp(fields: {
  id: string;
  name: string;
  description: string;
  version: string;
  entry: string;
  env?: string[];
  network?: string[];
}): Record<string, unknown> {
  const { entry, env, network, ...named } = fields;
  return {
    api: MANIFEST_API,
    ...named,
    environment: { kind: 'process', ...(network && { network }) },
    mcp: [{ entry, ...(env && { env }) }],
  };
}

/** Writes a connector folder: its `app.json` and its entry. */
export async function writeConnectorFolder(
  dir: string,
  manifest: Record<string, unknown>,
  files: Record<string, string> = { 'server.mjs': ECHO_SERVER },
): Promise<string> {
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'app.json'), JSON.stringify(manifest, null, 2));
  for (const [name, body] of Object.entries(files)) await writeFile(join(dir, name), body);
  return dir;
}

interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: number | string;
  method: string;
  params?: Record<string, unknown>;
}

export interface HttpTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  readOnly?: boolean;
  /** What the tool answers for its arguments. */
  run(args: Record<string, unknown>): string;
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function listen(server: Server): Promise<number> {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return (server.address() as AddressInfo).port;
}

async function close(server: Server | null): Promise<void> {
  if (!server?.listening) return;
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

/**
 * An MCP server over Streamable HTTP, answered by hand with JSON bodies.
 * With `requireToken` set, a request without that bearer token is
 * answered 401 with a challenge that names the protected-resource
 * document this server also serves.
 */
export class HttpMcpServer {
  readonly requests: {
    method: string;
    path: string;
    headers: IncomingMessage['headers'];
    authorization: string | null;
    rpc?: JsonRpcRequest;
  }[] = [];
  private server: Server | null = null;
  private port = 0;
  /** The bearer token every MCP request must carry; none when null. */
  requireToken: string | null = null;
  /** The authorization server the protected-resource document names. */
  issuer: string | null = null;

  constructor(readonly tools: HttpTool[]) {}

  get url(): string {
    return `http://127.0.0.1:${this.port}/mcp`;
  }

  get origin(): string {
    return `http://127.0.0.1:${this.port}`;
  }

  /** The JSON-RPC methods the server was sent, in order. */
  get methods(): string[] {
    return this.requests.flatMap((r) => (r.rpc ? [r.rpc.method] : []));
  }

  async start(): Promise<this> {
    this.server = createServer((req, res) => {
      void this.handle(req, res).catch((e: unknown) => {
        res.statusCode = 500;
        res.end(String(e));
      });
    });
    this.port = await listen(this.server);
    return this;
  }

  async close(): Promise<void> {
    await close(this.server);
    this.server = null;
  }

  private json(res: ServerResponse, status: number, body: unknown): void {
    res.statusCode = status;
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(body));
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const path = new URL(req.url ?? '/', 'http://x').pathname;
    const authorization = req.headers.authorization ?? null;
    if (path === '/.well-known/oauth-protected-resource/mcp') {
      this.requests.push({ method: req.method ?? '', path, headers: req.headers, authorization });
      if (!this.issuer) return this.json(res, 404, {});
      return this.json(res, 200, { resource: this.url, authorization_servers: [this.issuer] });
    }
    if (path !== '/mcp') return this.json(res, 404, {});
    const raw = req.method === 'POST' ? await readBody(req) : '';
    const rpc = raw ? (JSON.parse(raw) as JsonRpcRequest) : undefined;
    this.requests.push({
      method: req.method ?? '',
      path,
      headers: req.headers,
      authorization,
      ...(rpc && { rpc }),
    });
    if (this.requireToken && authorization !== `Bearer ${this.requireToken}`) {
      res.statusCode = 401;
      res.setHeader(
        'www-authenticate',
        `Bearer resource_metadata="${this.origin}/.well-known/oauth-protected-resource/mcp"`,
      );
      res.end();
      return;
    }
    if (req.method !== 'POST' || !rpc) {
      res.statusCode = 405;
      res.end();
      return;
    }
    if (rpc.id === undefined) {
      res.statusCode = 202;
      res.end();
      return;
    }
    const reply = (result: unknown) => this.json(res, 200, { jsonrpc: '2.0', id: rpc.id, result });
    switch (rpc.method) {
      case 'initialize':
        return reply({
          protocolVersion: rpc.params?.protocolVersion,
          capabilities: { tools: {} },
          serverInfo: { name: 'http-fake', version: '1.0.0' },
        });
      case 'tools/list':
        return reply({
          tools: this.tools.map((t) => ({
            name: t.name,
            description: t.description,
            inputSchema: t.inputSchema,
            ...(t.readOnly && { annotations: { readOnlyHint: true } }),
          })),
        });
      case 'tools/call': {
        const name = String(rpc.params?.name);
        const tool = this.tools.find((t) => t.name === name);
        if (!tool) {
          return this.json(res, 200, {
            jsonrpc: '2.0',
            id: rpc.id,
            error: { code: -32602, message: `no tool ${name}` },
          });
        }
        const args = (rpc.params?.arguments ?? {}) as Record<string, unknown>;
        return reply({ content: [{ type: 'text', text: tool.run(args) }] });
      }
      case 'ping':
        return reply({});
      default:
        return this.json(res, 200, {
          jsonrpc: '2.0',
          id: rpc.id,
          error: { code: -32601, message: `no method ${rpc.method}` },
        });
    }
  }
}

/** The grant type of the device authorization grant (RFC 8628). */
export const DEVICE_GRANT = 'urn:ietf:params:oauth:grant-type:device_code';

/**
 * A minimal OAuth authorization server: RFC 8414 metadata, dynamic client
 * registration, an authorization endpoint for the loopback grant with
 * PKCE that answers with a redirect carrying a code, a token endpoint
 * that checks the verifier against the challenge and answers the refresh
 * grant, and a userinfo endpoint that answers a live access token. On
 * request its metadata also names a device authorization endpoint (RFC
 * 8628) and a revocation endpoint (RFC 7009).
 */
export class OAuthServer {
  readonly registrations: Record<string, unknown>[] = [];
  readonly tokenRequests: Record<string, string>[] = [];
  /** The form bodies the revocation endpoint was sent. */
  readonly revocations: Record<string, string>[] = [];
  private readonly codes = new Map<
    string,
    { challenge: string; clientId: string; redirectUri: string; resource: string }
  >();
  /** The device codes handed out, by device code. */
  private readonly deviceCodes = new Map<string, { userCode: string; approved: boolean }>();
  private server: Server | null = null;
  private port = 0;
  /** The access token the authorization code and device grants mint. */
  readonly accessToken = `at-${randomBytes(8).toString('hex')}`;
  /** The refresh token every grant carries. */
  readonly refreshToken = `rt-${randomBytes(8).toString('hex')}`;
  /** The access tokens the refresh grant minted, in order. */
  readonly refreshed: string[] = [];
  readonly clientId = `client-${randomBytes(4).toString('hex')}`;
  /** The lifetime in seconds of every access token minted. */
  lifetime = 3600;
  /** The scope every grant names as granted; a grant names none while it
   *  is null. */
  grantedScope: string | null = null;
  /** Whether the metadata names the device authorization endpoint. */
  device = false;
  /** The lifetime in seconds of a device code. */
  readonly deviceLifetime = 900;
  /** How the revocation endpoint answers: its status, and the error its
   *  body names. The metadata names no revocation endpoint while it is
   *  null. */
  revocation: { status: number; error?: string } | null = null;

  get issuer(): string {
    return `http://127.0.0.1:${this.port}`;
  }

  /** The person approves a user code at the verification address. */
  approve(userCode: string): void {
    const code = [...this.deviceCodes.values()].find((c) => c.userCode === userCode);
    if (!code) throw new Error(`no device code has the user code ${userCode}`);
    code.approved = true;
  }

  async start(): Promise<this> {
    this.server = createServer((req, res) => {
      void this.handle(req, res).catch((e: unknown) => {
        res.statusCode = 500;
        res.end(String(e));
      });
    });
    this.port = await listen(this.server);
    return this;
  }

  async close(): Promise<void> {
    await close(this.server);
    this.server = null;
  }

  /** What a browser gets from the authorization address: the redirect
   *  back to the loopback listener, as a URL. */
  async authorize(authorizationUrl: string): Promise<URL> {
    const res = await fetch(authorizationUrl, { redirect: 'manual' });
    const location = res.headers.get('location');
    if (res.status !== 302 || !location) {
      throw new Error(`the authorization endpoint answered ${res.status}: ${await res.text()}`);
    }
    return new URL(location);
  }

  private json(res: ServerResponse, status: number, body: unknown): void {
    res.statusCode = status;
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(body));
  }

  /** A grant of `accessToken` with the refresh token, the lifetime and
   *  the granted scope. */
  private grant(accessToken: string): Record<string, unknown> {
    return {
      access_token: accessToken,
      token_type: 'bearer',
      expires_in: this.lifetime,
      refresh_token: this.refreshToken,
      ...(this.grantedScope !== null && { scope: this.grantedScope }),
    };
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', this.issuer);
    if (url.pathname === '/.well-known/oauth-authorization-server') {
      return this.json(res, 200, {
        issuer: this.issuer,
        authorization_endpoint: `${this.issuer}/authorize`,
        token_endpoint: `${this.issuer}/token`,
        registration_endpoint: `${this.issuer}/register`,
        ...(this.device && { device_authorization_endpoint: `${this.issuer}/device` }),
        ...(this.revocation && { revocation_endpoint: `${this.issuer}/revoke` }),
        code_challenge_methods_supported: ['S256'],
        token_endpoint_auth_methods_supported: ['none'],
        response_types_supported: ['code'],
      });
    }
    if (url.pathname === '/device' && req.method === 'POST' && this.device) {
      const deviceCode = `dc-${randomBytes(6).toString('hex')}`;
      const userCode = randomBytes(4).toString('hex').toUpperCase();
      this.deviceCodes.set(deviceCode, { userCode, approved: false });
      return this.json(res, 200, {
        device_code: deviceCode,
        user_code: userCode,
        verification_uri: `${this.issuer}/activate`,
        expires_in: this.deviceLifetime,
        interval: 1,
      });
    }
    if (url.pathname === '/revoke' && req.method === 'POST' && this.revocation) {
      this.revocations.push(Object.fromEntries(new URLSearchParams(await readBody(req))));
      const { status, error } = this.revocation;
      return this.json(res, status, error ? { error } : {});
    }
    if (url.pathname === '/userinfo') {
      const live = [this.accessToken, ...this.refreshed].map((t) => `Bearer ${t}`);
      return live.includes(req.headers.authorization ?? '')
        ? this.json(res, 200, { sub: 'person' })
        : this.json(res, 401, { error: 'invalid_token' });
    }
    if (url.pathname === '/register' && req.method === 'POST') {
      const body = JSON.parse(await readBody(req)) as Record<string, unknown>;
      this.registrations.push(body);
      return this.json(res, 201, { ...body, client_id: this.clientId });
    }
    if (url.pathname === '/authorize') {
      const query = Object.fromEntries(url.searchParams);
      const code = `code-${randomBytes(6).toString('hex')}`;
      this.codes.set(code, {
        challenge: query.code_challenge ?? '',
        clientId: query.client_id ?? '',
        redirectUri: query.redirect_uri ?? '',
        resource: query.resource ?? '',
      });
      const back = new URL(query.redirect_uri ?? '');
      back.searchParams.set('code', code);
      back.searchParams.set('state', query.state ?? '');
      back.searchParams.set('iss', this.issuer);
      res.statusCode = 302;
      res.setHeader('location', back.toString());
      res.end();
      return;
    }
    if (url.pathname === '/token' && req.method === 'POST') {
      const form = Object.fromEntries(new URLSearchParams(await readBody(req)));
      this.tokenRequests.push(form);
      if (form.grant_type === 'refresh_token') {
        if (form.refresh_token !== this.refreshToken) {
          return this.json(res, 400, { error: 'invalid_grant' });
        }
        const accessToken = `at-${randomBytes(8).toString('hex')}`;
        this.refreshed.push(accessToken);
        return this.json(res, 200, this.grant(accessToken));
      }
      if (form.grant_type === DEVICE_GRANT) {
        const device = this.deviceCodes.get(form.device_code ?? '');
        if (!device) return this.json(res, 400, { error: 'invalid_grant' });
        if (!device.approved) return this.json(res, 400, { error: 'authorization_pending' });
        this.deviceCodes.delete(form.device_code!);
        return this.json(res, 200, this.grant(this.accessToken));
      }
      const held = this.codes.get(form.code ?? '');
      const challenge = createHash('sha256')
        .update(form.code_verifier ?? '')
        .digest('base64url');
      if (
        form.grant_type !== 'authorization_code' ||
        !held ||
        held.challenge !== challenge ||
        held.clientId !== form.client_id ||
        held.redirectUri !== form.redirect_uri
      ) {
        return this.json(res, 400, { error: 'invalid_grant' });
      }
      this.codes.delete(form.code!);
      return this.json(res, 200, this.grant(this.accessToken));
    }
    return this.json(res, 404, {});
  }
}
