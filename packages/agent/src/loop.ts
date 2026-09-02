/**
 * The agent loop: send the conversation, stream the reply, execute the tool
 * calls it proposes through the consent gate, feed the results back, repeat
 * until the model stops. It yields steps the caller turns into log entries
 * and stream events; the caller owns persistence.
 */
import type { ChatCompletionRequest, ChatMessage, ToolCall } from '@hearthscale/contract';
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
    }
  | {
      type: 'consent';
      callId: string;
      name: string;
      decision: 'allowed' | 'refused' | 'unattended';
      by: 'user' | 'grant' | 'skip' | 'manifest' | 'sandbox';
      answeredBy?: string;
      grantAdded?: boolean;
    }
  | { type: 'toolOutput'; callId: string; output: string }
  | {
      type: 'toolResult';
      callId: string;
      name: string;
      result: string;
      isError: boolean;
      files?: string[];
    }
  | {
      type: 'finished';
      reason: 'stop' | 'length' | 'cancelled' | 'error';
      error?: string;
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
    try {
      for await (const chunk of provider.complete(request, signal)) {
        if (chunk.delta.content) {
          text += chunk.delta.content;
          yield { type: 'chunk', text: chunk.delta.content };
        }
        if (chunk.delta.toolCalls) calls = chunk.delta.toolCalls;
        if (chunk.finishReason) finish = chunk.finishReason;
      }
    } catch (e) {
      if (signal.aborted) {
        yield { type: 'finished', reason: 'cancelled', partialText: text || undefined };
      } else {
        yield {
          type: 'finished',
          reason: 'error',
          error: e instanceof Error ? e.message : String(e),
          partialText: text || undefined,
        };
      }
      return;
    }

    // Calls are recorded only when they will execute: a call without a
    // result is a malformed transcript (a length-cut runaway can carry
    // dozens of unexecuted duplicates). An empty reply is not appended
    // either — an empty assistant turn teaches the model to answer with
    // nothing.
    const executing = finish === 'tool_calls' && calls.length > 0;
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
      };
    }

    if (!executing) {
      yield { type: 'finished', reason: finish === 'length' ? 'length' : 'stop' };
      return;
    }

    for (const call of calls) {
      const tool = tools.find((t) => t.definition.name === call.name);

      let outcome: { result: string; isError: boolean; files?: string[] };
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
              by: 'user',
              ...(decision.record.answeredBy && { answeredBy: decision.record.answeredBy }),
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
      };
      messages.push({ role: 'tool', content: outcome.result, toolCallId: call.id });
    }
  }
}

/** Runs one tool body, bridging its update callback into the step stream
 *  and collecting the artifacts it wrote. */
async function* execute(
  tool: { execute(args: unknown, run: ToolRun): Promise<string> },
  args: unknown,
  call: ToolCall,
  sessionId: string,
  artifacts: TurnArtifacts,
  signal: AbortSignal,
): AsyncGenerator<TurnStep, { result: string; isError: boolean; files?: string[] }> {
  const files: string[] = [];
  let update: string | null = null;
  let wake: (() => void) | null = null;
  let settled = false;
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
    resolve: (handle) => artifacts.resolve(handle),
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
  while (!settled || update !== null) {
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
  return { ...outcome, ...(files.length && { files }) };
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
