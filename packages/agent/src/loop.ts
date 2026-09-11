/**
 * The agent loop: send the conversation, stream the reply, execute the tool
 * calls it proposes through the consent gate, feed the results back, repeat
 * until the model stops. It yields steps the caller turns into log entries
 * and stream events; the caller owns persistence.
 */
import type {
  AskKind,
  ChatCompletionRequest,
  ChatMessage,
  ConsentEntry,
  ToolCall,
} from '@hearthscale/contract';
import type { InferenceProvider, Tool, ToolGate, ToolRun } from './types.ts';

/** What one turn yields, in order. `assistant` closes each model call;
 *  `finished` closes the turn. */
export type TurnStep =
  | { type: 'chunk'; text: string }
  | {
      type: 'assistant';
      text: string;
      toolCalls?: ToolCall[];
      finish: 'stop' | 'length' | 'tool_calls';
      /** The engine's own token counts, when the provider reported them. */
      usage?: { promptTokens: number; completionTokens: number };
    }
  | {
      type: 'consent';
      callId: string;
      name: string;
      decision: 'allowed' | 'refused' | 'unattended';
      by: 'user' | 'grant' | 'level' | 'manifest' | 'sandbox' | 'review';
      answeredBy?: string;
      grantAdded?: boolean;
      /** The ask a tool body raised for this call; the gate's own
       *  decisions carry none. */
      ask?: AskKind;
      /** What the command review decided, on the calls it answered. */
      review?: ConsentEntry['review'];
    }
  | { type: 'toolOutput'; callId: string; output: string }
  | {
      type: 'toolResult';
      callId: string;
      name: string;
      result: string;
      isError: boolean;
      files?: string[];
      wrote?: string[];
    }
  | {
      type: 'finished';
      reason: 'stop' | 'length' | 'cancelled' | 'error';
      error?: string;
      /** The code the provider's refusal named, so a caller keys on it
       *  instead of reading the message. */
      code?: string;
      /** Text streamed before a cancel or error cut the reply. */
      partialText?: string;
    };

export interface TurnArtifacts {
  /** Writes one artifact into the session's `files/`; `token` is what the
   *  model sees and the read tool accepts. */
  save(data: Uint8Array, ext: string): Promise<{ name: string; token: string }>;
  resolve(handle: string): Promise<string | null>;
}

export interface TurnOptions {
  sessionId: string;
  systemPrompt: string;
  tools: Tool[];
  provider: InferenceProvider;
  /** Decides every proposed call before its body runs; may park the turn
   *  on a surface's answer. */
  gate: ToolGate;
  artifacts: TurnArtifacts;
  /** Drains user messages sent while the turn runs; the loop appends them
   *  before each model call so steering lands mid-run. The caller may
   *  persist the steered entries before answering. */
  steer?: () => Promise<ChatMessage[]> | ChatMessage[];
  model: string;
  /** The conversation so far. The loop appends the assistant and tool
   *  messages it produces. */
  messages: ChatMessage[];
  signal: AbortSignal;
}

/** Runs one turn, yielding steps as they happen. */
export async function* runTurn(opts: TurnOptions): AsyncGenerator<TurnStep> {
  const {
    sessionId,
    systemPrompt,
    tools,
    provider,
    gate,
    artifacts,
    steer,
    model,
    messages,
    signal,
  } = opts;
  const definitions = tools.map((t) => t.definition);

  for (;;) {
    messages.push(...((await steer?.()) ?? []));
    const request: ChatCompletionRequest = {
      model,
      messages: [{ role: 'system', content: systemPrompt }, ...messages],
      ...(definitions.length && { tools: definitions }),
    };

    let text = '';
    let calls: ToolCall[] = [];
    let finish: 'stop' | 'length' | 'tool_calls' = 'stop';
    let usage: { promptTokens: number; completionTokens: number } | undefined;
    try {
      for await (const chunk of provider.complete(request, signal)) {
        if (chunk.delta.content) {
          text += chunk.delta.content;
          yield { type: 'chunk', text: chunk.delta.content };
        }
        if (chunk.delta.toolCalls) calls = chunk.delta.toolCalls;
        if (chunk.finishReason) finish = chunk.finishReason;
        if (chunk.usage) usage = chunk.usage;
      }
    } catch (e) {
      if (signal.aborted) {
        yield { type: 'finished', reason: 'cancelled', partialText: text || undefined };
      } else {
        const code = e instanceof Error ? (e as Error & { code?: unknown }).code : undefined;
        yield {
          type: 'finished',
          reason: 'error',
          error: e instanceof Error ? e.message : String(e),
          ...(typeof code === 'string' && { code }),
          partialText: text || undefined,
        };
      }
      return;
    }

    // A proposed call executes whatever ended the reply. Calls are
    // recorded only when they will execute: a call without a result is a
    // malformed transcript. An empty reply is not appended either — an
    // empty assistant turn teaches the model to answer with nothing.
    const executing = calls.length > 0;
    if (text || executing) {
      messages.push({
        role: 'assistant',
        content: text,
        ...(executing && { toolCalls: calls }),
      });
      yield {
        type: 'assistant',
        text,
        ...(executing && { toolCalls: calls }),
        finish: executing ? 'tool_calls' : finish === 'length' ? 'length' : 'stop',
        ...(usage && { usage }),
      };
    }

    if (!executing) {
      yield { type: 'finished', reason: finish === 'length' ? 'length' : 'stop' };
      return;
    }

    for (const call of calls) {
      const tool = tools.find((t) => t.definition.name === call.name);

      let outcome: { result: string; isError: boolean; files?: string[]; wrote?: string[] };
      const args = parseArguments(call);
      if (!tool) {
        outcome = { result: `no such tool: ${call.name}`, isError: true };
      } else if (args === invalid) {
        outcome = { result: 'arguments are not valid JSON', isError: true };
      } else {
        const decision = await gate({ tool, args, callId: call.id, argumentsText: call.arguments });
        if (decision.run) {
          if (decision.by !== 'silent') {
            yield {
              type: 'consent',
              callId: call.id,
              name: call.name,
              decision: 'allowed',
              by: decision.by,
              ...(decision.answeredBy && { answeredBy: decision.answeredBy }),
              ...(decision.grantAdded && { grantAdded: true }),
              ...(decision.review && { review: decision.review }),
            };
          }
          outcome = yield* execute(tool, args, call, sessionId, artifacts, signal);
        } else {
          if (decision.record) {
            yield {
              type: 'consent',
              callId: call.id,
              name: call.name,
              decision: decision.record.decision,
              by: decision.record.by ?? 'user',
              ...(decision.record.answeredBy && { answeredBy: decision.record.answeredBy }),
              ...(decision.record.review && { review: decision.record.review }),
            };
          }
          outcome = { result: decision.error, isError: true };
        }
      }

      yield {
        type: 'toolResult',
        callId: call.id,
        name: call.name,
        result: outcome.result,
        isError: outcome.isError,
        ...(outcome.files?.length && { files: outcome.files }),
        ...(outcome.wrote?.length && { wrote: outcome.wrote }),
      };
      messages.push({ role: 'tool', content: outcome.result, toolCallId: call.id });
    }
  }
}

/** Runs one tool body, bridging its update callback and the consent
 *  records it raises into the step stream, and collecting the artifacts
 *  it saved and the paths it wrote. */
async function* execute(
  tool: { execute(args: unknown, run: ToolRun): Promise<string> },
  args: unknown,
  call: ToolCall,
  sessionId: string,
  artifacts: TurnArtifacts,
  signal: AbortSignal,
): AsyncGenerator<
  TurnStep,
  { result: string; isError: boolean; files?: string[]; wrote?: string[] }
> {
  const files: string[] = [];
  const wrote: string[] = [];
  let update: string | null = null;
  let wake: (() => void) | null = null;
  let settled = false;
  const consents: Parameters<ToolRun['consent']>[0][] = [];
  const run: ToolRun = {
    sessionId,
    signal,
    onUpdate: (output) => {
      update = output;
      wake?.();
    },
    file: async (data, ext) => {
      const saved = await artifacts.save(data, ext);
      files.push(saved.name);
      return saved;
    },
    wrote: (path) => {
      wrote.push(path);
    },
    resolve: (handle) => artifacts.resolve(handle),
    consent: (record) => {
      consents.push(record);
      wake?.();
    },
  };
  const running = tool
    .execute(args, run)
    .then(
      (result) => ({ result, isError: false }),
      (e: unknown) => ({ result: e instanceof Error ? e.message : String(e), isError: true }),
    )
    .finally(() => {
      settled = true;
      wake?.();
    });
  while (!settled || update !== null || consents.length > 0) {
    const record = consents.shift();
    if (record) {
      yield { type: 'consent', callId: call.id, name: call.name, ...record };
      continue;
    }
    if (update !== null) {
      const output: string = update;
      update = null;
      yield { type: 'toolOutput', callId: call.id, output };
      continue;
    }
    await new Promise<void>((resolve) => {
      wake = resolve;
    });
    wake = null;
  }
  const outcome = await running;
  return { ...outcome, ...(files.length && { files }), ...(wrote.length && { wrote }) };
}

/** Sentinel for a call whose arguments do not parse. */
const invalid = Symbol('invalid arguments');

function parseArguments(call: ToolCall): unknown {
  try {
    return call.arguments ? JSON.parse(call.arguments) : {};
  } catch {
    return invalid;
  }
}
