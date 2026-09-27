/**
 * A scripted OpenAI-compatible endpoint the daemon talks to as a provider.
 * Each chat request takes the next queued reply; with the queue empty it
 * answers a structured-output request (a title, a review, a summary) from
 * its schema, and anything else with plain text. Every request is kept,
 * so a test can read exactly what the daemon sent.
 */
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface ToolCallReply {
  name: string;
  /** An object is sent as its JSON; a string is sent as it stands. */
  arguments: Record<string, unknown> | string;
}

export interface Reply {
  text?: string;
  reasoning?: string;
  toolCalls?: ToolCallReply[];
  finish?: 'stop' | 'length' | 'tool_calls';
  usage?: { prompt: number; completion: number };
  /** Answer this HTTP status with a JSON error instead of a stream. */
  status?: number;
  /** Wait this long before the first byte. */
  delayMs?: number;
  /** Wait this long between two streamed chunks. */
  chunkDelayMs?: number;
}

export interface ChatRequest {
  model: string;
  messages: { role: string; content: unknown; tool_calls?: unknown; tool_call_id?: string }[];
  tools?: {
    type: string;
    function: { name: string; description?: string; parameters?: unknown };
  }[];
  max_tokens?: number;
  stream?: boolean;
  response_format?: { type: string; json_schema?: { name?: string; schema?: JsonSchema } };
  reasoning_effort?: string;
  [key: string]: unknown;
}

interface JsonSchema {
  type?: string;
  properties?: Record<string, JsonSchema>;
  enum?: unknown[];
  items?: JsonSchema;
}

export type Responder = (request: ChatRequest) => Reply | undefined;

const MODEL_ID = 'scripted-model';

/** A value that satisfies a schema, with the words a reviewer or a title
 *  step reads for the names it knows. */
function sample(schema: JsonSchema | undefined, name = ''): unknown {
  if (!schema) return null;
  if (schema.enum?.length) {
    const preferred = ['low', 'explicitly_yes', 'run', 'allow', 'yes'];
    return schema.enum.find((v) => preferred.includes(String(v))) ?? schema.enum[0];
  }
  switch (schema.type) {
    case 'object': {
      const out: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(schema.properties ?? {}))
        out[key] = sample(value, key);
      return out;
    }
    case 'array':
      return [];
    case 'number':
    case 'integer':
      return 0;
    case 'boolean':
      return true;
    default:
      if (name === 'title') return 'Scripted title';
      if (name === 'summary') return 'A scripted summary of the conversation.';
      return 'scripted';
  }
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Splits text into chunks of a few characters, as a model streams it. */
function pieces(text: string, size = 7): string[] {
  const out: string[] = [];
  for (let i = 0; i < text.length; i += size) out.push(text.slice(i, i + size));
  return out;
}

export class ScriptedModel {
  readonly requests: ChatRequest[] = [];
  private readonly replies: Reply[] = [];
  private responder: Responder | null = null;
  private server: Server | null = null;
  private port = 0;

  /** The base a provider record names: `/models` and `/chat/completions` hang off it. */
  get url(): string {
    return `http://127.0.0.1:${this.port}/v1`;
  }

  get modelId(): string {
    return MODEL_ID;
  }

  /** The chat requests that were not structured-output side calls. */
  get turnRequests(): ChatRequest[] {
    return this.requests.filter((r) => !r.response_format);
  }

  queue(...replies: Reply[]): void {
    this.replies.push(...replies);
  }

  /** Answers what the queue does not; return undefined to fall through. */
  respond(fn: Responder | null): void {
    this.responder = fn;
  }

  async start(): Promise<this> {
    this.server = createServer((req, res) => {
      void this.handle(req, res).catch((e: unknown) => {
        res.statusCode = 500;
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

  private next(request: ChatRequest): Reply {
    const structured = Boolean(request.response_format);
    if (!structured && this.replies.length > 0) return this.replies.shift()!;
    const answered = this.responder?.(request);
    if (answered) return answered;
    if (structured) {
      return { text: JSON.stringify(sample(request.response_format?.json_schema?.schema)) };
    }
    return { text: 'OK' };
  }

  private async handle(req: IncomingMessage, res: import('node:http').ServerResponse) {
    const path = new URL(req.url ?? '/', 'http://x').pathname;
    if (req.method === 'GET' && path === '/v1/models') {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ object: 'list', data: [{ id: MODEL_ID, object: 'model' }] }));
      return;
    }
    if (req.method !== 'POST' || path !== '/v1/chat/completions') {
      res.statusCode = 404;
      res.end('{}');
      return;
    }
    const request = JSON.parse(await readBody(req)) as ChatRequest;
    this.requests.push(request);
    const reply = this.next(request);
    if (reply.delayMs) await wait(reply.delayMs);
    if (reply.status) {
      res.statusCode = reply.status;
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ error: { message: `scripted status ${reply.status}` } }));
      return;
    }
    res.setHeader('content-type', 'text/event-stream');
    const send = (chunk: unknown) => res.write(`data: ${JSON.stringify(chunk)}\n\n`);
    const frame = (delta: unknown, finish: string | null = null) => ({
      id: 'chatcmpl-scripted',
      object: 'chat.completion.chunk',
      model: MODEL_ID,
      choices: [{ index: 0, delta, finish_reason: finish }],
    });
    for (const piece of pieces(reply.reasoning ?? '')) {
      send(frame({ reasoning_content: piece }));
      if (reply.chunkDelayMs) await wait(reply.chunkDelayMs);
    }
    for (const piece of pieces(reply.text ?? '')) {
      send(frame({ content: piece }));
      if (reply.chunkDelayMs) await wait(reply.chunkDelayMs);
    }
    (reply.toolCalls ?? []).forEach((call, index) => {
      const args =
        typeof call.arguments === 'string' ? call.arguments : JSON.stringify(call.arguments);
      send(
        frame({
          tool_calls: [
            {
              index,
              id: `call_${index}_${Date.now()}`,
              type: 'function',
              function: { name: call.name, arguments: '' },
            },
          ],
        }),
      );
      for (const piece of pieces(args, 11)) {
        send(frame({ tool_calls: [{ index, function: { arguments: piece } }] }));
      }
    });
    const finish = reply.finish ?? (reply.toolCalls?.length ? 'tool_calls' : 'stop');
    send(frame({}, finish));
    const usage = reply.usage ?? { prompt: 100, completion: 10 };
    send({
      id: 'chatcmpl-scripted',
      object: 'chat.completion.chunk',
      model: MODEL_ID,
      choices: [],
      usage: {
        prompt_tokens: usage.prompt,
        completion_tokens: usage.completion,
        total_tokens: usage.prompt + usage.completion,
      },
    });
    res.write('data: [DONE]\n\n');
    res.end();
  }
}
