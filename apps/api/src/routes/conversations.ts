import { randomUUID } from 'node:crypto';
import { Router, type Request, type RequestHandler, type Response } from 'express';
import { and, asc, desc, eq, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import {
  conversation,
  device,
  message,
  type Database,
  type PersistedErrorCode,
} from '@hearthscale/db';
import { inferencePartPayload, wireErrorCodeSchema } from '@hearthscale/protocol';
import { resolveUserId } from '../auth/session.js';
import { getDb } from '../db/client.js';

export const conversationsRouter: Router = Router();

const MAX_TITLE_CHARS = 120;
const MAX_MODEL_CHARS = 200;
const MAX_USER_MESSAGE_CHARS = 32_000;
const MAX_ASSISTANT_MESSAGE_CHARS = 200_000;

/**
 * The stored part list: the wire shape minus the requestId the row already
 * implies. Bounded — a runaway turn must not grow a row without limit.
 */
const storedPartsSchema = inferencePartPayload.omit({ requestId: true }).array().max(200);
type StoredParts = ReturnType<typeof storedPartsSchema.parse>;
const MAX_ERROR_MESSAGE_CHARS = 1_000;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

interface JoinedConversation {
  id: string;
  title: string;
  model: string;
  deviceId: string | null;
  pinned: boolean;
  createdAt: Date;
  updatedAt: Date;
  deviceName: string | null;
  deviceOnline: boolean | null;
  deviceRevokedAt: Date | null;
  compactedThroughSequence: number | null;
  compactionSummary: string | null;
}

interface TurnInput {
  content: string;
  requestId: string;
}

interface TurnTarget {
  deviceId: string;
  model: string;
}

type AssistantUpdate =
  | {
      content: string;
      revision: number;
      status: 'streaming';
      finishReason: null;
      errorCode: null;
      errorMessage: null;
    }
  | {
      content: string;
      revision: number;
      status: 'complete';
      finishReason: 'stop' | 'length';
      errorCode: null;
      errorMessage: null;
    }
  | {
      content: string;
      revision: number;
      status: 'cancelled';
      finishReason: 'cancelled';
      errorCode: null;
      errorMessage: null;
    }
  | {
      content: string;
      revision: number;
      status: 'error';
      finishReason: null;
      errorCode: PersistedErrorCode;
      errorMessage: string;
    };

class DuplicateRequestError extends Error {}

/**
 * Express 4 does not forward rejected async handlers to the error middleware.
 * Keep route bodies readable while making every database failure land in the
 * app's normal JSON 500 path.
 */
function asyncRoute(handler: (req: Request, res: Response) => Promise<unknown>): RequestHandler {
  return (req, res, next) => {
    void handler(req, res).catch(next);
  };
}

conversationsRouter.get(
  '/conversations',
  asyncRoute(async (req, res) => {
    const db = getDb();
    if (!db) return res.status(503).json({ ok: false, error: 'Database not configured' });

    const userId = await resolveUserId(req);
    if (!userId) return res.status(401).json({ ok: false, error: 'Not signed in' });

    const page = parseConversationPage(req.query.limit, req.query.cursor);
    if (!page.ok) return res.status(400).json({ ok: false, error: page.error });

    const cursorFilter = page.cursor
      ? or(
          lt(conversation.updatedAt, page.cursor.updatedAt),
          and(
            eq(conversation.updatedAt, page.cursor.updatedAt),
            lt(conversation.id, page.cursor.id),
          ),
        )
      : undefined;
    // Archived conversations stay out of the sidebar; their messages remain
    // reachable by direct id until deleted.
    const rows = await db
      .select(conversationSelection)
      .from(conversation)
      .leftJoin(device, and(eq(conversation.deviceId, device.id), eq(device.userId, userId)))
      .where(and(eq(conversation.userId, userId), isNull(conversation.archivedAt), cursorFilter))
      .orderBy(desc(conversation.updatedAt), desc(conversation.id))
      .limit(page.limit + 1);

    const hasMore = rows.length > page.limit;
    const pageRows = rows.slice(0, page.limit);
    const last = pageRows.at(-1);
    return res.json({
      ok: true,
      conversations: pageRows.map(serializeConversation),
      nextCursor: hasMore && last ? encodeConversationCursor(last) : null,
    });
  }),
);

conversationsRouter.post(
  '/conversations',
  asyncRoute(async (req, res) => {
    const db = getDb();
    if (!db) return res.status(503).json({ ok: false, error: 'Database not configured' });

    const userId = await resolveUserId(req);
    if (!userId) return res.status(401).json({ ok: false, error: 'Not signed in' });

    const parsed = parseConversationInput(req.body);
    if (!parsed.ok) return res.status(400).json({ ok: false, error: parsed.error });

    const existing = await findRequest(db, userId, parsed.value.requestId);
    if (existing) {
      const detail = await loadConversation(db, userId, existing.conversationId);
      if (!detail) return res.status(404).json({ ok: false, error: 'Not found' });
      return res.json({ ok: true, created: false, conversation: detail });
    }

    let conversationId: string | null;
    try {
      conversationId = await db.transaction(async (tx) => {
        // Ownership and revocation are part of the SQL predicate. A caller
        // cannot distinguish another account's device from a missing one.
        const [ownedDevice] = await tx
          .select({ id: device.id })
          .from(device)
          .where(
            and(
              eq(device.id, parsed.value.deviceId),
              eq(device.userId, userId),
              isNull(device.revokedAt),
            ),
          )
          .limit(1);

        if (!ownedDevice) return null;

        const now = new Date();
        const id = randomUUID();
        await tx.insert(conversation).values({
          id,
          userId,
          deviceId: ownedDevice.id,
          model: parsed.value.model,
          title: titleFromMessage(parsed.value.content),
          nextSequence: 2,
          createdAt: now,
          updatedAt: now,
        });

        const inserted = await tx
          .insert(message)
          .values(buildTurnRows(id, parsed.value, parsed.value, 0, now))
          .onConflictDoNothing({ target: message.requestId })
          .returning({ id: message.id });

        // A concurrent retry with the same request id inserted first. Throwing
        // rolls back this conversation and its user message as one unit.
        if (inserted.length !== 2) throw new DuplicateRequestError();
        return id;
      });
    } catch (cause) {
      if (!(cause instanceof DuplicateRequestError)) throw cause;
      const raced = await findRequest(db, userId, parsed.value.requestId);
      if (!raced) {
        return res.status(409).json({ ok: false, error: 'That request id is already in use' });
      }
      const detail = await loadConversation(db, userId, raced.conversationId);
      if (!detail) return res.status(404).json({ ok: false, error: 'Not found' });
      return res.json({ ok: true, created: false, conversation: detail });
    }

    if (!conversationId) return res.status(404).json({ ok: false, error: 'Device not found' });

    const detail = await loadConversation(db, userId, conversationId);
    if (!detail) return res.status(404).json({ ok: false, error: 'Not found' });
    return res.status(201).json({ ok: true, created: true, conversation: detail });
  }),
);

conversationsRouter.get(
  '/conversations/:id',
  asyncRoute(async (req, res) => {
    const db = getDb();
    if (!db) return res.status(503).json({ ok: false, error: 'Database not configured' });

    const userId = await resolveUserId(req);
    if (!userId) return res.status(401).json({ ok: false, error: 'Not signed in' });

    const detail = await loadConversation(db, userId, routeParam(req, 'id'));
    if (!detail) return res.status(404).json({ ok: false, error: 'Not found' });
    return res.json({ ok: true, conversation: detail });
  }),
);

conversationsRouter.post(
  '/conversations/:id/turns',
  asyncRoute(async (req, res) => {
    const db = getDb();
    if (!db) return res.status(503).json({ ok: false, error: 'Database not configured' });

    const userId = await resolveUserId(req);
    if (!userId) return res.status(401).json({ ok: false, error: 'Not signed in' });

    const conversationId = routeParam(req, 'id');
    const parsed = parseAppendTurnInput(req.body);
    if (!parsed.ok) return res.status(400).json({ ok: false, error: parsed.error });

    const existing = await findRequest(db, userId, parsed.value.requestId);
    if (existing) {
      if (existing.conversationId !== conversationId) {
        return res.status(409).json({ ok: false, error: 'That request id is already in use' });
      }
      const detail = await loadConversation(db, userId, conversationId);
      if (!detail) return res.status(404).json({ ok: false, error: 'Not found' });
      return res.json({ ok: true, created: false, conversation: detail });
    }

    let result: 'created' | 'not_found' | 'device_not_found';
    try {
      result = await db.transaction(async (tx) => {
        const now = new Date();
        const [current] = await tx
          .select({ deviceId: conversation.deviceId, model: conversation.model })
          .from(conversation)
          .where(and(eq(conversation.id, conversationId), eq(conversation.userId, userId)))
          .limit(1);
        if (!current) return 'not_found';

        const target = parsed.value.target ?? {
          deviceId: current.deviceId,
          model: current.model,
        };
        if (!target.deviceId) return 'device_not_found';

        const [ownedDevice] = await tx
          .select({ id: device.id })
          .from(device)
          .where(
            and(
              eq(device.id, target.deviceId),
              eq(device.userId, userId),
              isNull(device.revokedAt),
            ),
          )
          .limit(1);
        if (!ownedDevice) return 'device_not_found';

        const [claimed] = await tx
          .update(conversation)
          .set({
            nextSequence: sql`${conversation.nextSequence} + 2`,
            deviceId: ownedDevice.id,
            model: target.model,
            updatedAt: now,
          })
          .where(and(eq(conversation.id, conversationId), eq(conversation.userId, userId)))
          .returning({ nextSequence: conversation.nextSequence });

        if (!claimed) return 'not_found';
        const firstSequence = claimed.nextSequence - 2;

        const inserted = await tx
          .insert(message)
          .values(
            buildTurnRows(
              conversationId,
              parsed.value,
              { deviceId: ownedDevice.id, model: target.model },
              firstSequence,
              now,
            ),
          )
          .onConflictDoNothing({ target: message.requestId })
          .returning({ id: message.id });

        if (inserted.length !== 2) throw new DuplicateRequestError();
        return 'created';
      });
    } catch (cause) {
      if (!(cause instanceof DuplicateRequestError)) throw cause;
      const raced = await findRequest(db, userId, parsed.value.requestId);
      if (!raced || raced.conversationId !== conversationId) {
        return res.status(409).json({ ok: false, error: 'That request id is already in use' });
      }
      const detail = await loadConversation(db, userId, conversationId);
      if (!detail) return res.status(404).json({ ok: false, error: 'Not found' });
      return res.json({ ok: true, created: false, conversation: detail });
    }

    if (result === 'not_found') {
      return res.status(404).json({ ok: false, error: 'Not found' });
    }
    if (result === 'device_not_found') {
      return res.status(404).json({ ok: false, error: 'Device not found' });
    }

    const detail = await loadConversation(db, userId, conversationId);
    if (!detail) return res.status(404).json({ ok: false, error: 'Not found' });
    return res.status(201).json({ ok: true, created: true, conversation: detail });
  }),
);

conversationsRouter.patch(
  '/conversations/:conversationId/messages/:messageId',
  asyncRoute(async (req, res) => {
    const db = getDb();
    if (!db) return res.status(503).json({ ok: false, error: 'Database not configured' });

    const userId = await resolveUserId(req);
    if (!userId) return res.status(401).json({ ok: false, error: 'Not signed in' });

    const conversationId = routeParam(req, 'conversationId');
    const messageId = routeParam(req, 'messageId');
    const parsed = parseAssistantUpdate(req.body);
    if (!parsed.ok) return res.status(400).json({ ok: false, error: parsed.error });

    // Orthogonal to the status union: any update may carry the turn's part
    // list. Omitted means "unchanged" — a plain-chat save must not blank an
    // agent turn's history.
    const parts = storedPartsSchema.optional().safeParse((req.body as { parts?: unknown })?.parts);
    if (!parts.success) return res.status(400).json({ ok: false, error: 'Invalid parts' });

    const ownedConversationIds = db
      .select({ id: conversation.id })
      .from(conversation)
      .where(eq(conversation.userId, userId));

    const [updated] = await db
      .update(message)
      .set({
        content: parsed.value.content,
        revision: parsed.value.revision,
        status: parsed.value.status,
        finishReason: parsed.value.finishReason,
        errorCode: parsed.value.errorCode,
        errorMessage: parsed.value.errorMessage,
        ...(parts.data !== undefined ? { parts: parts.data } : {}),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(message.id, messageId),
          eq(message.conversationId, conversationId),
          eq(message.role, 'assistant'),
          eq(message.status, 'streaming'),
          lt(message.revision, parsed.value.revision),
          inArray(message.conversationId, ownedConversationIds),
        ),
      )
      .returning();

    if (updated) {
      return res.json({ ok: true, applied: true, message: serializeMessage(updated) });
    }

    // A lower revision or a write after the terminal state is an idempotent
    // no-op, not an error. Still apply the same ownership predicate.
    const [current] = await db
      .select()
      .from(message)
      .where(
        and(
          eq(message.id, messageId),
          eq(message.conversationId, conversationId),
          eq(message.role, 'assistant'),
          inArray(message.conversationId, ownedConversationIds),
        ),
      )
      .limit(1);

    if (!current) return res.status(404).json({ ok: false, error: 'Not found' });
    return res.json({ ok: true, applied: false, message: serializeMessage(current) });
  }),
);

conversationsRouter.patch(
  '/conversations/:id',
  asyncRoute(async (req, res) => {
    const db = getDb();
    if (!db) return res.status(503).json({ ok: false, error: 'Database not configured' });

    const userId = await resolveUserId(req);
    if (!userId) return res.status(401).json({ ok: false, error: 'Not signed in' });

    const id = routeParam(req, 'id');
    const parsed = parseConversationPatch(req.body);
    if (!parsed.ok) return res.status(400).json({ ok: false, error: parsed.error });

    const [updated] = await db
      .update(conversation)
      .set(parsed.value)
      .where(and(eq(conversation.id, id), eq(conversation.userId, userId)))
      .returning({ id: conversation.id });

    if (!updated) return res.status(404).json({ ok: false, error: 'Not found' });
    return res.json({ ok: true });
  }),
);

conversationsRouter.delete(
  '/conversations/:id',
  asyncRoute(async (req, res) => {
    const db = getDb();
    if (!db) return res.status(503).json({ ok: false, error: 'Database not configured' });

    const userId = await resolveUserId(req);
    if (!userId) return res.status(401).json({ ok: false, error: 'Not signed in' });

    const id = routeParam(req, 'id');
    const deleted = await db
      .delete(conversation)
      .where(and(eq(conversation.id, id), eq(conversation.userId, userId)))
      .returning({ id: conversation.id });

    if (deleted.length === 0) return res.status(404).json({ ok: false, error: 'Not found' });
    return res.json({ ok: true });
  }),
);

const conversationSelection = {
  id: conversation.id,
  title: conversation.title,
  model: conversation.model,
  // Select the joined id, not the raw foreign key: if inconsistent data ever
  // points at another account, no device metadata or identifier can leak.
  deviceId: device.id,
  pinned: conversation.pinned,
  compactedThroughSequence: conversation.compactedThroughSequence,
  compactionSummary: conversation.compactionSummary,
  createdAt: conversation.createdAt,
  updatedAt: conversation.updatedAt,
  deviceName: device.name,
  deviceOnline: device.online,
  deviceRevokedAt: device.revokedAt,
};

async function loadConversation(db: Database, userId: string, id: string) {
  const [row] = await db
    .select(conversationSelection)
    .from(conversation)
    .leftJoin(device, and(eq(conversation.deviceId, device.id), eq(device.userId, userId)))
    .where(and(eq(conversation.id, id), eq(conversation.userId, userId)))
    .limit(1);

  if (!row) return null;
  const messages = await db
    .select()
    .from(message)
    .where(eq(message.conversationId, id))
    .orderBy(asc(message.sequence));

  return {
    ...serializeConversation(row),
    messages: messages.map(serializeMessage),
  };
}

async function findRequest(db: Database, userId: string, requestId: string) {
  const [row] = await db
    .select({ conversationId: conversation.id })
    .from(message)
    .innerJoin(conversation, eq(message.conversationId, conversation.id))
    .where(and(eq(message.requestId, requestId), eq(conversation.userId, userId)))
    .limit(1);
  return row;
}

function serializeConversation(row: JoinedConversation) {
  return {
    id: row.id,
    title: row.title,
    model: row.model,
    pinned: row.pinned,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    // Both, always: the browser needs the summary *and* the watermark to know
    // what it may stop sending, and a watermark without its summary would drop
    // messages with nothing standing in for them.
    compactedThroughSequence: row.compactedThroughSequence,
    compactionSummary: row.compactionSummary,
    device:
      row.deviceId === null
        ? null
        : {
            id: row.deviceId,
            name: row.deviceName,
            online: row.deviceOnline ?? false,
            available: row.deviceRevokedAt === null,
          },
  };
}

function serializeMessage(row: typeof message.$inferSelect) {
  return {
    id: row.id,
    deviceId: row.deviceId,
    model: row.model,
    role: row.role,
    content: row.content,
    status: row.status,
    requestId: row.requestId,
    finishReason: row.finishReason,
    errorCode: row.errorCode,
    errorMessage: row.errorMessage,
    sequence: row.sequence,
    revision: row.revision,
    // Written only by this route from schema-validated input; the assertion
    // narrows our own data.
    parts: (row.parts as StoredParts | null) ?? [],
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function buildTurnRows(
  conversationId: string,
  turn: TurnInput,
  target: TurnTarget,
  firstSequence: number,
  now: Date,
): (typeof message.$inferInsert)[] {
  return [
    {
      id: randomUUID(),
      conversationId,
      role: 'user',
      content: turn.content,
      status: 'complete',
      sequence: firstSequence,
      revision: 0,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: randomUUID(),
      conversationId,
      deviceId: target.deviceId,
      model: target.model,
      role: 'assistant',
      content: '',
      status: 'streaming',
      requestId: turn.requestId,
      sequence: firstSequence + 1,
      revision: 0,
      createdAt: now,
      updatedAt: now,
    },
  ];
}

function parseConversationInput(
  input: unknown,
):
  | { ok: true; value: TurnInput & { deviceId: string; model: string } }
  | { ok: false; error: string } {
  const turn = parseTurnInput(input);
  if (!turn.ok) return turn;

  const target = parseTurnTarget(input, true);
  if (!target.ok) return target;
  return { ok: true, value: { ...turn.value, ...target.value } };
}

function parseConversationPage(
  limitInput: unknown,
  cursorInput: unknown,
):
  | { ok: true; limit: number; cursor: { updatedAt: Date; id: string } | null }
  | { ok: false; error: string } {
  const limit =
    limitInput === undefined
      ? 50
      : typeof limitInput === 'string' && /^\d+$/.test(limitInput)
        ? Number(limitInput)
        : Number.NaN;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    return { ok: false, error: 'limit must be an integer from 1 to 100' };
  }

  if (cursorInput === undefined) return { ok: true, limit, cursor: null };
  if (typeof cursorInput !== 'string' || cursorInput.length > 512) {
    return { ok: false, error: 'Invalid conversation cursor' };
  }

  try {
    const decoded = JSON.parse(Buffer.from(cursorInput, 'base64url').toString('utf8')) as unknown;
    const updatedAt = valueFromObject(decoded, 'updatedAt');
    const id = valueFromObject(decoded, 'id');
    const date = typeof updatedAt === 'string' ? new Date(updatedAt) : null;
    if (!date || Number.isNaN(date.getTime()) || typeof id !== 'string' || id === '') {
      return { ok: false, error: 'Invalid conversation cursor' };
    }
    return { ok: true, limit, cursor: { updatedAt: date, id } };
  } catch {
    return { ok: false, error: 'Invalid conversation cursor' };
  }
}

function encodeConversationCursor(row: JoinedConversation): string {
  return Buffer.from(
    JSON.stringify({ updatedAt: row.updatedAt.toISOString(), id: row.id }),
    'utf8',
  ).toString('base64url');
}

function parseTurnInput(
  input: unknown,
): { ok: true; value: TurnInput } | { ok: false; error: string } {
  const content = valueFromObject(input, 'content');
  if (
    typeof content !== 'string' ||
    content.trim() === '' ||
    content.length > MAX_USER_MESSAGE_CHARS
  ) {
    return {
      ok: false,
      error: `A message of 1–${MAX_USER_MESSAGE_CHARS} characters is required`,
    };
  }

  const requestId = valueFromObject(input, 'requestId');
  if (typeof requestId !== 'string' || !UUID_PATTERN.test(requestId)) {
    return { ok: false, error: 'A valid request id is required' };
  }

  return { ok: true, value: { content: content.trim(), requestId } };
}

function parseAppendTurnInput(
  input: unknown,
): { ok: true; value: TurnInput & { target: TurnTarget | null } } | { ok: false; error: string } {
  const turn = parseTurnInput(input);
  if (!turn.ok) return turn;
  const target = parseTurnTarget(input, false);
  if (!target.ok) return target;
  return { ok: true, value: { ...turn.value, target: target.value } };
}

function parseTurnTarget(
  input: unknown,
  required: true,
): { ok: true; value: TurnTarget } | { ok: false; error: string };
function parseTurnTarget(
  input: unknown,
  required: false,
): { ok: true; value: TurnTarget | null } | { ok: false; error: string };
function parseTurnTarget(
  input: unknown,
  required: boolean,
): { ok: true; value: TurnTarget | null } | { ok: false; error: string } {
  const deviceId = valueFromObject(input, 'deviceId');
  const model = valueFromObject(input, 'model');
  if (!required && deviceId === undefined && model === undefined) {
    return { ok: true, value: null };
  }
  if (typeof deviceId !== 'string' || !UUID_PATTERN.test(deviceId)) {
    return { ok: false, error: 'A valid device id is required' };
  }
  if (typeof model !== 'string' || model.trim() === '' || model.trim().length > MAX_MODEL_CHARS) {
    return { ok: false, error: `A model of 1–${MAX_MODEL_CHARS} characters is required` };
  }
  return { ok: true, value: { deviceId, model: model.trim() } };
}

function parseAssistantUpdate(
  input: unknown,
): { ok: true; value: AssistantUpdate } | { ok: false; error: string } {
  const content = valueFromObject(input, 'content');
  if (typeof content !== 'string' || content.length > MAX_ASSISTANT_MESSAGE_CHARS) {
    return {
      ok: false,
      error: `Assistant content must be at most ${MAX_ASSISTANT_MESSAGE_CHARS} characters`,
    };
  }

  const revision = valueFromObject(input, 'revision');
  if (!Number.isSafeInteger(revision) || (revision as number) < 1) {
    return { ok: false, error: 'A positive integer revision is required' };
  }

  const status = valueFromObject(input, 'status');
  if (status === 'streaming') {
    return {
      ok: true,
      value: {
        content,
        revision: revision as number,
        status,
        finishReason: null,
        errorCode: null,
        errorMessage: null,
      },
    };
  }

  if (status === 'complete') {
    const finishReason = valueFromObject(input, 'finishReason');
    if (finishReason !== 'stop' && finishReason !== 'length') {
      return { ok: false, error: 'A completed message needs a valid finish reason' };
    }
    return {
      ok: true,
      value: {
        content,
        revision: revision as number,
        status,
        finishReason,
        errorCode: null,
        errorMessage: null,
      },
    };
  }

  if (status === 'cancelled') {
    return {
      ok: true,
      value: {
        content,
        revision: revision as number,
        status,
        finishReason: 'cancelled',
        errorCode: null,
        errorMessage: null,
      },
    };
  }

  if (status === 'error') {
    const parsedCode = wireErrorCodeSchema.safeParse(valueFromObject(input, 'errorCode'));
    const errorMessage = valueFromObject(input, 'errorMessage');
    if (
      !parsedCode.success ||
      typeof errorMessage !== 'string' ||
      errorMessage.trim() === '' ||
      errorMessage.length > MAX_ERROR_MESSAGE_CHARS
    ) {
      return { ok: false, error: 'An error status needs a valid code and message' };
    }
    return {
      ok: true,
      value: {
        content,
        revision: revision as number,
        status,
        finishReason: null,
        errorCode: parsedCode.data,
        errorMessage: errorMessage.trim(),
      },
    };
  }

  return { ok: false, error: 'Invalid message status' };
}

/**
 * The sidebar's metadata verbs — rename, pin, archive — share one PATCH.
 * `updatedAt` moves only on rename: pinning or archiving must not promote a
 * conversation to the top of the recency-ordered list.
 */
function parseConversationPatch(
  input: unknown,
): { ok: true; value: Partial<typeof conversation.$inferInsert> } | { ok: false; error: string } {
  const title = valueFromObject(input, 'title');
  const pinned = valueFromObject(input, 'pinned');
  const archived = valueFromObject(input, 'archived');
  const compactedThrough = valueFromObject(input, 'compactedThroughSequence');
  const compactionSummary = valueFromObject(input, 'compactionSummary');

  const patch: Partial<typeof conversation.$inferInsert> = {};
  if (title !== undefined) {
    if (typeof title !== 'string' || title.trim() === '' || title.trim().length > MAX_TITLE_CHARS) {
      return { ok: false, error: `A title of 1–${MAX_TITLE_CHARS} characters is required` };
    }
    patch.title = title.trim();
    patch.updatedAt = new Date();
  }
  if (pinned !== undefined) {
    if (typeof pinned !== 'boolean') {
      return { ok: false, error: 'pinned must be a boolean' };
    }
    patch.pinned = pinned;
  }
  if (archived !== undefined) {
    if (typeof archived !== 'boolean') {
      return { ok: false, error: 'archived must be a boolean' };
    }
    patch.archivedAt = archived ? new Date() : null;
  }

  if (compactedThrough !== undefined) {
    if (
      typeof compactedThrough !== 'number' ||
      !Number.isInteger(compactedThrough) ||
      compactedThrough < 0
    ) {
      return { ok: false, error: 'compactedThroughSequence must be a non-negative integer' };
    }
    // A watermark: `greatest` in SQL rather than a plain assignment, so a
    // late-arriving write from an earlier compaction cannot uncover messages
    // a later one already folded.
    patch.compactedThroughSequence = sql`greatest(
      coalesce(${conversation.compactedThroughSequence}, -1),
      ${compactedThrough}
    )` as unknown as number;
  }
  if (compactionSummary !== undefined) {
    if (typeof compactionSummary !== 'string' || compactionSummary.trim() === '') {
      return { ok: false, error: 'compactionSummary must be a non-empty string' };
    }
    patch.compactionSummary = compactionSummary;
  }

  if (Object.keys(patch).length === 0) {
    return {
      ok: false,
      error:
        'Provide at least one of title, pinned, archived, compactedThroughSequence, compactionSummary',
    };
  }
  return { ok: true, value: patch };
}

function titleFromMessage(content: string): string {
  const oneLine = content.replace(/\s+/g, ' ').trim();
  if (oneLine.length <= 72) return oneLine;
  return `${oneLine.slice(0, 71).trimEnd()}…`;
}

function valueFromObject(input: unknown, key: string): unknown {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return undefined;
  return (input as Record<string, unknown>)[key];
}

function routeParam(req: Request, key: string): string {
  return req.params[key] ?? '';
}
