import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { makeSignature } from 'better-auth/crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  conversation,
  createDatabase,
  createPool,
  device,
  message,
  migrateToLatest,
  session,
  user,
  type Database,
  type DbPool,
} from '@hearthscale/db';
import { eq } from 'drizzle-orm';

const DATABASE_URL =
  process.env.DATABASE_URL ?? 'postgres://postgres:postgres@127.0.0.1:5433/hearthscale';

process.env.DATABASE_URL = DATABASE_URL;
process.env.INTERNAL_API_SECRET = 'test-internal-secret-0123456789';
process.env.BROKER_URL = 'http://127.0.0.1:9';
process.env.PUBLIC_URL = 'http://localhost:5173';
process.env.BETTER_AUTH_SECRET = 'test-better-auth-secret-0123456789abcdef';
process.env.GOOGLE_CLIENT_ID = 'google-client-id.apps.googleusercontent.com';
process.env.GOOGLE_CLIENT_SECRET = 'google-client-secret';

const { createApp } = await import('../src/app.js');

const SESSION_TOKEN_1 = 'session-token-conversations-1';
const SESSION_TOKEN_2 = 'session-token-conversations-2';
const COOKIE_1 = await signedCookie(SESSION_TOKEN_1);
const COOKIE_2 = await signedCookie(SESSION_TOKEN_2);

interface MessageView {
  id: string;
  deviceId: string | null;
  model: string | null;
  role: 'system' | 'user' | 'assistant';
  content: string;
  status: 'streaming' | 'complete' | 'cancelled' | 'error';
  requestId: string | null;
  finishReason: 'stop' | 'length' | 'cancelled' | null;
  errorCode: string | null;
  errorMessage: string | null;
  sequence: number;
  revision: number;
}

interface ConversationView {
  id: string;
  title: string;
  model: string;
  device: {
    id: string;
    name: string | null;
    online: boolean;
    available: boolean;
  } | null;
  messages: MessageView[];
}

interface ConversationResponse {
  ok: true;
  created: boolean;
  conversation: ConversationView;
}

describe('conversation persistence routes', () => {
  let pool: DbPool;
  let db: Database;
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    pool = createPool({ connectionString: DATABASE_URL, max: 4 });
    try {
      await pool.query('select 1');
    } catch (cause) {
      throw new Error(
        `cannot reach Postgres at ${DATABASE_URL}. Start one with: docker compose up -d postgres`,
        { cause },
      );
    }
    db = createDatabase(pool);
    await migrateToLatest(db);

    server = createApp().listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }, 60_000);

  afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
    const { closeDb } = await import('../src/db/client.js');
    await closeDb();
    await pool.end();
  });

  beforeEach(async () => {
    await pool.query(
      'truncate table hearthscale."user", hearthscale.device, hearthscale.pairing_code, hearthscale.session restart identity cascade',
    );
    await db.insert(user).values([
      { id: 'user-1', name: 'One', email: `${randomUUID()}@test.test` },
      { id: 'user-2', name: 'Two', email: `${randomUUID()}@test.test` },
    ]);
    await db.insert(session).values([
      {
        id: 'session-1',
        token: SESSION_TOKEN_1,
        userId: 'user-1',
        expiresAt: new Date(Date.now() + 3_600_000),
      },
      {
        id: 'session-2',
        token: SESSION_TOKEN_2,
        userId: 'user-2',
        expiresAt: new Date(Date.now() + 3_600_000),
      },
    ]);
  });

  it('requires a valid session for conversation data', async () => {
    const response = await fetch(`${baseUrl}/api/conversations`);
    expect(response.status).toBe(401);
  });

  it('creates the first turn atomically with a streaming assistant placeholder', async () => {
    const deviceId = await addDevice(db, 'user-1', { name: 'Studio' });
    const requestId = randomUUID();

    const response = await createConversation(deviceId, requestId, {
      content: '  Explain\n  local inference  ',
    });
    expect(response.status).toBe(201);
    const body = (await response.json()) as ConversationResponse;

    expect(body).toMatchObject({
      ok: true,
      created: true,
      conversation: {
        title: 'Explain local inference',
        model: 'qwen3-8b',
        device: { id: deviceId, name: 'Studio', online: true, available: true },
        messages: [
          {
            role: 'user',
            deviceId: null,
            model: null,
            content: 'Explain\n  local inference',
            status: 'complete',
            requestId: null,
            sequence: 0,
            revision: 0,
          },
          {
            role: 'assistant',
            deviceId,
            model: 'qwen3-8b',
            content: '',
            status: 'streaming',
            requestId,
            sequence: 1,
            revision: 0,
          },
        ],
      },
    });

    const [stored] = await db.select().from(conversation);
    expect(stored?.nextSequence).toBe(2);
    expect(await db.select().from(message)).toHaveLength(2);
  });

  it('treats another account, revoked, and missing devices identically', async () => {
    const theirs = await addDevice(db, 'user-2');
    const revoked = await addDevice(db, 'user-1', { revoked: true });

    for (const deviceId of [theirs, revoked, randomUUID()]) {
      const response = await createConversation(deviceId, randomUUID());
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ ok: false, error: 'Device not found' });
    }
    expect(await db.select().from(conversation)).toHaveLength(0);
    expect(await db.select().from(message)).toHaveLength(0);
  });

  it('validates device, model, content, and request ids before writing', async () => {
    const deviceId = await addDevice(db, 'user-1');
    const cases = [
      { deviceId: 'not-a-uuid', model: 'qwen3-8b', content: 'Hi', requestId: randomUUID() },
      { deviceId, model: ' ', content: 'Hi', requestId: randomUUID() },
      { deviceId, model: 'qwen3-8b', content: ' ', requestId: randomUUID() },
      { deviceId, model: 'qwen3-8b', content: 'Hi', requestId: 'not-a-uuid' },
      { deviceId, model: 'qwen3-8b', content: 'x'.repeat(32_001), requestId: randomUUID() },
    ];

    for (const body of cases) {
      const response = await post('/api/conversations', body);
      expect(response.status).toBe(400);
    }
    expect(await db.select().from(conversation)).toHaveLength(0);
  });

  it('returns JSON client errors for malformed and oversized bodies', async () => {
    const malformed = await fetch(`${baseUrl}/api/conversations`, {
      method: 'POST',
      headers: { cookie: COOKIE_1, 'content-type': 'application/json' },
      body: '{"content":',
    });
    expect(malformed.status).toBe(400);
    expect(await malformed.json()).toEqual({ ok: false, error: 'Invalid request body' });

    const oversized = await fetch(`${baseUrl}/api/conversations`, {
      method: 'POST',
      headers: { cookie: COOKIE_1, 'content-type': 'application/json' },
      body: JSON.stringify({ content: 'x'.repeat(1_050_000) }),
    });
    expect(oversized.status).toBe(413);
    expect(await oversized.json()).toEqual({ ok: false, error: 'Request body too large' });
  });

  it('makes creation idempotent by broker request id', async () => {
    const deviceId = await addDevice(db, 'user-1');
    const requestId = randomUUID();

    const first = (await (
      await createConversation(deviceId, requestId)
    ).json()) as ConversationResponse;
    const retryResponse = await createConversation(deviceId, requestId);
    const retry = (await retryResponse.json()) as ConversationResponse;

    expect(retryResponse.status).toBe(200);
    expect(retry.created).toBe(false);
    expect(retry.conversation.id).toBe(first.conversation.id);
    expect(await db.select().from(conversation)).toHaveLength(1);
    expect(await db.select().from(message)).toHaveLength(2);
  });

  it('lists only the caller conversations in most-recent order', async () => {
    const mine = await addDevice(db, 'user-1', { name: 'Mine' });
    const theirs = await addDevice(db, 'user-2', { name: 'Theirs' });

    const older = (await (
      await createConversation(mine, randomUUID(), { content: 'Older' })
    ).json()) as ConversationResponse;
    const newer = (await (
      await createConversation(mine, randomUUID(), { content: 'Newer' })
    ).json()) as ConversationResponse;
    await createConversation(theirs, randomUUID(), { content: 'Secret', cookie: COOKIE_2 });

    await db
      .update(conversation)
      .set({ updatedAt: new Date('2026-01-01T00:00:00Z') })
      .where(eq(conversation.id, older.conversation.id));
    await db
      .update(conversation)
      .set({ updatedAt: new Date('2026-01-02T00:00:00Z') })
      .where(eq(conversation.id, newer.conversation.id));

    const response = await fetch(`${baseUrl}/api/conversations`, {
      headers: { cookie: COOKIE_1 },
    });
    const text = await response.text();
    const body = JSON.parse(text) as { conversations: { id: string }[] };

    expect(response.status).toBe(200);
    expect(body.conversations.map((item) => item.id)).toEqual([
      newer.conversation.id,
      older.conversation.id,
    ]);
    expect(text).not.toContain('Secret');
    expect(text).not.toContain('tokenHash');
    expect(text).not.toContain('nextSequence');
  });

  it('paginates the conversation list with a stable keyset cursor', async () => {
    const deviceId = await addDevice(db, 'user-1');
    const ids: string[] = [];
    for (const content of ['Oldest', 'Middle', 'Newest']) {
      const created = (await (
        await createConversation(deviceId, randomUUID(), { content })
      ).json()) as ConversationResponse;
      ids.push(created.conversation.id);
    }
    for (const [index, id] of ids.entries()) {
      await db
        .update(conversation)
        .set({ updatedAt: new Date(`2026-01-0${index + 1}T00:00:00Z`) })
        .where(eq(conversation.id, id));
    }

    const firstResponse = await fetch(`${baseUrl}/api/conversations?limit=2`, {
      headers: { cookie: COOKIE_1 },
    });
    const first = (await firstResponse.json()) as {
      conversations: { id: string }[];
      nextCursor: string | null;
    };
    expect(first.conversations.map((item) => item.id)).toEqual([ids[2], ids[1]]);
    expect(first.nextCursor).toEqual(expect.any(String));

    const secondResponse = await fetch(
      `${baseUrl}/api/conversations?limit=2&cursor=${encodeURIComponent(first.nextCursor!)}`,
      { headers: { cookie: COOKIE_1 } },
    );
    const second = (await secondResponse.json()) as {
      conversations: { id: string }[];
      nextCursor: string | null;
    };
    expect(second.conversations.map((item) => item.id)).toEqual([ids[0]]);
    expect(second.nextCursor).toBeNull();

    expect(
      (
        await fetch(`${baseUrl}/api/conversations?limit=101`, {
          headers: { cookie: COOKIE_1 },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await fetch(`${baseUrl}/api/conversations?cursor=not-base64-json`, {
          headers: { cookie: COOKIE_1 },
        })
      ).status,
    ).toBe(400);
  });

  it('returns another account conversation as 404', async () => {
    const theirs = await addDevice(db, 'user-2');
    const created = (await (
      await createConversation(theirs, randomUUID(), { cookie: COOKIE_2 })
    ).json()) as ConversationResponse;

    const response = await fetch(`${baseUrl}/api/conversations/${created.conversation.id}`, {
      headers: { cookie: COOKIE_1 },
    });
    expect(response.status).toBe(404);
  });

  it('appends turns with gapless sequence numbers', async () => {
    const deviceId = await addDevice(db, 'user-1');
    const created = (await (
      await createConversation(deviceId, randomUUID())
    ).json()) as ConversationResponse;

    const response = await post(`/api/conversations/${created.conversation.id}/turns`, {
      content: 'Second question',
      requestId: randomUUID(),
    });
    expect(response.status).toBe(201);
    const body = (await response.json()) as ConversationResponse;

    expect(body.conversation.messages.map((item) => item.sequence)).toEqual([0, 1, 2, 3]);
    expect(body.conversation.messages.map((item) => item.role)).toEqual([
      'user',
      'assistant',
      'user',
      'assistant',
    ]);
    const [stored] = await db
      .select()
      .from(conversation)
      .where(eq(conversation.id, created.conversation.id));
    expect(stored?.nextSequence).toBe(4);
  });

  it('records the actual target per turn and updates the conversation default', async () => {
    const firstDevice = await addDevice(db, 'user-1', { name: 'First' });
    const secondDevice = await addDevice(db, 'user-1', { name: 'Second' });
    const foreignDevice = await addDevice(db, 'user-2');
    const created = (await (
      await createConversation(firstDevice, randomUUID())
    ).json()) as ConversationResponse;
    const path = `/api/conversations/${created.conversation.id}/turns`;

    const foreign = await post(path, {
      content: 'Do not route this',
      requestId: randomUUID(),
      deviceId: foreignDevice,
      model: 'secret-model',
    });
    expect(foreign.status).toBe(404);

    const response = await post(path, {
      content: 'Use the other machine',
      requestId: randomUUID(),
      deviceId: secondDevice,
      model: 'llama-3.2-3b',
    });
    expect(response.status).toBe(201);
    const body = (await response.json()) as ConversationResponse;

    expect(body.conversation).toMatchObject({
      device: { id: secondDevice, name: 'Second' },
      model: 'llama-3.2-3b',
    });
    expect(body.conversation.messages[1]).toMatchObject({
      role: 'assistant',
      deviceId: firstDevice,
      model: 'qwen3-8b',
    });
    expect(body.conversation.messages[3]).toMatchObject({
      role: 'assistant',
      deviceId: secondDevice,
      model: 'llama-3.2-3b',
    });
  });

  it('does not append through a revoked conversation default', async () => {
    const deviceId = await addDevice(db, 'user-1');
    const created = (await (
      await createConversation(deviceId, randomUUID())
    ).json()) as ConversationResponse;
    await db.update(device).set({ revokedAt: new Date() }).where(eq(device.id, deviceId));

    const response = await post(`/api/conversations/${created.conversation.id}/turns`, {
      content: 'Should not persist',
      requestId: randomUUID(),
    });
    expect(response.status).toBe(404);
    expect(await db.select().from(message)).toHaveLength(2);
  });

  it('claims unique sequences when turns arrive concurrently', async () => {
    const deviceId = await addDevice(db, 'user-1');
    const created = (await (
      await createConversation(deviceId, randomUUID())
    ).json()) as ConversationResponse;

    const responses = await Promise.all([
      post(`/api/conversations/${created.conversation.id}/turns`, {
        content: 'Concurrent A',
        requestId: randomUUID(),
      }),
      post(`/api/conversations/${created.conversation.id}/turns`, {
        content: 'Concurrent B',
        requestId: randomUUID(),
      }),
    ]);
    expect(responses.map((response) => response.status)).toEqual([201, 201]);

    const detail = (await (
      await fetch(`${baseUrl}/api/conversations/${created.conversation.id}`, {
        headers: { cookie: COOKIE_1 },
      })
    ).json()) as { conversation: ConversationView };
    expect(detail.conversation.messages.map((item) => item.sequence)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('makes appended turns idempotent and rejects reuse across conversations', async () => {
    const deviceId = await addDevice(db, 'user-1');
    const first = (await (
      await createConversation(deviceId, randomUUID(), { content: 'First chat' })
    ).json()) as ConversationResponse;
    const second = (await (
      await createConversation(deviceId, randomUUID(), { content: 'Second chat' })
    ).json()) as ConversationResponse;
    const requestId = randomUUID();
    const path = `/api/conversations/${first.conversation.id}/turns`;

    expect((await post(path, { content: 'A turn', requestId })).status).toBe(201);
    const retry = await post(path, { content: 'A turn', requestId });
    expect(retry.status).toBe(200);
    expect(((await retry.json()) as ConversationResponse).created).toBe(false);

    const reused = await post(`/api/conversations/${second.conversation.id}/turns`, {
      content: 'Wrong chat',
      requestId,
    });
    expect(reused.status).toBe(409);
    expect(await db.select().from(message)).toHaveLength(6);
  });

  it('persists monotonic stream revisions and makes terminal state immutable', async () => {
    const { conversationId, assistantId } = await createChat();
    const path = `/api/conversations/${conversationId}/messages/${assistantId}`;

    expect((await patch(path, { content: 'Hel', revision: 1, status: 'streaming' })).status).toBe(
      200,
    );
    expect((await patch(path, { content: 'Hello', revision: 3, status: 'streaming' })).status).toBe(
      200,
    );

    const stale = await patch(path, { content: 'Hell', revision: 2, status: 'streaming' });
    expect(await stale.json()).toMatchObject({
      ok: true,
      applied: false,
      message: { content: 'Hello', revision: 3, status: 'streaming' },
    });

    const terminal = await patch(path, {
      content: 'Hello.',
      revision: 4,
      status: 'complete',
      finishReason: 'stop',
    });
    expect(await terminal.json()).toMatchObject({
      ok: true,
      applied: true,
      message: { content: 'Hello.', revision: 4, status: 'complete', finishReason: 'stop' },
    });

    const afterTerminal = await patch(path, {
      content: 'Should not land',
      revision: 5,
      status: 'streaming',
    });
    expect(await afterTerminal.json()).toMatchObject({
      ok: true,
      applied: false,
      message: { content: 'Hello.', revision: 4, status: 'complete' },
    });
  });

  it('persists protocol errors and validates terminal metadata', async () => {
    const { conversationId, assistantId } = await createChat();
    const path = `/api/conversations/${conversationId}/messages/${assistantId}`;

    expect(
      (
        await patch(path, {
          content: 'Partial',
          revision: 1,
          status: 'error',
          errorCode: 'NOT_A_WIRE_CODE',
          errorMessage: 'bad',
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await patch(path, {
          content: 'Partial',
          revision: 1,
          status: 'complete',
        })
      ).status,
    ).toBe(400);

    const response = await patch(path, {
      content: 'Partial',
      revision: 1,
      status: 'error',
      errorCode: 'MODEL_NOT_LOADED',
      errorMessage: 'The selected model is not loaded',
    });
    expect(await response.json()).toMatchObject({
      ok: true,
      applied: true,
      message: {
        status: 'error',
        errorCode: 'MODEL_NOT_LOADED',
        errorMessage: 'The selected model is not loaded',
      },
    });
  });

  it('enforces message lifecycle consistency in Postgres too', async () => {
    const { conversationId } = await createChat();

    let rejected: unknown;
    try {
      await db.insert(message).values({
        id: randomUUID(),
        conversationId,
        role: 'assistant',
        content: 'Invalid terminal row',
        status: 'complete',
        // An assistant row must have a request id and terminal finish reason.
        sequence: 2,
      });
    } catch (cause) {
      rejected = cause;
    }

    expect((rejected as { cause?: { constraint?: string } } | undefined)?.cause?.constraint).toBe(
      'message_state_consistent',
    );
  });

  it('cannot update another account or a user message', async () => {
    const mine = await createChat();
    const theirs = await createChat(COOKIE_2, 'user-2');
    const update = { content: 'Nope', revision: 1, status: 'streaming' };

    expect(
      (
        await patch(
          `/api/conversations/${theirs.conversationId}/messages/${theirs.assistantId}`,
          update,
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await patch(
          `/api/conversations/${mine.conversationId}/messages/${mine.userMessageId}`,
          update,
        )
      ).status,
    ).toBe(404);
  });

  it('renames and deletes only owned conversations, cascading messages', async () => {
    const mine = await createChat();
    const theirs = await createChat(COOKIE_2, 'user-2');

    const rename = await patch(`/api/conversations/${mine.conversationId}`, {
      title: '  Renamed chat  ',
    });
    expect(rename.status).toBe(200);
    expect(
      (await db.select().from(conversation).where(eq(conversation.id, mine.conversationId)))[0]
        ?.title,
    ).toBe('Renamed chat');

    expect(
      (
        await patch(`/api/conversations/${theirs.conversationId}`, {
          title: 'Stolen',
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await fetch(`${baseUrl}/api/conversations/${theirs.conversationId}`, {
          method: 'DELETE',
          headers: { cookie: COOKIE_1 },
        })
      ).status,
    ).toBe(404);

    const deleted = await fetch(`${baseUrl}/api/conversations/${mine.conversationId}`, {
      method: 'DELETE',
      headers: { cookie: COOKIE_1 },
    });
    expect(deleted.status).toBe(200);
    expect(
      await db.select().from(message).where(eq(message.conversationId, mine.conversationId)),
    ).toHaveLength(0);
  });

  it('pins and archives only owned conversations, keeping recency untouched', async () => {
    const mine = await createChat();
    const theirs = await createChat(COOKIE_2, 'user-2');

    const before = (
      await db.select().from(conversation).where(eq(conversation.id, mine.conversationId))
    )[0];

    expect(
      (await patch(`/api/conversations/${mine.conversationId}`, { pinned: true })).status,
    ).toBe(200);
    const pinnedRow = (
      await db.select().from(conversation).where(eq(conversation.id, mine.conversationId))
    )[0];
    expect(pinnedRow?.pinned).toBe(true);
    // Pinning is a marker, not activity: the list must not reorder.
    expect(pinnedRow?.updatedAt.getTime()).toBe(before?.updatedAt.getTime());

    const listed = (await (
      await fetch(`${baseUrl}/api/conversations`, { headers: { cookie: COOKIE_1 } })
    ).json()) as { conversations: { id: string; pinned: boolean }[] };
    expect(listed.conversations.find(({ id }) => id === mine.conversationId)?.pinned).toBe(true);

    expect(
      (await patch(`/api/conversations/${mine.conversationId}`, { archived: true })).status,
    ).toBe(200);
    const afterArchive = (await (
      await fetch(`${baseUrl}/api/conversations`, { headers: { cookie: COOKIE_1 } })
    ).json()) as { conversations: { id: string }[] };
    expect(afterArchive.conversations.find(({ id }) => id === mine.conversationId)).toBeUndefined();

    // Archived conversations stay readable by id, and un-archive restores them.
    expect(
      (
        await fetch(`${baseUrl}/api/conversations/${mine.conversationId}`, {
          headers: { cookie: COOKIE_1 },
        })
      ).status,
    ).toBe(200);
    expect(
      (await patch(`/api/conversations/${mine.conversationId}`, { archived: false })).status,
    ).toBe(200);
    const restored = (await (
      await fetch(`${baseUrl}/api/conversations`, { headers: { cookie: COOKIE_1 } })
    ).json()) as { conversations: { id: string }[] };
    expect(restored.conversations.find(({ id }) => id === mine.conversationId)).toBeDefined();

    expect(
      (await patch(`/api/conversations/${theirs.conversationId}`, { pinned: true })).status,
    ).toBe(404);
    expect((await patch(`/api/conversations/${mine.conversationId}`, {})).status).toBe(400);
    expect(
      (await patch(`/api/conversations/${mine.conversationId}`, { pinned: 'yes' })).status,
    ).toBe(400);
  });

  it('returns a stored compaction so the browser can stop resending what it covers', async () => {
    // The write path stored both fields and the read path dropped them, so
    // every reload looked uncompacted: the browser resent the whole history
    // and the device paid for the same summary again, forever. Persisting is
    // only half a feature — assert the round trip.
    const { conversationId } = await createChat();
    const summary = '## Objective\n- file the claim';

    expect(
      (
        await patch(`/api/conversations/${conversationId}`, {
          compactedThroughSequence: 4,
          compactionSummary: summary,
        })
      ).status,
    ).toBe(200);

    const response = await fetch(`${baseUrl}/api/conversations/${conversationId}`, {
      headers: { cookie: COOKIE_1 },
    });
    expect(response.status).toBe(200);
    const { conversation: detail } = (await response.json()) as {
      conversation: { compactedThroughSequence: number | null; compactionSummary: string | null };
    };
    expect(detail.compactedThroughSequence).toBe(4);
    expect(detail.compactionSummary).toBe(summary);
  });

  it('keeps history but marks its device unavailable after revocation', async () => {
    const deviceId = await addDevice(db, 'user-1');
    const created = (await (
      await createConversation(deviceId, randomUUID())
    ).json()) as ConversationResponse;
    await db
      .update(device)
      .set({ revokedAt: new Date(), online: false })
      .where(eq(device.id, deviceId));

    const response = await fetch(`${baseUrl}/api/conversations/${created.conversation.id}`, {
      headers: { cookie: COOKIE_1 },
    });
    expect(await response.json()).toMatchObject({
      ok: true,
      conversation: {
        id: created.conversation.id,
        device: { id: deviceId, online: false, available: false },
        messages: [{ role: 'user' }, { role: 'assistant' }],
      },
    });
  });

  async function createConversation(
    deviceId: string,
    requestId: string,
    options: { content?: string; model?: string; cookie?: string } = {},
  ): Promise<Response> {
    return post(
      '/api/conversations',
      {
        deviceId,
        model: options.model ?? 'qwen3-8b',
        content: options.content ?? 'Hello',
        requestId,
      },
      options.cookie,
    );
  }

  async function createChat(cookie = COOKIE_1, userId = 'user-1') {
    const deviceId = await addDevice(db, userId);
    const created = (await (
      await createConversation(deviceId, randomUUID(), { cookie })
    ).json()) as ConversationResponse;
    return {
      conversationId: created.conversation.id,
      userMessageId: created.conversation.messages[0]!.id,
      assistantId: created.conversation.messages[1]!.id,
    };
  }

  const post = (path: string, body: unknown, cookie = COOKIE_1) =>
    fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  const patch = (path: string, body: unknown, cookie = COOKIE_1) =>
    fetch(`${baseUrl}${path}`, {
      method: 'PATCH',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
});

async function signedCookie(token: string): Promise<string> {
  const signature = await makeSignature(token, process.env.BETTER_AUTH_SECRET!);
  return `better-auth.session_token=${encodeURIComponent(`${token}.${signature}`)}`;
}

async function addDevice(
  db: Database,
  userId: string,
  options: { name?: string; revoked?: boolean } = {},
): Promise<string> {
  const id = randomUUID();
  await db.insert(device).values({
    id,
    userId,
    name: options.name ?? 'Test device',
    tokenHash: `hash-${id}`,
    online: true,
    models: [{ id: 'qwen3-8b', name: 'Qwen 3 8B' }],
    ...(options.revoked ? { revokedAt: new Date(), online: false } : {}),
  });
  return id;
}
