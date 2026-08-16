/**
 * The agent loop: send the conversation, stream the reply, execute the tool
 * calls it proposes through the permission policy, feed the results back,
 * repeat until the model stops. A tool-call proposal is model output format,
 * never authority — authority is decided here, on this machine.
 */
import { randomUUID } from 'node:crypto';
import type { ChatCompletionRequest, ChatMessage, ToolCall } from '@hearthscale/contract';
import type { TurnEvent } from './events.ts';
import type { ConsentRequest, Harness, InferenceProvider, PermissionPolicy, Tool } from './types.ts';

export interface TurnOptions {
  harness: Harness;
  provider: InferenceProvider;
  policy: PermissionPolicy;
  /** Resolves when a surface answers the consent request. The loop stays
   *  parked on the call until then; false means the call is refused. */
  consent: (request: ConsentRequest) => Promise<boolean>;
  model: string;
  /** The conversation so far. The loop appends the assistant and tool
   *  messages it produces; the caller owns persistence. */
  messages: ChatMessage[];
  signal: AbortSignal;
}

/** Runs one turn, yielding events as they happen. */
export async function* runTurn(opts: TurnOptions): AsyncGenerator<TurnEvent> {
  const { harness, provider, policy, consent, model, messages, signal } = opts;
  const definitions = harness.tools.map((t) => t.definition);

  for (;;) {
    const request: ChatCompletionRequest = {
      model,
      messages: [{ role: 'system', content: harness.systemPrompt }, ...messages],
      stream: true,
      ...(definitions.length && { tools: definitions }),
    };

    let text = '';
    let calls: ToolCall[] = [];
    let finish: 'stop' | 'length' | 'tool_calls' | 'cancelled' = 'stop';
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

    // A reply with no text and no calls is not appended: an empty assistant
    // turn in the transcript teaches the model to answer with nothing.
    if (text || calls.length) {
      messages.push({
        role: 'assistant',
        content: text,
        ...(calls.length && { toolCalls: calls }),
      });
    }

    if (finish !== 'tool_calls' || !calls.length) {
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
        let decision = await policy.decide(tool, args);
        if (decision === 'ask') {
          const request: ConsentRequest = {
            consentId: randomUUID(),
            callId: call.id,
            name: call.name,
            arguments: call.arguments,
          };
          yield { type: 'consentRequested', ...request };
          const allow = await consent(request);
          yield { type: 'consentAnswered', consentId: request.consentId, allow };
          decision = allow ? 'allow' : 'deny';
        }
        outcome =
          decision === 'allow'
            ? await execute(tool, args, signal)
            : { result: 'The user did not consent to this call.', isError: true };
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

/** Runs an approved call. Failures become tool results the model can read,
 *  never loop crashes. */
async function execute(tool: Tool, args: unknown, signal: AbortSignal): Promise<Outcome> {
  try {
    return { result: await tool.execute(args, signal), isError: false };
  } catch (e) {
    return { result: e instanceof Error ? e.message : String(e), isError: true };
  }
}
