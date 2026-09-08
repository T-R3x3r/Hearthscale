/**
 * The loopback endpoint one turn's tool set is served on, for the stdio
 * MCP server the subscription's child spawns.
 *
 * The MCP server itself is `host/codex-bridge.cjs`, started by the Codex
 * child and holding nothing: it asks this endpoint what the turn offers
 * and hands every call back to it. So the tool set is exactly the set the
 * harness admitted, the call travels into the same gate every other
 * provider's calls travel into, and both the surface and the tools are
 * gone the moment the turn ends.
 *
 * A turn is named by a token minted when it opens and forgotten when it
 * closes. The token reaches the child alone, in its environment.
 */
import { randomBytes } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { ToolCall, ToolDefinition } from '@hearthscale/contract';

/** What a gated call answered with, as the model must read it. */
export interface BridgeResult {
  text: string;
  isError: boolean;
}

interface TurnState {
  definitions: ToolDefinition[];
  propose: (call: ToolCall) => void;
  waiting: Map<string, (result: BridgeResult) => void>;
  calls: number;
}

/** One turn's half of the bridge: what the child needs to reach it, the
 *  answer to a call the caller has run, and the end of both. */
export interface TurnBridge {
  /** The environment the MCP server is spawned with. */
  env: Record<string, string>;
  /** Answers a proposed call. */
  settle(callId: string, result: BridgeResult): void;
  /** Ends the turn's surface; anything still waiting is refused. */
  close(): void;
}

/** What a call still waiting is answered with when its turn ends. */
const ABANDONED = 'the turn ended before this call was answered';

export class ToolBridge {
  private server: Server | null = null;
  private origin: string | null = null;
  private readonly turns = new Map<string, TurnState>();

  /** Opens one turn's surface. `propose` is called with each tool call
   *  the model made, in the shape the agent loop gates and executes. */
  async open(
    definitions: ToolDefinition[],
    propose: (call: ToolCall) => void,
  ): Promise<TurnBridge> {
    const origin = await this.listen();
    const token = randomBytes(24).toString('hex');
    const state: TurnState = { definitions, propose, waiting: new Map(), calls: 0 };
    this.turns.set(token, state);
    return {
      env: { HEARTHSCALE_CODEX_BRIDGE: origin, HEARTHSCALE_CODEX_TOKEN: token },
      settle: (callId, result) => state.waiting.get(callId)?.(result),
      close: () => {
        this.turns.delete(token);
        for (const answer of state.waiting.values()) answer({ text: ABANDONED, isError: true });
        state.waiting.clear();
      },
    };
  }

  /** Closes the listener. No turn outlives the subscription's child. */
  close(): void {
    this.server?.close();
    this.server = null;
    this.origin = null;
    this.turns.clear();
  }

  private async listen(): Promise<string> {
    if (this.origin) return this.origin;
    const server = createServer((request, response) => {
      void this.serve(request, response);
    });
    this.server = server;
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    const address = server.address();
    if (typeof address === 'string' || address === null) {
      throw new Error('the tool bridge did not bind a port');
    }
    this.origin = `http://127.0.0.1:${address.port}`;
    return this.origin;
  }

  private async serve(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const bearer = request.headers.authorization ?? '';
    const state = this.turns.get(bearer.startsWith('Bearer ') ? bearer.slice(7) : '');
    if (!state) {
      response.writeHead(401).end();
      return;
    }
    if (request.url === '/tools') {
      response
        .writeHead(200, { 'content-type': 'application/json' })
        .end(JSON.stringify({ tools: state.definitions }));
      return;
    }
    if (request.url !== '/call') {
      response.writeHead(404).end();
      return;
    }
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    let body: { name?: unknown; arguments?: unknown };
    try {
      body = JSON.parse(Buffer.concat(chunks).toString()) as typeof body;
    } catch {
      response.writeHead(400).end();
      return;
    }
    if (typeof body.name !== 'string') {
      response.writeHead(400).end();
      return;
    }
    const callId = `codex-${++state.calls}`;
    const result = await new Promise<BridgeResult>((resolve) => {
      state.waiting.set(callId, (answer) => {
        state.waiting.delete(callId);
        resolve(answer);
      });
      state.propose({
        id: callId,
        name: body.name as string,
        arguments: JSON.stringify(body.arguments ?? {}),
      });
    });
    response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(result));
  }
}
