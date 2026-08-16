/**
 * The agent loop: send the conversation, stream the reply, execute the tool
 * calls it proposes through the permission policy, feed the results back,
 * repeat until the model stops. A tool-call proposal is model output format,
 * never authority — authority is decided here, on this machine.
 */
import type { ChatCompletionRequest, ChatMessage, ToolCall } from '@hearthscale/contract';
import type { TurnEvent } from './events.ts';
import type { Harness, InferenceProvider, PermissionPolicy, Tool } from './types.ts';

export interface TurnOptions {
  harness: Harness;
  provider: InferenceProvider;
  policy: PermissionPolicy;
  model: string;
  /** The conversation so far. The loop appends the assistant and tool
   *  messages it produces; the caller owns persistence. */
  messages: ChatMessage[];
  signal: AbortSignal;
}

/** Runs one turn, yielding events as they happen. */
export async function* runTurn(opts: TurnOptions): AsyncGenerator<TurnEvent> {
  const { harness, provider, policy, model, messages, signal } = opts;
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

    messages.push({
      role: 'assistant',
      content: text,
      ...(calls.length && { toolCalls: calls }),
    });

    if (finish !== 'tool_calls' || !calls.length) {
      yield { type: 'finished', reason: finish === 'length' ? 'length' : 'stop' };
      return;
    }

    for (const call of calls) {
      const tool = harness.tools.find((t) => t.definition.name === call.name);
      yield { type: 'toolStarted', callId: call.id, name: call.name, arguments: call.arguments };
      const { result, isError } = await executeCall(tool, call, policy, signal);
      yield { type: 'toolFinished', callId: call.id, result, isError };
      messages.push({ role: 'tool', content: result, toolCallId: call.id });
    }
  }
}

/** Gates one call through the policy and runs it. Failures become tool
 *  results the model can read, never loop crashes. */
async function executeCall(
  tool: Tool | undefined,
  call: ToolCall,
  policy: PermissionPolicy,
  signal: AbortSignal,
): Promise<{ result: string; isError: boolean }> {
  if (!tool) return { result: `no such tool: ${call.name}`, isError: true };

  let args: unknown;
  try {
    args = call.arguments ? JSON.parse(call.arguments) : {};
  } catch {
    return { result: 'arguments are not valid JSON', isError: true };
  }

  let decision = await policy.decide(tool.definition, args);
  // A mutating tool can never resolve to a silent allow, whatever the
  // policy says.
  if (tool.mutating && decision === 'allow') decision = 'ask';
  // Consent is not wired yet; a call that must ask is refused. The consent
  // flow replaces this branch.
  if (decision !== 'allow') {
    return { result: 'Hearthscale refused this call: it requires user consent.', isError: true };
  }

  try {
    return { result: await tool.execute(args, signal), isError: false };
  } catch (e) {
    return { result: e instanceof Error ? e.message : String(e), isError: true };
  }
}
