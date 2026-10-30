/**
 * The language runtime on small models: a chat completion in the OpenAI
 * shape, loaded on first use and recorded with its speeds; a streamed
 * completion closed by its last event; an app's batch request on a model
 * waits for the request a person waits on; embeddings, cut to the
 * dimensions asked and scaled to length one; the requests the models
 * cannot serve, refused in words; and a chat completion that carries its
 * pictures inline up to its own limit, while a body past the limit of its
 * route is refused in words that name it. Where the memory free now
 * cannot hold a model, the broker's refusal in words is the outcome
 * checked.
 */
import { after, before, describe, test } from 'node:test';
import { randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import {
  errorOf,
  refusedForMemory,
  startServer,
  type Answer,
  type Cache,
  type Server,
} from '../../lib/server.ts';

let server: Server;
let cache: Cache;

before(async () => {
  ({ server, cache } = await startServer({ models: ['chat', 'embedding'] }));
});

after(async () => {
  await server?.stop();
});

const ask = (content: string, extra: Record<string, unknown> = {}) =>
  server.raw('POST', '/v1/chat/completions', {
    model: cache.models.chat,
    messages: [{ role: 'user', content }],
    max_tokens: 24,
    reasoning_effort: 'none',
    ...extra,
  });

interface Completion {
  object: string;
  model: string;
  choices: { index: number; message: { role: string; content: string }; finish_reason: string }[];
  usage: { prompt_tokens: number; completion_tokens: number };
}

/** The data events of a streamed answer, the closing one left out. */
const events = (answer: Answer) =>
  answer.text
    .split('\n')
    .filter((line) => line.startsWith('data: {'))
    .map((line) => JSON.parse(line.slice(6)) as { choices?: { delta?: { content?: string } }[] });

describe('chat', () => {
  test('a chat completion loads its model, answers in the OpenAI shape, and is recorded with its speeds', async (t) => {
    const answer = await ask('Say the word hello.');
    if (refusedForMemory(t, answer)) return;
    assert.equal(answer.status, 200, answer.text);
    const body = answer.body as Completion;
    assert.equal(body.object, 'chat.completion');
    assert.equal(body.choices[0]!.message.role, 'assistant');
    assert.ok(body.choices[0]!.message.content.trim().length > 0, 'the answer has words');
    assert.ok(body.usage.completion_tokens > 0);

    const row = await server.row(cache.models.chat);
    assert.equal(row.state, 'resident');
    assert.ok(row.instance, 'a resident model states its instance');
    const lines = await server.measurements();
    assert.ok(lines.some((l) => l.kind === 'load' && l.model === cache.models.chat && l.ok));
    assert.ok(
      lines.some(
        (l) => l.kind === 'completion' && l.model === cache.models.chat && l.answerTokens > 0,
      ),
    );
  });

  test('a streamed completion sends its words as they come and closes with its last event', async (t) => {
    const answer = await ask('Count from one to five.', { stream: true });
    if (refusedForMemory(t, answer)) return;
    assert.equal(answer.status, 200, answer.text);
    assert.match(answer.type, /^text\/event-stream/);
    assert.match(answer.text, /(^|\n)data: \[DONE\]/);
    const words = events(answer)
      .map((e) => e.choices?.[0]?.delta?.content ?? '')
      .join('');
    assert.ok(words.trim().length > 0, 'the stream carries the answer');
  });

  test('an app’s batch request on a model waits until the request a person waits on has ended', async (t) => {
    const person = ask('Tell a long story about a lighthouse keeper and the sea.', {
      stream: true,
      max_tokens: 160,
    }).then((answer) => ({ answer, at: Date.now() }));
    await new Promise((r) => setTimeout(r, 400));
    const batch = ask('Say yes.', { priority: 'batch', max_tokens: 4 }).then((answer) => ({
      answer,
      at: Date.now(),
    }));
    const [p, b] = await Promise.all([person, batch]);
    if (refusedForMemory(t, p.answer)) return;
    assert.equal(p.answer.status, 200, p.answer.text);
    assert.equal(b.answer.status, 200, b.answer.text);
    assert.ok(b.at >= p.at, `the batch answer came ${p.at - b.at} ms before the person’s ended`);
  });
});

describe('embeddings', () => {
  test('an embedding answers one vector per text, and one cut to the dimensions asked is scaled to length one', async (t) => {
    const full = await server.raw('POST', '/v1/embeddings', {
      model: cache.models.embedding,
      input: ['a lighthouse keeper', 'the lamp at nine'],
    });
    if (refusedForMemory(t, full)) return;
    assert.equal(full.status, 200, full.text);
    const vectors = (full.body as { data: { index: number; embedding: number[] }[] }).data;
    assert.deepEqual(
      vectors.map((v) => v.index),
      [0, 1],
    );
    assert.ok(vectors[0]!.embedding.length >= 256);
    assert.equal(vectors[0]!.embedding.length, vectors[1]!.embedding.length);

    const cut = await server.raw('POST', '/v1/embeddings', {
      model: cache.models.embedding,
      input: 'a lighthouse keeper',
      dimensions: 64,
    });
    assert.equal(cut.status, 200, cut.text);
    const [vector] = (cut.body as { data: { embedding: number[] }[] }).data;
    assert.equal(vector!.embedding.length, 64);
    const length = Math.sqrt(vector!.embedding.reduce((sum, x) => sum + x * x, 0));
    assert.ok(Math.abs(length - 1) < 1e-3, `length ${length}`);
  });
});

describe('refusals', () => {
  test('a request the models cannot serve is refused in words', async () => {
    const embedding = await server.raw('POST', '/v1/chat/completions', {
      model: cache.models.embedding,
      messages: [{ role: 'user', content: 'Hello.' }],
    });
    assert.equal(embedding.status, 400);
    assert.deepEqual(errorOf(embedding), {
      code: 'invalid_request',
      message: `${cache.models.embedding} does not serve chat completions`,
    });

    const unknown = await server.raw('POST', '/v1/chat/completions', {
      model: 'nobody/none',
      messages: [{ role: 'user', content: 'Hello.' }],
    });
    assert.equal(unknown.status, 404);
    assert.deepEqual(errorOf(unknown), {
      code: 'model_unknown',
      message: 'no model named nobody/none',
    });

    const unnamed = await server.raw('POST', '/v1/chat/completions', {
      messages: [{ role: 'user', content: 'Hello.' }],
    });
    assert.equal(unnamed.status, 400);
    assert.deepEqual(errorOf(unnamed), { code: 'invalid_request', message: 'missing model field' });

    const empty = await server.raw('POST', '/v1/embeddings', {
      model: cache.models.embedding,
      input: '',
    });
    assert.equal(empty.status, 400);
    assert.equal(errorOf(empty).code, 'invalid_request');
    assert.match(errorOf(empty).message, /^Embedding input must be nonempty text/);
  });

  test('a chat completion carries its pictures inline up to 50 MiB, a job’s request 2 MiB, and each larger one is refused in words of its limit', async () => {
    const MiB = 1024 * 1024;
    /** A chat request on a model of a role, with a picture of `bytes` bytes
     *  as a data URL. */
    const pictured = (model: string, bytes: number) => ({
      model,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: 'What is in this picture?' },
            {
              type: 'image_url',
              image_url: { url: `data:image/png;base64,${randomBytes(bytes).toString('base64')}` },
            },
          ],
        },
      ],
    });
    const photo = await server.raw(
      'POST',
      '/v1/chat/completions',
      pictured(cache.models.embedding, 4 * MiB),
    );
    assert.equal(photo.status, 400, 'the Server read the whole request and answered for its model');
    assert.deepEqual(errorOf(photo), {
      code: 'invalid_request',
      message: `${cache.models.embedding} does not serve chat completions`,
    });

    const huge = await server.raw(
      'POST',
      '/v1/chat/completions',
      pictured(cache.models.chat, 51 * MiB),
    );
    assert.equal(huge.status, 413);
    assert.deepEqual(errorOf(huge), {
      code: 'invalid_request',
      message:
        "The request is larger than the Server reads: a chat completion's body, its pictures in base64 among it, holds at most 50 MiB.",
    });

    const job = await server.raw('POST', '/control/renders', {
      kind: 'image',
      model: cache.models.chat,
      input: { prompt: 'x'.repeat(3 * MiB) },
      priority: 'interactive',
    });
    assert.equal(job.status, 413);
    assert.deepEqual(errorOf(job), {
      code: 'invalid_request',
      message:
        "The request is larger than the Server reads: its body holds at most 2 MiB, and a job's files go first as uploads.",
    });
  });
});
