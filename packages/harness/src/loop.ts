/**
 * The agent loop: send the conversation, stream the reply, execute the tool
 * calls it proposes through the permission policy, feed the results back,
 * repeat until the model stops. A tool-call proposal is model output format,
 * never authority — authority is decided here, on this machine.
 */
import { randomUUID } from 'node:crypto';
import type { ChatCompletionRequest, ChatMessage, ToolCall } from '@hearthscale/contract';
import type { TurnEvent } from './events.ts';
import type { ConsentRequest, Harness, InferenceProvider, PermissionPolicy } from './types.ts';

export interface TurnOptions {
  harness: Harness;
  provider: InferenceProvider;
  policy: PermissionPolicy;
  /** Resolves when a surface answers the consent request. The loop stays
   *  parked on the call until then; false means the call is refused. */
  consent: (request: ConsentRequest) => Promise<boolean>;
  /** Drains user messages sent while the turn runs; the loop appends them
   *  before each model call so steering lands mid-run. */
  steer?: () => string[];
  model: string;
  /** The conversation so far. The loop appends the assistant and tool
   *  messages it produces; the caller owns persistence. */
  messages: ChatMessage[];
  signal: AbortSignal;
}

/** Runs one turn, yielding events as they happen. */
export async function* runTurn(opts: TurnOptions): AsyncGenerator<TurnEvent> {
  const { harness, provider, policy, consent, steer, model, messages, signal } = opts;
  const definitions = harness.tools.map((t) => t.definition);

  for (;;) {
    for (const text of steer?.() ?? []) {
      messages.push({ role: 'user', content: text });
    }
    const request: ChatCompletionRequest = {
      model,
      messages: [{ role: 'system', content: harness.systemPrompt }, ...messages],
      ...(definitions.length && { tools: definitions }),
    };

    let text = '';
    let calls: ToolCall[] = [];
    let finish: 'stop' | 'length' | 'tool_calls' = 'stop';
    try {
      for await (const chunk of provider.complete(request, signal)) {
        if (chunk.delta.content) {
          text += chunk.delta.content;
          yield { type: 'delta', text: chunk.delta.content };
        }
        if (chunk.delta.toolCalls) calls = chunk.delta.toolCalls;
        if (chunk.finishReason) finish = chunk.finishReason;
      }
    } catch (e) {
      if (signal.aborted) {
        yield { type: 'finished', reason: 'cancelled' };
      } else {
        yield { type: 'finished', reason: 'error', error: e instanceof Error ? e.message : String(e) };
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
    }

    if (!executing) {
      yield { type: 'finished', reason: finish === 'length' ? 'length' : 'stop' };
      return;
    }

    for (const call of calls) {
      const tool = harness.tools.find((t) => t.definition.name === call.name);
      yield { type: 'toolStarted', callId: call.id, name: call.name, arguments: call.arguments };

      let outcome: Outcome;
      const args = parseArguments(call);
      if (!tool) {
        outcome = { result: `no such tool: ${call.name}`, isError: true };
      } else if (args === invalid) {
        outcome = { result: 'arguments are not valid JSON', isError: true };
      } else {
        let allowed = (await policy.decide(tool, args)) === 'allow';
        if (!allowed) {
          const request: ConsentRequest = {
            consentId: randomUUID(),
            callId: call.id,
            name: call.name,
            arguments: call.arguments,
          };
          yield { type: 'consentRequested', ...request };
          allowed = await consent(request);
          yield { type: 'consentAnswered', consentId: request.consentId, allow: allowed };
        }
        if (allowed) {
          // Bridge the tool's update callback into the event stream: the
          // generator drains the latest snapshot while execution runs.
          let update: string | null = null;
          let wake: (() => void) | null = null;
          let settled = false;
          const run = tool
            .execute(args, signal, (output) => {
              update = output;
              wake?.();
            })
            .then(
              (result) => ({ result, isError: false }),
              (e: unknown) => ({
                result: e instanceof Error ? e.message : String(e),
                isError: true,
              }),
            )
            .finally(() => {
              settled = true;
              wake?.();
            });
          while (!settled || update !== null) {
            if (update !== null) {
              const output: string = update;
              update = null;
              yield { type: 'toolUpdated', callId: call.id, output };
              continue;
            }
            await new Promise<void>((resolve) => {
              wake = resolve;
            });
            wake = null;
          }
          outcome = await run;
        } else {
          outcome = { result: 'The user did not consent to this call.', isError: true };
        }
      }

      yield { type: 'toolFinished', callId: call.id, result: outcome.result, isError: outcome.isError };
      messages.push({ role: 'tool', content: outcome.result, toolCallId: call.id });
    }
  }
}

interface Outcome {
  result: string;
  isError: boolean;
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

