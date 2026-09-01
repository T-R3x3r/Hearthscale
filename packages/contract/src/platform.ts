/**
 * The session API's wire vocabulary: what the platform daemon serves to
 * every surface, and the shapes that cross it. Versioned by one integer
 * major; additions are optional fields or new messages, never new
 * requirements on existing ones.
 *
 * This file is surface-facing protocol and must stay free of Node imports —
 * browser renderers import it directly.
 */
import type { ChatMessage } from './generation.ts';

/** The session API major. A peer on another major is told so and fails
 *  visibly; `GET /hello` answers it before authentication. */
export const PLATFORM_API = 1;

/**
 * Who a call comes from. The core knows the principal from the channel —
 * the keychain token for the local desktop, the peer key for an iroh
 * connection, the fork IPC channel for an app — never from a token the
 * caller could copy.
 */
export type Principal =
  { kind: 'surface'; id: string } | { kind: 'app'; id: string } | { kind: 'core' };

/** One capability a durable grant can carry. The union grows as
 *  capabilities land; a reader ignores values it does not know. */
export type GrantCapability = 'fs.read' | 'fs.write';

/** A durable allowance the user created. A root is a grant whose subject
 *  is a folder or a single file; `fs.write` covers create, edit and
 *  delete. */
export interface Grant {
  principal: Principal;
  capability: GrantCapability;
  /** An absolute path (fs capabilities). */
  subject: string;
  /** What the user was shown when they granted it, verbatim. */
  label: string;
  createdAt: string;
}

/** The skip: silences every call that would otherwise ask, per app and
 *  then globally. It silences the prompt, never the record. */
export interface TrustState {
  global: boolean;
  /** App ids whose calls are covered individually. */
  apps: string[];
}

/** A paired surface. Pairing is the only act that creates authority and
 *  never expires; revocation closes the live connection. */
export interface SurfaceRecord {
  id: string;
  label: string;
  createdAt: string;
}

export type AskKind = 'tool' | 'root';

/**
 * A consent question addressed to every paired surface. Durable while
 * open; first answer wins; at the deadline the call fails with
 * `consent.unattended` instead of waiting forever.
 */
export interface Ask {
  id: string;
  kind: AskKind;
  /** Who the allowance would go to. */
  principal: Principal;
  sessionId?: string;
  /** Core-computed facts a card renders. `argumentsText` is what the model
   *  wrote and renders as quoted untrusted text; everything else the core
   *  resolved itself. */
  facts: {
    tool?: string;
    /** The resolved absolute path a file tool would touch. */
    path?: string;
    /** The command a shell tool would run. */
    command?: string;
    argumentsText?: string;
    /** The path lies in the deny-read set: even a read-only tool asks. */
    denyRead?: boolean;
    /** What a `root` ask requests: the shape and the wanted capability. */
    shape?: 'folder' | 'file';
    want?: GrantCapability;
  };
  createdAt: string;
  deadline: string;
}

/** The answer to an ask. `grant` records a durable allowance beside the
 *  one-time yes: `{ path, capability }` on a tool or root ask. */
export interface AskAnswer {
  allow: boolean;
  grant?: { path: string; capability: GrantCapability };
}

/** Marker an image tool result uses to hand surfaces an image id; the
 *  image itself is served on `GET /image/:id`. */
export const IMAGE_MARKER = /^\[image:([0-9a-f-]+)\]$/;

export function imageMarker(id: string): string {
  return `[image:${id}]`;
}

/** Events one turn of the agent loop emits, in order. */
export type TurnEvent =
  /** A fragment of streamed assistant text. */
  | { type: 'delta'; text: string }
  /** The model proposed a tool call; the consent gate runs next. */
  | { type: 'toolStarted'; callId: string; name: string; arguments: string }
  /** A running tool's output so far — a full snapshot, not a delta. */
  | { type: 'toolUpdated'; callId: string; output: string }
  /** The tool call's result, as fed back to the model. */
  | { type: 'toolFinished'; callId: string; result: string; isError: boolean }
  /** The turn is over; no further events follow. */
  | { type: 'finished'; reason: 'stop' | 'length' | 'cancelled' | 'error'; error?: string };

/** Everything the one event stream carries. */
export type PlatformEvent =
  | ({ sessionId: string } & TurnEvent)
  | { type: 'ask/opened'; ask: Ask }
  | {
      type: 'ask/closed';
      askId: string;
      allow: boolean;
      /** The surface that answered; absent when the deadline expired. */
      answeredBy?: string;
      outcome: 'answered' | 'expired';
    }
  | { type: 'grant/changed' };

/** One session as the store keeps it and `GET /session/:id` serves it. */
export interface SessionData {
  id: string;
  /** Shown in session lists; derived from the first user message. */
  title: string;
  /** The app this session belongs to. */
  harness?: string;
  /** The model this session's turns request; absent means the server's
   *  default chat model. Cloud-provider ids pass through unchanged. */
  model?: string;
  createdAt: string;
  updatedAt: string;
  /** The full transcript, never truncated — surfaces render all of it. */
  messages: ChatMessage[];
  /** Set once the conversation outgrows the model's context: the model
   *  sees this summary plus `messages` from `tailStart` on, while the
   *  stored transcript above stays complete. */
  compaction?: { summary: string; tailStart: number };
}

/** What `GET /hello` answers. Before authentication only `api` and
 *  `instanceId` — enough to detect a stale discovery file, naming nothing
 *  else about the install. */
export interface PlatformHello {
  api: number;
  /** Fresh per daemon start; a client compares it with the discovery
   *  file before it trusts the port. */
  instanceId: string;
  identity?: Principal;
  build?: string;
  node?: string;
  /** Whether the inference client answered its handshake. */
  inference?: 'ok' | 'unreachable';
}
