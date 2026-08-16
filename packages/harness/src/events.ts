/**
 * Events one turn of the agent loop emits, in order. The session server
 * forwards them onto its SSE stream; every surface renders from them.
 */

export type TurnEvent =
  /** A fragment of streamed assistant text. */
  | { type: 'delta'; text: string }
  /** A tool call left the policy gate and is executing. */
  | { type: 'toolStarted'; callId: string; name: string; arguments: string }
  /** The tool call's result, as fed back to the model. */
  | { type: 'toolFinished'; callId: string; result: string; isError: boolean }
  /** The turn is over; no further events follow. */
  | { type: 'finished'; reason: 'stop' | 'length' | 'cancelled' | 'error'; error?: string };
