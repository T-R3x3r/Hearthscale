import { readFileSync, mkdirSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  MESSAGE_TYPES,
  PROTOCOL_VERSION,
  messageSchema,
  pairInitResponseSchema,
  pairPollResponseSchema,
  catalogSchema,
  catalogProblems,
  type Catalog,
  type MessageType,
} from '../src/index.js';

/**
 * The cross-language contract.
 *
 * `packages/protocol` is the single source of truth for the wire format, but
 * the Rust client in `client/core` is a hand-written second implementation of
 * it. Nothing in the type system spans both, so these fixtures do: this suite
 * asserts each one still satisfies the live Zod schemas, and the Rust suite
 * (`client/core/tests/fixtures.rs`) serde round-trips the same files.
 *
 * A schema change that Rust has not mirrored fails the Rust suite. A fixture
 * that drifts from the schemas fails this one. Neither can be edited into
 * agreement without the other noticing.
 *
 * Regenerate after an intentional schema change:
 *
 *   UPDATE_FIXTURES=1 pnpm --filter @hearthscale/protocol test
 *
 * and re-run `cargo test` in `client/core` to see what it costs on the other
 * side. Values are fixed (no `crypto.randomUUID()`) so the files are stable
 * and a diff means a real change.
 */

const FIXTURE_DIR = fileURLToPath(new URL('../fixtures', import.meta.url));

/** Stable ids — request/response correlation is by `requestId`, so these repeat. */
const MSG_ID = '11111111-1111-4111-8111-111111111111';
const REQUEST_ID = '0f8a1c2d-3e4b-4a5c-9d6e-7f8a9b0c1d2e';
const DEVICE_ID = '9d2c7b6a-5e4f-4321-8765-fedcba987654';
const ASK_ID = '5a4b3c2d-1e0f-4a9b-8c7d-6e5f4a3b2c1d';

type FixtureKind = 'message' | 'pair-init' | 'pair-poll' | 'catalog';

interface Fixture {
  /** File basename; the number orders the directory the way the spec reads. */
  name: string;
  kind: FixtureKind;
  /** What this fixture pins down that the others do not. */
  note: string;
  value: unknown;
}

const message = (type: MessageType, payload: unknown) => ({
  v: PROTOCOL_VERSION,
  type,
  id: MSG_ID,
  payload,
});

const fixtures: Fixture[] = [
  {
    name: '01-device-hello',
    kind: 'message',
    note: 'every optional field present',
    value: message('device.hello', {
      deviceToken: 'tok_abc123',
      deviceName: 'Mac mini (living room)',
      hardware: { platform: 'macos', chip: 'Apple M4', memoryBytes: 34_359_738_368 },
      models: [
        {
          id: 'qwen3-8b-q4_k_m',
          name: 'Qwen3 8B',
          toolSupport: 'native',
          contextLength: 32_768,
          sizeBytes: 5_030_000_000,
        },
      ],
      agentFolders: [{ path: '/Users/simon/Documents', write: true }],
      mcpServers: [
        { name: 'exa', status: 'ready', toolCount: 1 },
        { name: 'notes', status: 'failed', toolCount: 0, error: 'cannot find `npx` on PATH' },
      ],
      agentSkills: [
        {
          name: 'filing-expenses',
          description: 'Files an expense claim. Use when the user mentions expenses.',
          loaded: true,
        },
        {
          name: 'broken-skill',
          description: '',
          loaded: false,
          error: '`name` (other) does not match the directory (broken-skill)',
        },
      ],
      agentMemoryNotes: 3,
    }),
  },
  {
    name: '02-device-hello-minimal',
    kind: 'message',
    note: 'no deviceName, no per-model contextLength/sizeBytes, empty model, folder, MCP and skill lists',
    value: message('device.hello', {
      deviceToken: 'tok_abc123',
      hardware: { platform: 'macos', chip: 'Apple M1', memoryBytes: 8_589_934_592 },
      models: [],
      agentFolders: [],
      mcpServers: [],
      agentSkills: [],
      agentMemoryNotes: 0,
    }),
  },
  {
    name: '03-device-heartbeat',
    kind: 'message',
    note: 'with memoryUsedBytes',
    value: message('device.heartbeat', { activeRequests: 1, memoryUsedBytes: 9_000_000_000 }),
  },
  {
    name: '04-device-heartbeat-idle',
    kind: 'message',
    note: 'zero active requests and no memory reading',
    value: message('device.heartbeat', { activeRequests: 0 }),
  },
  {
    name: '05-inference-request',
    kind: 'message',
    note: 'full params block, agent mode, and a multi-turn conversation',
    value: message('inference.request', {
      requestId: REQUEST_ID,
      model: 'qwen3-8b-q4_k_m',
      messages: [
        { role: 'system', content: 'You are helpful.' },
        { role: 'user', content: 'Hello!' },
        { role: 'assistant', content: 'Hi there.' },
      ],
      params: { temperature: 0.7, topP: 0.9, maxTokens: 512 },
      agent: { mode: 'auto' },
    }),
  },
  {
    name: '06-inference-request-minimal',
    kind: 'message',
    note: 'no params and no agent — both optional, not merely nullable; absence means plain chat',
    value: message('inference.request', {
      requestId: REQUEST_ID,
      model: 'qwen3-8b-q4_k_m',
      messages: [{ role: 'user', content: 'Hi' }],
    }),
  },
  {
    name: '07-inference-chunk',
    kind: 'message',
    note: 'ordinary token batch',
    value: message('inference.chunk', { requestId: REQUEST_ID, delta: 'Hel' }),
  },
  {
    name: '08-inference-chunk-empty',
    kind: 'message',
    note: 'an empty delta is legal and must survive the round trip',
    value: message('inference.chunk', { requestId: REQUEST_ID, delta: '' }),
  },
  {
    name: '09-inference-part',
    kind: 'message',
    note: 'a tool call mid-run, with detail; the same partId is re-sent per state',
    value: message('inference.part', {
      requestId: REQUEST_ID,
      partId: 'call-1',
      kind: 'tool',
      status: 'running',
      title: 'Reading quarterly.xlsx',
      detail: '- [x] find the spreadsheet\n- [ ] read it',
    }),
  },
  {
    name: '10-inference-part-terminal',
    kind: 'message',
    note: 'the upsert that closes a part; detail omitted',
    value: message('inference.part', {
      requestId: REQUEST_ID,
      partId: 'call-1',
      kind: 'tool',
      status: 'completed',
      title: 'Reading quarterly.xlsx',
    }),
  },
  {
    name: '11-inference-ask',
    kind: 'message',
    note: 'a clarify ask with every optional field: detail and newline-separated choices',
    value: message('inference.ask', {
      requestId: REQUEST_ID,
      askId: ASK_ID,
      kind: 'clarify',
      title: 'Which quarter should the report cover?',
      detail: 'The folder has reports for Q1 through Q3.',
      choices: 'Q1\nQ2\nQ3',
    }),
  },
  {
    name: '12-inference-ask-permission',
    kind: 'message',
    note: 'a permission ask, minimal: no detail, no choices',
    value: message('inference.ask', {
      requestId: REQUEST_ID,
      askId: ASK_ID,
      kind: 'permission',
      title: 'Write groceries.txt',
    }),
  },
  {
    // Appended rather than slotted in beside the other inference messages:
    // the numbers are filenames, and renumbering churns every fixture on disk.
    name: '26-inference-compacted',
    kind: 'message',
    note: 'a summary replacing messages[1..9] of the request as sent',
    value: message('inference.compacted', {
      requestId: REQUEST_ID,
      summary:
        '## Objective\n- file an expense claim\n## Completed\n- read the mileage rate (0.62)',
      fromIndex: 1,
      throughIndex: 9,
    }),
  },
  {
    name: '13-inference-done',
    kind: 'message',
    note: 'terminal, with usage',
    value: message('inference.done', {
      requestId: REQUEST_ID,
      finishReason: 'stop',
      usage: { promptTokens: 12, completionTokens: 34 },
    }),
  },
  {
    name: '14-inference-done-cancelled',
    kind: 'message',
    note: 'the answer to inference.cancel; usage omitted',
    value: message('inference.done', { requestId: REQUEST_ID, finishReason: 'cancelled' }),
  },
  {
    name: '15-inference-error',
    kind: 'message',
    note: 'wire error code, not a parse-level one',
    value: message('inference.error', {
      requestId: REQUEST_ID,
      code: 'MODEL_NOT_LOADED',
      message: 'model qwen3-8b is not loaded',
    }),
  },
  {
    name: '16-inference-cancel',
    kind: 'message',
    note: 'broker → device stop signal',
    value: message('inference.cancel', { requestId: REQUEST_ID }),
  },
  {
    name: '17-chat-send',
    kind: 'message',
    note: 'browser edge — a device never receives one, but must not mistake it for an unknown type',
    value: message('chat.send', {
      requestId: REQUEST_ID,
      deviceId: DEVICE_ID,
      model: 'qwen3-8b-q4_k_m',
      messages: [{ role: 'user', content: 'Hi' }],
      params: { temperature: 0.7 },
      agent: { mode: 'auto' },
    }),
  },
  {
    name: '18-chat-answer',
    kind: 'message',
    note: 'an allow with text and remember — the clarify/permission answer, fully loaded',
    value: message('chat.answer', {
      requestId: REQUEST_ID,
      askId: ASK_ID,
      allow: true,
      text: 'Q3',
      remember: true,
    }),
  },
  {
    name: '19-chat-answer-deny',
    kind: 'message',
    note: 'a bare deny; text and remember omitted',
    value: message('chat.answer', { requestId: REQUEST_ID, askId: ASK_ID, allow: false }),
  },
  {
    name: '20-chat-cancel',
    kind: 'message',
    note: 'browser edge, as above',
    value: message('chat.cancel', { requestId: REQUEST_ID }),
  },
  {
    name: '21-pair-init',
    kind: 'pair-init',
    note: 'HTTPS pairing step 1 — note expiresAt is an ISO string, not epoch millis',
    value: {
      code: '7GX-K4P',
      expiresAt: '2026-07-23T21:10:00Z',
      pollIntervalSeconds: 5,
    },
  },
  {
    name: '22-pair-poll-pending',
    kind: 'pair-poll',
    note: 'keep polling',
    value: { status: 'pending' },
  },
  {
    name: '23-pair-poll-complete',
    kind: 'pair-poll',
    note: 'the only response carrying a device token',
    value: { status: 'complete', deviceId: DEVICE_ID, deviceToken: 'tok_live_abc123' },
  },
  {
    name: '24-pair-poll-expired',
    kind: 'pair-poll',
    note: 'also what an unknown code returns, deliberately',
    value: { status: 'expired' },
  },
  {
    name: '25-catalog',
    kind: 'catalog',
    note: 'served by GET /api/catalog; the client fetches this instead of shipping one',
    value: {
      version: 1,
      models: [
        {
          id: 'qwen3-4b-q4_k_m',
          name: 'Qwen3 4B',
          quant: 'Q4_K_M',
          contextLength: 32768,
          sizeBytes: 2497280256,
          sha256: '7485fe6f11af29433bc51cab58009521f205840f5b4ae3a32fa7f92e8534fdf5',
          url: 'https://huggingface.co/Qwen/Qwen3-4B-GGUF/resolve/main/Qwen3-4B-Q4_K_M.gguf',
          minMemoryBytes: 8589934592,
        },
      ],
    } satisfies Catalog,
  },
];

function validate(fixture: Fixture): void {
  switch (fixture.kind) {
    case 'message':
      messageSchema.parse(fixture.value);
      return;
    case 'pair-init':
      pairInitResponseSchema.parse(fixture.value);
      return;
    case 'pair-poll':
      pairPollResponseSchema.parse(fixture.value);
      return;
    case 'catalog': {
      const parsed = catalogSchema.parse(fixture.value);
      const problems = catalogProblems(parsed);
      if (problems.length > 0) throw new Error(problems.join('; '));
      return;
    }
  }
}

const onDisk = (name: string) => join(FIXTURE_DIR, `${name}.json`);

/** What lands on disk: the note travels with the value so the Rust side reads the same intent. */
const serialize = (fixture: Fixture) =>
  `${JSON.stringify({ kind: fixture.kind, note: fixture.note, value: fixture.value }, null, 2)}\n`;

if (process.env.UPDATE_FIXTURES) {
  mkdirSync(FIXTURE_DIR, { recursive: true });
  for (const fixture of fixtures) writeFileSync(onDisk(fixture.name), serialize(fixture));
}

describe('protocol fixtures', () => {
  it('covers every message type', () => {
    const covered = new Set(
      fixtures
        .filter((f) => f.kind === 'message')
        .map((f) => (f.value as { type: MessageType }).type),
    );
    expect([...covered].sort()).toEqual([...MESSAGE_TYPES].sort());
  });

  it.each(fixtures)('$name satisfies the schemas', (fixture) => {
    expect(() => validate(fixture)).not.toThrow();
  });

  it.each(fixtures)('$name matches the file the Rust client reads', (fixture) => {
    let actual: string;
    try {
      actual = readFileSync(onDisk(fixture.name), 'utf8');
    } catch {
      throw new Error(
        `missing fixture ${fixture.name}.json — run UPDATE_FIXTURES=1 pnpm --filter @hearthscale/protocol test`,
      );
    }
    expect(actual).toBe(serialize(fixture));
  });

  it('has no orphaned files', () => {
    const expected = fixtures.map((f) => `${f.name}.json`).sort();
    expect(readdirSync(FIXTURE_DIR).sort()).toEqual(expected);
  });
});
