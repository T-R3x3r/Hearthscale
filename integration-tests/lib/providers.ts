/**
 * Stand-ins for the model services a person brings, served on loopback:
 * one server answers as an OpenAI-compatible endpoint under `/v1` and as
 * an Ollama server under `/api`. It lists the models a test names, streams
 * a chat completion, with token probabilities where a test asks for them,
 * and answers an embedding request as the test scripts them, and keeps
 * every request it was sent with its headers and whether the daemon hung
 * up before the answer ended.
 */
import {
  createServer,
  type IncomingHttpHeaders,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http';
import type { AddressInfo } from 'node:net';

/** One request as the service received it. */
export interface Seen {
  method: string;
  path: string;
  headers: IncomingHttpHeaders;
  body: Record<string, unknown> | null;
  /** The daemon closed the connection before the answer ended. */
  aborted: boolean;
  /** The answer was written to its end. */
  finished: boolean;
}

/** An answer that is not a success: its status and its body as sent. */
export interface Failure {
  status: number;
  body: string;
}

export interface ChatScript {
  text?: string;
  reasoning?: string;
  toolCalls?: { name: string; arguments: string }[];
  usage?: { prompt: number; completion: number };
  failure?: Failure;
  /** Wait this long between two streamed chunks. */
  chunkDelayMs?: number;
  /** Each chunk of the text carries the probability of its piece as one
   *  token, with that token and one other as the likeliest. */
  logprobs?: boolean;
}

/** The probability a scripted chunk states for its piece. */
export const PIECE_LOGPROB = -0.25;
/** The other token a scripted chunk lists as one of the likeliest. */
export const OTHER_TOKEN = { token: '?', logprob: -3 };

export interface EmbedScript {
  /** The vectors in the order of the texts; the answer lists them in
   *  reverse, each with its index. */
  vectors?: number[][];
  failure?: Failure;
  /** Hold the answer until the daemon hangs up. */
  hang?: boolean;
}

export interface OllamaModel {
  name: string;
  digest: string;
  parameterSize?: string;
  capabilities: string[];
}

export interface ChatBody {
  model: string;
  messages: { role: string; content: unknown; tool_calls?: unknown; tool_call_id?: string }[];
  stream?: boolean;
  response_format?: {
    type: string;
    json_schema?: { name?: string; schema?: Record<string, unknown> };
  };
  tools?: unknown[];
  [key: string]: unknown;
}

interface Schema {
  type?: string;
  properties?: Record<string, Schema>;
}

/** A value that satisfies a structured-output schema. */
function sample(schema: Schema | undefined, name = ''): unknown {
  if (!schema) return null;
  if (schema.type === 'object') {
    return Object.fromEntries(
      Object.entries(schema.properties ?? {}).map(([key, value]) => [key, sample(value, key)]),
    );
  }
  return name === 'title' ? 'Fake title' : 'fake';
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

export class FakeProvider {
  readonly seen: Seen[] = [];
  /** The ids `GET /v1/models` lists. */
  models: string[];
  /** Set, `GET /v1/models` answers this failure instead. */
  modelsFailure: Failure | null = null;
  /** The library `GET /api/tags` lists, with what `/api/show` says. */
  ollama: OllamaModel[] = [];
  private chatScript: ((body: ChatBody) => ChatScript | undefined) | null = null;
  private embedScript: ((body: Record<string, unknown>) => EmbedScript | undefined) | null = null;
  private server: Server | null = null;
  private port = 0;

  constructor(models: string[] = []) {
    this.models = models;
  }

  /** The server's root: an Ollama host. */
  get url(): string {
    return `http://127.0.0.1:${this.port}`;
  }

  /** The base URL an OpenAI-compatible provider record names. */
  get openai(): string {
    return `${this.url}/v1`;
  }

  /** Scripts the chat answers; undefined falls back to the default, which
   *  answers a structured request from its schema and any other with
   *  `Reply from <model>.` */
  onChat(fn: ((body: ChatBody) => ChatScript | undefined) | null): void {
    this.chatScript = fn;
  }

  /** Scripts the embedding answers; the default gives each text `[index, length]`. */
  onEmbed(fn: ((body: Record<string, unknown>) => EmbedScript | undefined) | null): void {
    this.embedScript = fn;
  }

  /** The requests to one path. */
  to(path: string): Seen[] {
    return this.seen.filter((s) => s.path === path);
  }

  async start(): Promise<this> {
    this.server = createServer((req, res) => {
      void this.handle(req, res).catch((e: unknown) => {
        if (!res.headersSent) res.statusCode = 500;
        res.end(String(e));
      });
    });
    await new Promise<void>((resolve) => this.server!.listen(0, '127.0.0.1', resolve));
    this.port = (this.server.address() as AddressInfo).port;
    return this;
  }

  async close(): Promise<void> {
    const server = this.server;
    this.server = null;
    if (!server) return;
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const path = new URL(req.url ?? '/', 'http://x').pathname;
    const text = await readBody(req);
    let body: Record<string, unknown> | null = null;
    try {
      body = text ? (JSON.parse(text) as Record<string, unknown>) : null;
    } catch {
      body = null;
    }
    const seen: Seen = {
      method: req.method ?? 'GET',
      path,
      headers: req.headers,
      body,
      aborted: false,
      finished: false,
    };
    this.seen.push(seen);
    res.on('close', () => {
      if (!res.writableFinished) seen.aborted = true;
    });
    res.on('finish', () => {
      seen.finished = true;
    });
    const json = (status: number, value: unknown) => {
      res.statusCode = status;
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify(value));
    };
    const fail = (failure: Failure) => {
      res.statusCode = failure.status;
      res.setHeader('content-type', 'application/json');
      res.end(failure.body);
    };

    if (req.method === 'GET' && path === '/v1/models') {
      if (this.modelsFailure) return fail(this.modelsFailure);
      return json(200, {
        object: 'list',
        data: this.models.map((id) => ({ id, object: 'model' })),
      });
    }
    if (req.method === 'GET' && path === '/api/version') return json(200, { version: '0.0.0' });
    if (req.method === 'GET' && path === '/api/tags') {
      return json(200, {
        models: this.ollama.map((m) => ({
          name: m.name,
          digest: m.digest,
          details: { ...(m.parameterSize && { parameter_size: m.parameterSize }) },
        })),
      });
    }
    if (req.method === 'POST' && path === '/api/show') {
      const found = this.ollama.find((m) => m.name === body?.model);
      if (!found) return json(404, { error: `model "${String(body?.model)}" not found` });
      return json(200, { capabilities: found.capabilities });
    }
    if (req.method === 'POST' && path === '/v1/embeddings') {
      const script = this.embedScript?.(body ?? {}) ?? {};
      if (script.failure) return fail(script.failure);
      if (script.hang) {
        await new Promise<void>((resolve) => res.on('close', () => resolve()));
        return;
      }
      const texts = (body?.input as string[] | undefined) ?? [];
      const vectors = script.vectors ?? texts.map((t, i) => [i, t.length]);
      return json(200, {
        object: 'list',
        model: body?.model,
        data: vectors
          .map((embedding, index) => ({ object: 'embedding', index, embedding }))
          .reverse(),
      });
    }
    if (req.method === 'POST' && path === '/v1/chat/completions') {
      return this.stream(body as ChatBody, res);
    }
    json(404, { error: `no route ${req.method} ${path}` });
  }

  private async stream(body: ChatBody, res: ServerResponse): Promise<void> {
    const script =
      this.chatScript?.(body) ??
      (body.response_format
        ? { text: JSON.stringify(sample(body.response_format.json_schema?.schema as Schema)) }
        : { text: `Reply from ${body.model}.` });
    if (script.failure) {
      res.statusCode = script.failure.status;
      res.setHeader('content-type', 'application/json');
      res.end(script.failure.body);
      return;
    }
    res.setHeader('content-type', 'text/event-stream');
    const send = async (chunk: unknown) => {
      if (res.destroyed) return;
      res.write(`data: ${JSON.stringify(chunk)}\n\n`);
      if (script.chunkDelayMs) await wait(script.chunkDelayMs);
    };
    const frame = (delta: unknown, finish: string | null = null, logprobs?: unknown) => ({
      id: 'chatcmpl-fake',
      object: 'chat.completion.chunk',
      model: body.model,
      choices: [
        { index: 0, delta, finish_reason: finish, ...(logprobs !== undefined && { logprobs }) },
      ],
    });
    const tokenOf = (piece: string) => ({
      content: [
        {
          token: piece,
          logprob: PIECE_LOGPROB,
          top_logprobs: [{ token: piece, logprob: PIECE_LOGPROB }, OTHER_TOKEN],
        },
      ],
    });
    for (const piece of pieces(script.reasoning ?? '')) {
      await send(frame({ reasoning_content: piece }));
    }
    for (const piece of pieces(script.text ?? '')) {
      await send(frame({ content: piece }, null, script.logprobs ? tokenOf(piece) : undefined));
    }
    for (const [index, call] of (script.toolCalls ?? []).entries()) {
      await send(
        frame({
          tool_calls: [
            {
              index,
              id: `call_fake_${index}`,
              type: 'function',
              function: { name: call.name, arguments: '' },
            },
          ],
        }),
      );
      for (const piece of pieces(call.arguments, 9)) {
        await send(frame({ tool_calls: [{ index, function: { arguments: piece } }] }));
      }
    }
    const finish = script.toolCalls?.length ? 'tool_calls' : 'stop';
    await send(frame({}, finish));
    const usage = script.usage ?? { prompt: 20, completion: 4 };
    await send({
      id: 'chatcmpl-fake',
      object: 'chat.completion.chunk',
      model: body.model,
      choices: [],
      usage: {
        prompt_tokens: usage.prompt,
        completion_tokens: usage.completion,
        total_tokens: usage.prompt + usage.completion,
      },
    });
    if (res.destroyed) return;
    res.write('data: [DONE]\n\n');
    res.end();
  }
}

/** Splits text into chunks of a few characters, as a model streams it. */
function pieces(text: string, size = 5): string[] {
  const out: string[] = [];
  for (let i = 0; i < text.length; i += size) out.push(text.slice(i, i + size));
  return out;
}

/** A loopback port nothing listens on right now, and that fetch may dial. */
export async function closedPort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}
