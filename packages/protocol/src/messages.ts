import { z } from 'zod';
import { wireErrorCodeSchema } from './errors.js';

export const PROTOCOL_VERSION = 1;

// ---------- Shared fragments ----------

export const chatMessageSchema = z.object({
  role: z.enum(['system', 'user', 'assistant']),
  content: z.string(),
});
export type ChatMessage = z.infer<typeof chatMessageSchema>;

/**
 * Whether the loaded model can drive the agent loop, answered by the running
 * engine (`GET /props`), not the catalog. `generic` works through the
 * engine's fallback handler — more tokens, less reliable — and is reported as
 * its own state so the composer can say so.
 */
export const toolSupportSchema = z.enum(['native', 'generic', 'none']);
export type ToolSupport = z.infer<typeof toolSupportSchema>;

export const installedModelSchema = z.object({
  /** Catalog identifier, e.g. "qwen3-8b-q4_k_m" */
  id: z.string().min(1),
  /** Human-readable name shown in the model picker */
  name: z.string().min(1),
  toolSupport: toolSupportSchema,
  contextLength: z.int().positive().optional(),
  sizeBytes: z.int().positive().optional(),
});
export type InstalledModel = z.infer<typeof installedModelSchema>;

/**
 * Per-conversation permission mode, chosen in the composer
 * (`docs/mvp/06-agent-harness.md` §1). Its presence on a request is what
 * routes the device into the agent loop.
 */
export const agentOptionsSchema = z.object({
  mode: z.enum(['manual', 'auto', 'trusted', 'bypass']),
  /**
   * Compact the conversation instead of answering it (`/compact`, §7.6).
   * Rides `chat.send` rather than earning a message type of its own: a
   * separate one would need its own in-flight registration, cancellation,
   * idle-timeout and error paths, none of which differ here.
   */
  compact: z.boolean().optional(),
});
export type AgentOptions = z.infer<typeof agentOptionsSchema>;

export const hardwareInfoSchema = z.object({
  platform: z.enum(['macos', 'windows', 'linux']),
  /** e.g. "Apple M4" */
  chip: z.string().min(1),
  memoryBytes: z.int().positive(),
});
export type HardwareInfo = z.infer<typeof hardwareInfoSchema>;

export const inferenceParamsSchema = z.object({
  temperature: z.number().min(0).max(2).optional(),
  topP: z.number().min(0).max(1).optional(),
  maxTokens: z.int().positive().optional(),
});
export type InferenceParams = z.infer<typeof inferenceParamsSchema>;

// ---------- Payloads: device ↔ broker ----------

/**
 * One granted folder, as the device reports it. A mirror for display — the
 * authoritative list is `agent/policy.json` on the device, and this snapshot
 * goes stale between connects.
 */
export const agentFolderSchema = z.object({
  path: z.string().min(1),
  write: z.boolean(),
});
export type AgentFolder = z.infer<typeof agentFolderSchema>;

/**
 * One configured MCP server, as the device reports it. The same display-mirror
 * framing as `agentFolders`: `agent/mcp.json` on the device is authoritative,
 * and this snapshot goes stale between connects. `skipped` means ready but
 * over the loaded model's tool budget; `error` carries the failure or the
 * skip reason.
 */
export const mcpServerStatusSchema = z.object({
  name: z.string().min(1),
  status: z.enum(['disabled', 'connecting', 'ready', 'failed', 'skipped']),
  toolCount: z.int().nonnegative(),
  error: z.string().optional(),
});
export type McpServerStatus = z.infer<typeof mcpServerStatusSchema>;

/**
 * One installed skill, as the device reports it. Same display-mirror framing
 * again: `agent/skills/` on the device is authoritative. A skill that failed
 * to load is reported too, with `error` saying why — the settings row exists
 * mainly to answer "I dropped a folder in, why is nothing happening?", and a
 * skill that silently does not load is indistinguishable from one the model
 * chose not to use.
 */
export const agentSkillSchema = z.object({
  name: z.string().min(1),
  description: z.string(),
  loaded: z.boolean(),
  error: z.string().optional(),
});
export type AgentSkill = z.infer<typeof agentSkillSchema>;

/**
 * The four agent fields are **defaulted, not required**, and that is a
 * compatibility guarantee rather than a convenience.
 *
 * A device that has not been upgraded yet still has to be able to say hello.
 * The broker deploys in one step and the fleet upgrades one machine at a
 * time, so the schema must accept the hello an older client already sends —
 * otherwise shipping the broker revokes every device that has not updated,
 * with no path back except a manual reinstall. That happened once, on
 * 2026-08-05, between 0.3.0 and 0.4.0: these fields landed required, and
 * every 0.3.0 device failed validation at the handshake and reported itself
 * as never connected.
 *
 * `PROTOCOL_VERSION` does not protect against this. It catches an envelope
 * from a different protocol era; it says nothing about a field added to a
 * payload inside the same version. Adding a **message type** is additive —
 * an old client simply never sees it. Adding a **required field to an
 * existing message** is not, and the distinction is invisible unless it is
 * written down.
 *
 * Defaults rather than `.optional()` so every consumer downstream still gets
 * a plain array or number and no call site grows a null check: an old
 * client's device is one that reports no folders, no servers, no skills and
 * no notes, which is exactly true of it.
 */
export const deviceHelloPayload = z.object({
  deviceToken: z.string().min(1),
  deviceName: z.string().min(1).optional(),
  hardware: hardwareInfoSchema,
  models: z.array(installedModelSchema),
  agentFolders: z.array(agentFolderSchema).default([]),
  mcpServers: z.array(mcpServerStatusSchema).default([]),
  agentSkills: z.array(agentSkillSchema).default([]),
  /**
   * How many notes the agent has recorded. A count, never the notes: they are
   * the most personal thing the device holds, the settings row only needs to
   * say that memory exists and where to look, and `hearthd agent memory` shows
   * the text on the machine that owns it.
   */
  agentMemoryNotes: z.int().nonnegative().default(0),
});

export const deviceHeartbeatPayload = z.object({
  activeRequests: z.int().nonnegative(),
  memoryUsedBytes: z.int().nonnegative().optional(),
});

export const inferenceRequestPayload = z.object({
  requestId: z.uuid(),
  model: z.string().min(1),
  messages: z.array(chatMessageSchema).min(1),
  params: inferenceParamsSchema.optional(),
  agent: agentOptionsSchema.optional(),
});

export const inferenceChunkPayload = z.object({
  requestId: z.uuid(),
  delta: z.string(),
});

/**
 * One entry in an assistant turn's ordered part list. The same `partId` is
 * re-sent as the part changes state (pending → running → completed | failed);
 * the receiver upserts by id rather than appending, which is what makes the
 * transcript reconstructable. Text keeps flowing over `inference.chunk` —
 * text is a stream, tool calls are records.
 */
export const inferencePartPayload = z.object({
  requestId: z.uuid(),
  partId: z.string().min(1),
  kind: z.enum(['tool']),
  status: z.enum(['pending', 'running', 'completed', 'failed']),
  /** Human line for the transcript, e.g. "Reading quarterly.xlsx" */
  title: z.string(),
  detail: z.string().optional(),
});
export type InferencePart = z.infer<typeof inferencePartPayload>;

/**
 * A question the running turn puts to the user — a permission prompt, a
 * clarify question, or a directory request. One round trip serves all three,
 * so "ask" never becomes a special case inside the loop
 * (`docs/mvp/06-agent-harness.md` §4.1). Never terminal; the turn keeps
 * running (and keeping the idle deadline alive) while the card waits.
 */
export const inferenceAskPayload = z.object({
  requestId: z.uuid(),
  askId: z.uuid(),
  kind: z.enum(['permission', 'clarify', 'directory']),
  /** The card's one-line claim, e.g. "Run: git status" */
  title: z.string().min(1),
  detail: z.string().optional(),
  /** Newline-separated options, clarify only */
  choices: z.string().optional(),
});
export type InferenceAsk = z.infer<typeof inferenceAskPayload>;

/**
 * A summary that replaces part of the conversation, so the browser can persist
 * it and stop sending the messages it covers (§7.6).
 *
 * The indices address `messages` **as the device received it**: the summary
 * stands in for `messages[fromIndex..throughIndex]`. The device cannot write
 * to Postgres — the conversation routes authenticate with the browser's
 * session cookie — so this travels up and the browser persists it.
 */
export const inferenceCompactedPayload = z.object({
  requestId: z.uuid(),
  summary: z.string().min(1),
  fromIndex: z.int().nonnegative(),
  throughIndex: z.int().nonnegative(),
});
export type InferenceCompacted = z.infer<typeof inferenceCompactedPayload>;

export const inferenceDonePayload = z.object({
  requestId: z.uuid(),
  finishReason: z.enum(['stop', 'length', 'cancelled']),
  usage: z
    .object({
      promptTokens: z.int().nonnegative(),
      completionTokens: z.int().nonnegative(),
    })
    .optional(),
});

export const inferenceErrorPayload = z.object({
  requestId: z.uuid(),
  code: wireErrorCodeSchema,
  message: z.string(),
});

export const inferenceCancelPayload = z.object({
  requestId: z.uuid(),
});

// ---------- Payloads: browser ↔ broker ----------

export const chatSendPayload = z.object({
  requestId: z.uuid(),
  deviceId: z.uuid(),
  model: z.string().min(1),
  messages: z.array(chatMessageSchema).min(1),
  params: inferenceParamsSchema.optional(),
  agent: agentOptionsSchema.optional(),
});

/**
 * The user's answer to an `inference.ask`. `text` carries a clarify reply;
 * `remember` is only meaningful with `allow: true`. The broker MUST verify
 * the request belongs to the session's user before forwarding — askIds travel
 * in payloads and are not secret.
 */
export const chatAnswerPayload = z.object({
  requestId: z.uuid(),
  askId: z.uuid(),
  allow: z.boolean(),
  text: z.string().optional(),
  remember: z.boolean().optional(),
});
export type ChatAnswer = z.infer<typeof chatAnswerPayload>;

/**
 * Stop one generation. Without this the only way a browser can stop is closing
 * its socket, which cancels every other request on it too — so the web app's
 * "stop generating" button needs exactly this message.
 */
export const chatCancelPayload = z.object({
  requestId: z.uuid(),
});

// ---------- Message registry ----------

export const payloadSchemas = {
  'device.hello': deviceHelloPayload,
  'device.heartbeat': deviceHeartbeatPayload,
  'inference.request': inferenceRequestPayload,
  'inference.chunk': inferenceChunkPayload,
  'inference.part': inferencePartPayload,
  'inference.ask': inferenceAskPayload,
  'inference.compacted': inferenceCompactedPayload,
  'inference.done': inferenceDonePayload,
  'inference.error': inferenceErrorPayload,
  'inference.cancel': inferenceCancelPayload,
  'chat.send': chatSendPayload,
  'chat.answer': chatAnswerPayload,
  'chat.cancel': chatCancelPayload,
} as const;

export type MessageType = keyof typeof payloadSchemas;
export const MESSAGE_TYPES = Object.keys(payloadSchemas) as MessageType[];

const messageVariants = MESSAGE_TYPES.map((type) =>
  z.object({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal(type),
    id: z.uuid(),
    payload: payloadSchemas[type],
  }),
);

export const messageSchema = z.discriminatedUnion('type', [
  messageVariants[0]!,
  ...messageVariants.slice(1),
]);

/**
 * A fully validated protocol message.
 *
 * Written as a mapped type indexed by `T` so it expands to a *union* of
 * per-type shapes rather than one shape with a union payload. That is what
 * lets receivers narrow: after `if (msg.type === "inference.chunk")`,
 * `msg.payload.delta` is known to exist.
 */
export type Message<T extends MessageType = MessageType> = {
  [K in T]: {
    v: typeof PROTOCOL_VERSION;
    type: K;
    id: string;
    payload: z.infer<(typeof payloadSchemas)[K]>;
  };
}[T];
