import { z } from "zod";
import type { ErrorCode } from "./errors.js";
import {
  MESSAGE_TYPES,
  PROTOCOL_VERSION,
  messageSchema,
  payloadSchemas,
  type Message,
  type MessageType,
} from "./messages.js";

/** Loose envelope check used to distinguish version/type problems from garbage. */
const looseEnvelope = z.object({
  v: z.number(),
  type: z.string(),
  id: z.string(),
  payload: z.unknown(),
});

export type ParseResult =
  | { ok: true; message: Message }
  | { ok: false; error: { code: ErrorCode; message: string } };

/**
 * Parse and validate an incoming wire message. Never throws: malformed
 * input, unsupported versions, and unknown types all come back as typed
 * errors so transport code can respond (or log) without crashing.
 */
export function parseMessage(input: string | unknown): ParseResult {
  let raw: unknown = input;
  if (typeof input === "string") {
    try {
      raw = JSON.parse(input);
    } catch {
      return fail("MALFORMED_MESSAGE", "not valid JSON");
    }
  }

  const envelope = looseEnvelope.safeParse(raw);
  if (!envelope.success) {
    return fail(
      "MALFORMED_MESSAGE",
      "missing or invalid envelope fields (v, type, id, payload)",
    );
  }

  if (envelope.data.v !== PROTOCOL_VERSION) {
    return fail(
      "UNSUPPORTED_VERSION",
      `unsupported protocol version ${envelope.data.v} (expected ${PROTOCOL_VERSION})`,
    );
  }

  if (!(MESSAGE_TYPES as string[]).includes(envelope.data.type)) {
    return fail("UNKNOWN_MESSAGE_TYPE", `unknown message type "${envelope.data.type}"`);
  }

  const parsed = messageSchema.safeParse(raw);
  if (!parsed.success) {
    const detail = parsed.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    return fail("MALFORMED_MESSAGE", `invalid payload for "${envelope.data.type}": ${detail}`);
  }

  return { ok: true, message: parsed.data as Message };
}

function fail(code: ErrorCode, message: string): ParseResult {
  return { ok: false, error: { code, message } };
}

/** Construct a valid message with a fresh id and the current protocol version. */
export function createMessage<T extends MessageType>(
  type: T,
  payload: Message<T>["payload"],
): Message<T> {
  // Validate on construction so bad outbound messages fail at the source,
  // not on the receiving end.
  const checked = payloadSchemas[type].parse(payload);
  return {
    v: PROTOCOL_VERSION,
    type,
    id: crypto.randomUUID(),
    payload: checked as Message<T>["payload"],
  };
}

export function serializeMessage(message: Message): string {
  return JSON.stringify(message);
}
