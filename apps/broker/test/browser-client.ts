import { WebSocket } from "ws";
import {
  createMessage,
  parseMessage,
  serializeMessage,
  type ChatMessage,
  type Message,
} from "@hearthscale/protocol";

export interface StreamResult {
  requestId: string;
  text: string;
  done: Message<"inference.done">["payload"] | null;
  error: Message<"inference.error">["payload"] | null;
}

/**
 * The browser half of the relay, as a test client. It is what the web app will
 * do: open an authenticated socket, send `chat.send`, render the chunks.
 * Keeping it here (rather than inside a test) means the integration test
 * exercises a real WebSocket over a real port, not an in-process shortcut.
 */
export class BrowserClient {
  #socket: WebSocket | null = null;
  readonly #streams = new Map<string, StreamResult>();
  readonly #waiters = new Map<string, (result: StreamResult) => void>();

  static async connect(url: string, cookie: string, origin?: string): Promise<BrowserClient> {
    const client = new BrowserClient();
    const socket = new WebSocket(url, {
      headers: { cookie, ...(origin ? { origin } : {}) },
    });
    client.#socket = socket;

    await new Promise<void>((resolve, reject) => {
      socket.once("open", resolve);
      // `ws` surfaces a rejected upgrade as an `unexpected-response`.
      socket.once("unexpected-response", (_req, res) => {
        reject(new Error(`upgrade rejected with ${res.statusCode}`));
      });
      socket.once("error", reject);
    });

    socket.on("message", (data) => client.#onMessage(String(data)));
    return client;
  }

  /** Send a prompt and resolve once the stream reaches a terminal message. */
  async chat(input: {
    deviceId: string;
    model: string;
    messages: ChatMessage[];
    requestId?: string;
  }): Promise<StreamResult> {
    const requestId = input.requestId ?? crypto.randomUUID();
    const result: StreamResult = { requestId, text: "", done: null, error: null };
    this.#streams.set(requestId, result);

    const settled = new Promise<StreamResult>((resolve) => {
      this.#waiters.set(requestId, resolve);
    });

    this.#socket?.send(
      serializeMessage(
        createMessage("chat.send", {
          requestId,
          deviceId: input.deviceId,
          model: input.model,
          messages: input.messages,
        }),
      ),
    );

    return settled;
  }

  /** Fire a prompt without waiting — for testing disconnect mid-stream. */
  send(message: Message): void {
    this.#socket?.send(serializeMessage(message));
  }

  sendRaw(data: string): void {
    this.#socket?.send(data);
  }

  get isOpen(): boolean {
    return this.#socket?.readyState === WebSocket.OPEN;
  }

  async close(): Promise<void> {
    const socket = this.#socket;
    if (!socket) return;
    this.#socket = null;
    await new Promise<void>((resolve) => {
      socket.once("close", () => resolve());
      socket.close();
    });
  }

  #onMessage(raw: string): void {
    const parsed = parseMessage(raw);
    if (!parsed.ok) return;
    const message = parsed.message;
    if (
      message.type !== "inference.chunk" &&
      message.type !== "inference.done" &&
      message.type !== "inference.error"
    ) {
      return;
    }

    const result = this.#streams.get(message.payload.requestId);
    if (!result) return;

    if (message.type === "inference.chunk") {
      result.text += message.payload.delta;
      return;
    }
    if (message.type === "inference.done") result.done = message.payload;
    else result.error = message.payload;

    this.#waiters.get(result.requestId)?.(result);
    this.#waiters.delete(result.requestId);
  }
}
