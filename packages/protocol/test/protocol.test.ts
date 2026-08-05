import { describe, expect, it } from 'vitest';
import {
  MESSAGE_TYPES,
  PROTOCOL_VERSION,
  createMessage,
  pairInitResponseSchema,
  pairPollResponseSchema,
  parseMessage,
  serializeMessage,
  type Message,
  type MessageType,
} from '../src/index.js';

const uuid = () => crypto.randomUUID();

/** One valid example payload per message type — kept exhaustive by the Record type. */
const examplePayloads: { [T in MessageType]: Message<T>['payload'] } = {
  'device.hello': {
    deviceToken: 'tok_abc123',
    deviceName: 'Mac mini (living room)',
    hardware: { platform: 'macos', chip: 'Apple M4', memoryBytes: 34_359_738_368 },
    models: [
      {
        id: 'qwen3-8b-q4_k_m',
        name: 'Qwen3 8B',
        toolSupport: 'native',
        contextLength: 32768,
        sizeBytes: 5_030_000_000,
      },
    ],
    agentFolders: [{ path: '/Users/simon/Documents', write: false }],
    mcpServers: [{ name: 'exa', status: 'ready', toolCount: 2 }],
    agentSkills: [
      { name: 'filing-expenses', description: 'Files an expense claim.', loaded: true },
    ],
    agentMemoryNotes: 2,
  },
  'device.heartbeat': { activeRequests: 1, memoryUsedBytes: 9_000_000_000 },
  'inference.request': {
    requestId: uuid(),
    model: 'qwen3-8b-q4_k_m',
    messages: [
      { role: 'system', content: 'You are helpful.' },
      { role: 'user', content: 'Hello!' },
    ],
    params: { temperature: 0.7, maxTokens: 512 },
    agent: { mode: 'auto' },
  },
  'inference.chunk': { requestId: uuid(), delta: 'Hel' },
  'inference.part': {
    requestId: uuid(),
    partId: 'call-1',
    kind: 'tool',
    status: 'running',
    title: 'Reading quarterly.xlsx',
    detail: 'showing lines 1–40',
  },
  'inference.ask': {
    requestId: uuid(),
    askId: uuid(),
    kind: 'permission',
    title: 'Write groceries.txt',
    detail: 'milk\noat flakes',
  },
  'chat.answer': {
    requestId: uuid(),
    askId: uuid(),
    allow: true,
    remember: true,
  },
  'inference.compacted': {
    requestId: uuid(),
    summary: '## Objective\n- file the expense claim',
    fromIndex: 1,
    throughIndex: 9,
  },
  'inference.done': {
    requestId: uuid(),
    finishReason: 'stop',
    usage: { promptTokens: 12, completionTokens: 34 },
  },
  'inference.error': { requestId: uuid(), code: 'MODEL_NOT_LOADED', message: 'model not loaded' },
  'inference.cancel': { requestId: uuid() },
  'chat.send': {
    requestId: uuid(),
    deviceId: uuid(),
    model: 'qwen3-8b-q4_k_m',
    messages: [{ role: 'user', content: 'Hi' }],
  },
  'chat.cancel': { requestId: uuid() },
};

describe('round-trips', () => {
  for (const type of MESSAGE_TYPES) {
    it(`serializes and parses ${type}`, () => {
      const message = createMessage(type, examplePayloads[type] as never);
      expect(message.v).toBe(PROTOCOL_VERSION);
      expect(message.type).toBe(type);

      const result = parseMessage(serializeMessage(message));
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.message).toEqual(message);
    });
  }
});

describe('malformed input', () => {
  it('rejects invalid JSON', () => {
    const result = parseMessage('{not json');
    expect(result).toMatchObject({ ok: false, error: { code: 'MALFORMED_MESSAGE' } });
  });

  it('rejects a missing envelope', () => {
    const result = parseMessage(JSON.stringify({ hello: 'world' }));
    expect(result).toMatchObject({ ok: false, error: { code: 'MALFORMED_MESSAGE' } });
    if (!result.ok) expect(result.error.message).toContain('envelope');
  });

  it('rejects a valid envelope with an invalid payload, naming the field', () => {
    const result = parseMessage(
      JSON.stringify({
        v: PROTOCOL_VERSION,
        type: 'inference.chunk',
        id: uuid(),
        payload: { delta: 'hi' }, // missing requestId
      }),
    );
    expect(result).toMatchObject({ ok: false, error: { code: 'MALFORMED_MESSAGE' } });
    if (!result.ok) expect(result.error.message).toContain('requestId');
  });

  it('rejects wire messages using parse-level error codes', () => {
    const result = parseMessage(
      JSON.stringify({
        v: PROTOCOL_VERSION,
        type: 'inference.error',
        id: uuid(),
        payload: { requestId: uuid(), code: 'UNKNOWN_MESSAGE_TYPE', message: 'nope' },
      }),
    );
    expect(result).toMatchObject({ ok: false, error: { code: 'MALFORMED_MESSAGE' } });
  });
});

describe('backward compatibility', () => {
  /**
   * The hello a 0.3.0 client sends — before the agent harness existed, so
   * without any of the four agent fields. It has to keep working: the broker
   * deploys in one step and devices upgrade one at a time, so a hello the
   * fleet is still sending cannot become invalid. Shipping this as required
   * once already took every 0.3.0 device offline at the handshake.
   */
  it('accepts a pre-agent device.hello and fills the agent fields in', () => {
    const result = parseMessage(
      JSON.stringify({
        v: PROTOCOL_VERSION,
        type: 'device.hello',
        id: uuid(),
        payload: {
          deviceToken: 'tok_abc123',
          deviceName: 'Old PC',
          hardware: { platform: 'windows', chip: 'RTX 3080', memoryBytes: 34_359_738_368 },
          models: [{ id: 'qwen2.5-7b-instruct-q4_k_m', name: 'Qwen2.5 7B', toolSupport: 'native' }],
        },
      }),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // Defaulted rather than absent, so no consumer downstream needs a null
    // check to describe a device that predates the harness.
    expect(result.message.payload).toMatchObject({
      agentFolders: [],
      mcpServers: [],
      agentSkills: [],
      agentMemoryNotes: 0,
    });
  });
});

describe('version and type handling', () => {
  it('rejects unknown protocol versions without crashing', () => {
    const message = createMessage('inference.cancel', { requestId: uuid() });
    const result = parseMessage(JSON.stringify({ ...message, v: 999 }));
    expect(result).toMatchObject({ ok: false, error: { code: 'UNSUPPORTED_VERSION' } });
    if (!result.ok) expect(result.error.message).toContain('999');
  });

  it('rejects unknown message types without crashing', () => {
    const result = parseMessage(
      JSON.stringify({ v: PROTOCOL_VERSION, type: 'future.feature', id: uuid(), payload: {} }),
    );
    expect(result).toMatchObject({ ok: false, error: { code: 'UNKNOWN_MESSAGE_TYPE' } });
    if (!result.ok) expect(result.error.message).toContain('future.feature');
  });
});

describe('createMessage', () => {
  it('assigns unique uuid ids', () => {
    const a = createMessage('inference.cancel', { requestId: uuid() });
    const b = createMessage('inference.cancel', { requestId: uuid() });
    expect(a.id).not.toBe(b.id);
    expect(parseMessage(serializeMessage(a)).ok).toBe(true);
  });

  it('throws on invalid outbound payloads', () => {
    expect(() =>
      createMessage('inference.chunk', { requestId: 'not-a-uuid', delta: 'x' }),
    ).toThrow();
  });
});

describe('pairing schemas', () => {
  it('accepts a valid pair-init response', () => {
    const parsed = pairInitResponseSchema.safeParse({
      code: '7GX-K4P',
      expiresAt: new Date(Date.now() + 600_000).toISOString(),
      pollIntervalSeconds: 5,
    });
    expect(parsed.success).toBe(true);
  });

  it('discriminates poll states and rejects a complete response without a token', () => {
    expect(pairPollResponseSchema.safeParse({ status: 'pending' }).success).toBe(true);
    expect(
      pairPollResponseSchema.safeParse({
        status: 'complete',
        deviceId: uuid(),
        deviceToken: 'tok_x',
      }).success,
    ).toBe(true);
    expect(pairPollResponseSchema.safeParse({ status: 'complete' }).success).toBe(false);
  });
});
