/**
 * One conversation driven through the composer of a linked chat app: the
 * words typed reach the scripted model exactly, the reply streams into the
 * transcript word for word while it arrives and stands whole once the
 * turn ends, the log holds the message and the answer, Stop interrupts a
 * slow reply and keeps what was written, and a model that refuses the
 * request shows the failure in the transcript.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { startWithModel, type Daemon } from '../../lib/daemon.ts';
import type { ChatRequest, ScriptedModel } from '../../lib/model.ts';
import { chatApp } from '../../lib/fixtures.ts';
import { launchDesktop, sendMessage, until, visible, type Desktop } from '../../lib/desktop.ts';
import type { Entry } from '../../../packages/contract/src/index.ts';

let daemon: Daemon;
let model: ScriptedModel;
let desktop: Desktop;
let session: string;

before(async () => {
  ({ daemon, model } = await startWithModel());
  await chatApp(daemon, 'writer');
  desktop = await launchDesktop({ dataRoot: daemon.dataRoot });
  await visible(desktop.page, desktop.page.locator('.hs-composer-editor'), 'the composer');
});

after(async () => {
  await desktop?.close();
  await daemon?.stop();
});

/** The text of a user message in a chat request, its text parts joined. */
function userText(message: ChatRequest['messages'][number]): string {
  if (typeof message.content === 'string') return message.content;
  return (message.content as { type: string; text?: string }[])
    .filter((p) => p.type === 'text')
    .map((p) => p.text ?? '')
    .join('');
}

/** The newest user message carries the turn's own block after the
 *  person's words; this splits the two. */
const TURN_BLOCK = /\n\n(<turn nonce="[0-9a-f]+">\n[\s\S]*\n<\/turn>)$/;
function splitTurn(text: string): { words: string; block: string | null } {
  const found = TURN_BLOCK.exec(text);
  return found
    ? { words: text.slice(0, found.index), block: found[1]! }
    : { words: text, block: null };
}

const textOf = (entry: Extract<Entry, { type: 'agent.message' }>) =>
  entry.parts
    .filter((p) => p.kind === 'text')
    .map((p) => (p as { text: string }).text)
    .join('');

const collapse = (text: string) => text.replace(/\s+/g, ' ').trim();

/** The writer app's one session, once the first message created it. */
async function writerSession(): Promise<string | null> {
  return (await daemon.client.sessions.list({ app: 'writer' }))[0]?.id ?? null;
}

/** Reads the streaming answer row while the turn runs, until every turn
 *  the session started has finished. */
async function watchStream(page: Page, turns: number): Promise<string[]> {
  const snapshots: string[] = [];
  const end = Date.now() + 60_000;
  while (Date.now() < end) {
    const shown = await page.evaluate(
      () =>
        (document.querySelector('[data-turn="live:answer"] .hs-assistant-text') as HTMLElement)
          ?.innerText ?? null,
    );
    const text = shown === null ? '' : collapse(shown);
    if (text && snapshots.at(-1) !== text) snapshots.push(text);
    const id = await writerSession();
    if (id) {
      const entries = await daemon.client.sessions.entries(id);
      const finished = entries.filter((e) => e.type === 'turn.finished').length;
      if (finished >= turns) return snapshots;
    }
    await new Promise((r) => setTimeout(r, 40));
  }
  throw new Error(`the turn did not finish; the stream showed ${JSON.stringify(snapshots)}`);
}

const REPLY =
  'Monday brings lemon rice with wilted spinach. Tuesday is a chickpea and spinach stew. ' +
  'Wednesday closes with crisp rice cakes and a bright lemon dressing.';

test('the words typed in the composer reach the model exactly', async () => {
  const page = desktop.page;
  const typed = 'Plan three dinners with rice, spinach and lemons.';
  model.queue({ text: REPLY, chunkDelayMs: 90 });
  const turnsBefore = model.turnRequests.length;
  await sendMessage(page, typed);

  await watchStream(page, 1);
  const sessions = await daemon.client.sessions.list({ app: 'writer' });
  assert.equal(sessions.length, 1, 'the first message created one session');
  session = sessions[0]!.id;

  const requests = model.turnRequests.slice(turnsBefore);
  assert.equal(requests.length, 1, 'one model request for one reply');
  const users = requests[0]!.messages.filter((m) => m.role === 'user');
  const sent = splitTurn(userText(users.at(-1)!));
  assert.equal(sent.words, typed, 'the model got the typed words, unchanged');
  assert.match(
    sent.block ?? '',
    /^<turn nonce="[0-9a-f]+">\nToday is \d{4}-\d{2}-\d{2} \(\w+\)\.\n<\/turn>$/,
    'the only addition is the turn’s own block after the words',
  );

  const entries = await daemon.client.sessions.entries(session);
  const message = entries.find((e) => e.type === 'user.message');
  assert.ok(message && message.type === 'user.message');
  assert.deepEqual(message.parts, [{ kind: 'text', text: typed }]);
  const answer = entries.find((e) => e.type === 'agent.message');
  assert.ok(answer && answer.type === 'agent.message');
  assert.equal(textOf(answer), REPLY);
  const finished = entries.find((e) => e.type === 'turn.finished');
  assert.equal(finished?.type === 'turn.finished' && finished.stopReason, 'end_turn');
});

test('the reply streams in word for word and stands whole after the turn', async () => {
  const page = desktop.page;
  const typed = 'Now make a shopping list for those dinners.';
  const list =
    'Buy two lemons, one bag of spinach, a jar of chickpeas, basmati rice, garlic, ' +
    'olive oil, fresh parsley and a small block of feta for the stew.';
  model.queue({ text: list, chunkDelayMs: 120 });
  await sendMessage(page, typed);
  const snapshots = await watchStream(page, 2);

  const partial = snapshots.filter((s) => s.length < collapse(list).length);
  assert.ok(
    partial.length >= 3,
    `the transcript showed the reply growing while it streamed: ${JSON.stringify(snapshots)}`,
  );
  for (const shown of snapshots) {
    assert.ok(
      collapse(list).startsWith(shown),
      `every streamed state is the start of the reply: “${shown}”`,
    );
  }
  for (let i = 1; i < snapshots.length; i++) {
    assert.ok(snapshots[i]!.length > snapshots[i - 1]!.length, 'the streamed text only grows');
  }

  await until(page, 'the settled answer', async () => {
    const answers = await page.locator('.hs-assistant-turn .hs-assistant-text').allInnerTexts();
    return answers.length === 2 && collapse(answers[1]!) === collapse(list) ? answers : null;
  });
  assert.equal(await page.locator('[data-turn="live:answer"]').count(), 0, 'no live row remains');
  const answers = await page.locator('.hs-assistant-turn .hs-assistant-text').allInnerTexts();
  assert.equal(collapse(answers[0]!), collapse(REPLY), 'the first answer stays as it was');
  const prompts = await page.locator('.hs-user-turn .hs-user-text').allInnerTexts();
  assert.deepEqual(prompts, ['Plan three dinners with rice, spinach and lemons.', typed]);

  const request = model.turnRequests.at(-1)!;
  const history = request.messages.filter((m) => m.role === 'user' || m.role === 'assistant');
  assert.deepEqual(
    history.map((m) => [
      m.role,
      m.role === 'user' ? splitTurn(userText(m)).words : collapse(String(m.content)),
    ]),
    [
      ['user', 'Plan three dinners with rice, spinach and lemons.'],
      ['assistant', collapse(REPLY)],
      ['user', typed],
    ],
    'the second request carries the conversation so far',
  );
});

test('the conversation is listed under its app with the title the daemon gave it', async () => {
  const page = desktop.page;
  const summary = await daemon.client.sessions.get(session);
  await until(page, 'the session row with its title', async () => {
    const rows = await page.locator('.hs-session-row .hs-session-label').allInnerTexts();
    return rows.includes(summary.title) ? rows : null;
  });
  await until(page, 'the toolbar title', async () =>
    (await page.locator('.hs-session-title').innerText()) === summary.title ? true : null,
  );
});

test('Stop interrupts a slow reply and keeps what was written', async () => {
  const page = desktop.page;
  const story = Array.from(
    { length: 8 },
    (_, i) => `Sentence ${i + 1} of a slow story about a quiet lighthouse.`,
  ).join(' ');
  model.queue({ text: story, chunkDelayMs: 100 });
  const before = (await daemon.client.sessions.entries(session)).length;
  await sendMessage(page, 'Tell me a long story.');

  const stop = page.getByRole('button', { name: 'Stop', exact: true });
  await visible(page, stop, 'the Stop button');
  await until(page, 'a few streamed words', async () => {
    const live = page.locator('[data-turn="live:answer"] .hs-assistant-text');
    return (await live.count()) > 0 && (await live.innerText()).length > 40 ? true : null;
  });
  await stop.click();

  const entries = await daemon.waitFor(session, (es) =>
    es.slice(before).some((e) => e.type === 'turn.finished'),
  );
  const added = entries.slice(before);
  const finished = added.find((e) => e.type === 'turn.finished');
  assert.equal(finished?.type === 'turn.finished' && finished.stopReason, 'cancelled');
  const answer = added.find((e) => e.type === 'agent.message');
  assert.ok(answer && answer.type === 'agent.message');
  assert.equal(answer.stop, 'cancelled');
  const kept = textOf(answer);
  assert.ok(kept.length > 40, 'the words written before the stop are kept');
  assert.ok(kept.length < story.length, 'the reply was cut short');
  assert.ok(story.startsWith(kept), 'what is kept is the start of the reply');

  await until(page, 'the kept answer in the transcript', async () => {
    const answers = await page.locator('.hs-assistant-turn .hs-assistant-text').allInnerTexts();
    return answers.length === 3 && collapse(answers[2]!) === collapse(kept) ? true : null;
  });
  await visible(page, page.getByRole('button', { name: 'Send', exact: true }), 'Send again');
  assert.equal(await stop.count(), 0, 'Stop goes with the turn');
  const settled = await page.locator('.hs-assistant-turn .hs-assistant-text').allInnerTexts();
  await new Promise((r) => setTimeout(r, 1200));
  assert.deepEqual(
    await page.locator('.hs-assistant-turn .hs-assistant-text').allInnerTexts(),
    settled,
    'nothing more arrives after the stop',
  );
  const after = await daemon.client.sessions.entries(session);
  assert.equal(
    after.filter((e) => e.type === 'agent.message').length,
    3,
    'no further answer was written',
  );
});

test('a model that refuses the request shows the failure in the transcript', async () => {
  const page = desktop.page;
  model.queue({ status: 401 });
  const before = (await daemon.client.sessions.entries(session)).length;
  await sendMessage(page, 'One more question.');
  const entries = await daemon.waitFor(session, (es) =>
    es.slice(before).some((e) => e.type === 'turn.finished'),
  );
  const added = entries.slice(before);
  const finished = added.find((e) => e.type === 'turn.finished');
  assert.equal(finished?.type === 'turn.finished' && finished.stopReason, 'error');
  const answer = added.find((e) => e.type === 'agent.message');
  assert.ok(answer && answer.type === 'agent.message');
  assert.equal(answer.stop, 'error');
  assert.ok(answer.error, 'the log names the failure');
  const notice = page.locator('.hs-notice-row[data-tone="bad"][role="alert"]');
  await visible(page, notice, 'the failure notice');
  assert.equal(
    await notice.locator('.hs-notice-text').innerText(),
    `The turn failed: ${answer.error}`,
  );
});
