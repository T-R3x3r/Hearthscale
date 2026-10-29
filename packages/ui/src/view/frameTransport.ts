import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import { JSONRPCMessageSchema, type JSONRPCMessage } from '@modelcontextprotocol/sdk/types.js';

/**
 * The JSON-RPC channel between the window and one view's frame over
 * `postMessage`: it hears only what that frame posts, on the window whose
 * document holds the frame, and posts only to it. It writes nothing to
 * the console, which keeps every value it is given for as long as the
 * window lives, and these messages carry whole views.
 */
export class FrameTransport implements Transport {
  onclose?: () => void;
  onerror?: (error: Error) => void;
  onmessage?: (message: JSONRPCMessage) => void;

  private readonly frame: Window;
  private readonly host: Window;
  private readonly hear = (event: MessageEvent) => {
    if (event.source !== this.frame) return;
    const parsed = JSONRPCMessageSchema.safeParse(event.data);
    if (parsed.success) this.onmessage?.(parsed.data);
    else if ((event.data as { jsonrpc?: unknown } | null)?.jsonrpc === '2.0') {
      this.onerror?.(new Error(`Invalid JSON-RPC message received: ${parsed.error.message}`));
    }
  };

  constructor(frame: Window, host: Window) {
    this.frame = frame;
    this.host = host;
  }

  async start(): Promise<void> {
    this.host.addEventListener('message', this.hear);
  }

  async send(message: JSONRPCMessage): Promise<void> {
    this.frame.postMessage(message, '*');
  }

  async close(): Promise<void> {
    this.host.removeEventListener('message', this.hear);
    this.onclose?.();
  }
}
