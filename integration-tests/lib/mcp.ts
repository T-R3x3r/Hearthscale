/**
 * Fake MCP servers for the connector tests: a stdio connector folder whose
 * entry speaks MCP through the SDK the platform lends it, a Streamable
 * HTTP server answered by hand, and a minimal OAuth authorization server
 * for the loopback sign-in. Every server listens on loopback only and
 * keeps what it was sent, so a test can read it.
 */
import { createHash, randomBytes } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { mkdir, writeFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';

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

/** Writes a stdio connector folder: `connector.json` and its entry. */
export async function writeConnectorFolder(
  dir: string,
  manifest: Record<string, unknown>,
  files: Record<string, string> = { 'server.mjs': ECHO_SERVER },
): Promise<string> {
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'connector.json'), JSON.stringify(manifest, null, 2));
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

/**
 * A minimal OAuth authorization server for the loopback grant with PKCE:
 * RFC 8414 metadata, dynamic client registration, an authorization
 * endpoint that answers with a redirect carrying a code, and a token
 * endpoint that checks the verifier against the challenge.
 */
export class OAuthServer {
  readonly registrations: Record<string, unknown>[] = [];
  readonly tokenRequests: Record<string, string>[] = [];
  /** The query of every authorization request, as the browser sent it. */
  readonly authorizations: Record<string, string>[] = [];
  private readonly codes = new Map<
    string,
    { challenge: string; clientId: string; redirectUri: string; resource: string }
  >();
  private server: Server | null = null;
  private port = 0;
  /** The access token the token endpoint mints. */
  readonly accessToken = `at-${randomBytes(8).toString('hex')}`;
  readonly clientId = `client-${randomBytes(4).toString('hex')}`;

  get issuer(): string {
    return `http://127.0.0.1:${this.port}`;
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

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', this.issuer);
    if (url.pathname === '/.well-known/oauth-authorization-server') {
      return this.json(res, 200, {
        issuer: this.issuer,
        authorization_endpoint: `${this.issuer}/authorize`,
        token_endpoint: `${this.issuer}/token`,
        registration_endpoint: `${this.issuer}/register`,
        code_challenge_methods_supported: ['S256'],
        token_endpoint_auth_methods_supported: ['none'],
        response_types_supported: ['code'],
      });
    }
    if (url.pathname === '/register' && req.method === 'POST') {
      const body = JSON.parse(await readBody(req)) as Record<string, unknown>;
      this.registrations.push(body);
      return this.json(res, 201, { ...body, client_id: this.clientId });
    }
    if (url.pathname === '/authorize') {
      const query = Object.fromEntries(url.searchParams);
      this.authorizations.push(query);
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
      return this.json(res, 200, {
        access_token: this.accessToken,
        token_type: 'bearer',
        expires_in: 3600,
      });
    }
    return this.json(res, 404, {});
  }
}
