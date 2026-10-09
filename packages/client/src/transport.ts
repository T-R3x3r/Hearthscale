/**
 * How a client reaches the daemon: over HTTP with an attachment token, or
 * over a transport another process provides, such as the desktop's main
 * process relaying for its renderer so the window's token and its one
 * event stream stay in main. Every transport answers the same three things:
 * one request with a JSON answer, one upload of bytes, and one request whose
 * answer is a byte stream, which carries the event stream and a completion.
 */
import type { ErrorBody, ErrorCode } from '@hearthscale/contract';

export interface Answer {
  status: number;
  /** The body as JSON, or null when it was not JSON. */
  body: unknown;
  /** The body as text, for NDJSON routes. */
  text: string;
}

export interface Transport {
  /** One request whose body is bytes, for an upload. */
  upload(path: string, bytes: Uint8Array, mediaType: string): Promise<Answer>;
  request(method: string, path: string, body?: unknown): Promise<Answer>;
  /** The answer's bytes as they arrive; a refusal throws `ClientError`. */
  stream(
    method: string,
    path: string,
    body: unknown,
    signal: AbortSignal,
  ): Promise<ReadableStream<Uint8Array>>;
}

/** A refusal the daemon answered, with its closed-list code. */
export class ClientError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly status: number,
    /** The rest of the body, for a refusal that carries more, such as the
     *  real leaf on `stale-leaf`. */
    readonly body: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'ClientError';
  }
}

/** Turns a non-2xx answer into a `ClientError`. */
export function checkAnswer(answer: Answer, path: string): void {
  if (answer.status >= 200 && answer.status < 300) return;
  const body = (answer.body ?? {}) as Partial<ErrorBody> & Record<string, unknown>;
  throw new ClientError(
    body.error ?? 'refused',
    body.message ?? `${path} answered HTTP ${answer.status}`,
    answer.status,
    body,
  );
}

function parseJson(text: string): unknown {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

/** The transport over loopback HTTP with one token. */
export function httpTransport(url: string, token: string): Transport {
  const headers = (body?: unknown): Record<string, string> => ({
    authorization: `Bearer ${token}`,
    ...(body !== undefined && { 'content-type': 'application/json' }),
  });
  return {
    async request(method, path, body) {
      const res = await fetch(`${url}${path}`, {
        method,
        headers: headers(body),
        ...(body !== undefined && { body: JSON.stringify(body) }),
      });
      const text = await res.text();
      return { status: res.status, body: parseJson(text), text };
    },
    async stream(method, path, body, signal) {
      const res = await fetch(`${url}${path}`, {
        method,
        headers: headers(body),
        ...(body !== undefined && { body: JSON.stringify(body) }),
        signal,
      });
      if (!res.ok || !res.body) {
        const text = await res.text().catch(() => '');
        checkAnswer({ status: res.status, body: parseJson(text), text }, path);
        throw new ClientError('refused', `${path} answered no body`, res.status, {});
      }
      return res.body;
    },
    async upload(path, bytes, mediaType) {
      const res = await fetch(`${url}${path}`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': mediaType },
        body: bytes.buffer.slice(
          bytes.byteOffset,
          bytes.byteOffset + bytes.byteLength,
        ) as ArrayBuffer,
      });
      const text = await res.text();
      return { status: res.status, body: parseJson(text), text };
    },
  };
}

/** A window's transport for one view it hosts: every call goes under
 *  `/view/<instance>`, where the platform answers it as the view's app,
 *  on the routes of the extensions that app names in `uses`. */
export function viewTransport(transport: Transport, instance: string): Transport {
  const under = (path: string) => `/view/${instance}${path}`;
  return {
    request: (method, path, body) => transport.request(method, under(path), body),
    upload: (path, bytes, mediaType) => transport.upload(under(path), bytes, mediaType),
    stream: (method, path, body, signal) => transport.stream(method, under(path), body, signal),
  };
}

/** Each `data:` payload of an SSE byte stream, parsed. The stream is
 *  cancelled when the signal aborts, also before the first read, and when
 *  the consumer stops reading early. */
export async function* sseFrames<T>(
  body: ReadableStream<Uint8Array>,
  signal: AbortSignal,
): AsyncGenerator<T> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let ended = false;
  const cancel = () => void reader.cancel().catch(() => {});
  if (signal.aborted) {
    cancel();
    return;
  }
  signal.addEventListener('abort', cancel, { once: true });
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        ended = true;
        return;
      }
      buffer += decoder.decode(value, { stream: true });
      let cut;
      while ((cut = buffer.indexOf('\n\n')) !== -1) {
        const frame = buffer.slice(0, cut);
        buffer = buffer.slice(cut + 2);
        for (const line of frame.split('\n')) {
          if (!line.startsWith('data:')) continue;
          const data = line.slice(5).trim();
          if (data) yield JSON.parse(data) as T;
        }
      }
    }
  } finally {
    signal.removeEventListener('abort', cancel);
    if (!ended) cancel();
  }
}
