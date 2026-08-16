/**
 * Events one turn of the agent loop emits, in order. The session server
 * forwards them onto its SSE stream; every surface renders from them.
 * This file is surface-facing protocol and must stay free of Node imports —
 * browser renderers import it directly.
 */

/** Marker an image-specialist tool result uses to hand surfaces an image
 *  id; the image itself is served on `GET /image/:id`. */
export const IMAGE_MARKER = /^\[image:([0-9a-f-]+)\]$/;

export function imageMarker(id: string): string {
  return `[image:${id}]`;
}

export type TurnEvent =
  /** A fragment of streamed assistant text. */
  | { type: 'delta'; text: string }
  /** The model proposed a tool call; the policy gate runs next. */
  | { type: 'toolStarted'; callId: string; name: string; arguments: string }
  /** A running tool's output so far — a full snapshot, not a delta. */
  | { type: 'toolUpdated'; callId: string; output: string }
  /** The call needs consent; the loop is parked until a surface answers. */
  | { type: 'consentRequested'; consentId: string; callId: string; name: string; arguments: string }
  /** A surface answered; broadcast so every other surface drops the card. */
  | { type: 'consentAnswered'; consentId: string; allow: boolean }
  /** The tool call's result, as fed back to the model. */
  | { type: 'toolFinished'; callId: string; result: string; isError: boolean }
  /** The turn is over; no further events follow. */
  | { type: 'finished'; reason: 'stop' | 'length' | 'cancelled' | 'error'; error?: string };
