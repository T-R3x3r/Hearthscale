/**
 * Requests at Supervised, answered in the window: a read outside every
 * folder the app reaches raises a `root` card, which docks on the composer
 * of the conversation on screen with the file named exactly and rests the
 * editor. Allow once runs the call and grants nothing; Not now refuses it
 * and the model hears the refusal; the lasting answer under More adds a
 * grant, after which the folder is read without asking. A request of a
 * headless app's conversation, which no tab shows and no page of its app
 * docks, floats over the window instead.
 * Each answer reaches the daemon from the client's own attachment.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import { startWithModel, type Daemon } from '../../lib/daemon.ts';
import type { ScriptedModel } from '../../lib/model.ts';
import { chatApp, railChatApp } from '../../lib/fixtures.ts';
import {
  actOf,
  composer,
  launchDesktop,
  sendMessage,
  until,
  visible,
  type Desktop,
} from '../../lib/desktop.ts';
import { authoritySince } from '../../lib/attach.ts';
import type { Ask, Entry } from '../../../packages/contract/src/index.ts';

let daemon: Daemon;
let model: ScriptedModel;
let desktop: Desktop;
let clientSurface: string;
let notes: string;
let session: string;

const APP_NAME = 'Test reader';

before(async () => {
  ({ daemon, model } = await startWithModel());
  await railChatApp(daemon, 'reader', { tools: ['read'], roots: ['workspace'] });
  await chatApp(daemon, 'clerk', { tools: ['read'], roots: ['workspace'] });
  notes = join(daemon.scratch, 'notes');
  await mkdir(join(notes, 'kept'), { recursive: true });
  await writeFile(join(notes, 'groceries.txt'), 'rice\nspinach\nlemons\n');
  await writeFile(join(notes, 'diary.txt'), 'a private line\n');
  await writeFile(join(notes, 'kept', 'recipes.txt'), 'lemon rice\nspinach stew\n');
  await writeFile(join(notes, 'kept', 'pantry.txt'), 'chickpeas\nolive oil\n');
  assert.equal(
    (await daemon.client.levels.get()).global,
    'manual',
    'a fresh install is Supervised',
  );
  desktop = await launchDesktop({ dataRoot: daemon.dataRoot });
  await visible(desktop.page, composer(desktop.page), 'the composer');
  const hello = await daemon.client.hello();
  clientSurface = hello.attachments.find((a) => a.id !== daemon.surfaceId)!.id;
});

after(async () => {
  await desktop?.close();
  await daemon?.stop();
});

const panel = (page: Page, placement: 'docked' | 'floating') =>
  page.locator(`.hs-ask[data-placement="${placement}"]`);

/** Waits for the one open card of a kind, as the daemon lists it. */
async function openAsk(kind: Ask['kind']): Promise<Ask> {
  return until(desktop.page, `a ${kind} card in the daemon`, async () => {
    const open = await daemon.client.asks.list();
    return open.length === 1 && open[0]!.kind === kind ? open[0] : null;
  });
}

/** The card ignores presses for half a second after it appears. */
const pastTheGuard = () => new Promise((r) => setTimeout(r, 700));

function toolResult(entries: Entry[], callName: string) {
  const call = entries
    .flatMap((e) => (e.type === 'agent.message' ? (e.toolCalls ?? []) : []))
    .filter((c) => c.name === callName)
    .at(-1);
  assert.ok(call, `a ${callName} call was logged`);
  const result = entries.find((e) => e.type === 'tool.result' && e.callId === call.id);
  assert.ok(result && result.type === 'tool.result', `the ${callName} call has a result`);
  return result;
}

const resultText = (result: Extract<Entry, { type: 'tool.result' }>) =>
  result.content
    .filter((c) => c.kind === 'text')
    .map((c) => (c as { text: string }).text)
    .join('');

async function answered(ask: string) {
  const entry = (await authoritySince(daemon, 0)).find(
    (e) => e.type === 'ask.answered' && e.ask === ask,
  );
  assert.ok(entry, 'the answer is in the authority log');
  return entry;
}

test('a read outside the app’s folders docks a card on the composer and rests it', async () => {
  const page = desktop.page;
  const file = join(notes, 'groceries.txt');
  model.queue(
    { toolCalls: [{ name: 'read', arguments: { root: 'workspace', path: file } }] },
    { text: 'The list holds rice, spinach and lemons.' },
  );
  await sendMessage(page, 'Read my grocery list.');
  const ask = await openAsk('root');
  session = ask.session!;
  assert.equal(ask.principal.kind === 'app' && ask.principal.id, 'reader');
  assert.equal(ask.facts.tool, 'read');
  assert.equal(ask.facts.path, file);
  assert.equal(ask.facts.shape, 'file');
  assert.deepEqual(
    ask.options.map((o) => [o.id, o.label]),
    [
      ['once', 'Allow once'],
      ['session', `Read ${notes} for this conversation`],
      ['always', `Always read ${notes}`],
    ],
  );

  const card = await visible(page, panel(page, 'docked'), 'the docked card');
  assert.equal(
    await card.locator('.hs-ask-title').innerText(),
    `Open a file outside ${APP_NAME}’s reach?`,
  );
  assert.equal(await card.locator('.hs-ask-app').innerText(), APP_NAME);
  assert.equal(await card.locator('.hs-ask-data').innerText(), file);
  assert.equal(
    (await card.locator('.hs-ask-body').innerText()).replace(/\s+/g, ' ').trim(),
    `The file ${file} is outside every folder ${APP_NAME} reaches.`,
  );
  assert.deepEqual(await card.locator('.hs-ask-actions button').allInnerTexts(), [
    'More',
    'Not now',
    'Allow once',
  ]);
  assert.equal(await panel(page, 'floating').count(), 0, 'it does not float');
  assert.equal(
    await page.locator('.hs-composer-placeholder').innerText(),
    'Answer the request above to continue',
  );
  assert.equal(await composer(page).count(), 0, 'the editor rests while the card waits');
  assert.equal(await page.locator('.hs-composer-send').count(), 0, 'Send hides');
  assert.equal(await page.locator('.hs-composer-stop').count(), 1, 'Stop shows');
});

test('Allow once runs the read, grants nothing, and is answered by the client', async () => {
  const page = desktop.page;
  const [ask] = await daemon.client.asks.list();
  assert.ok(ask);
  await pastTheGuard();
  await panel(page, 'docked').getByRole('button', { name: 'Allow once' }).click();

  const entries = await daemon.waitFor(session, (es) => es.some((e) => e.type === 'turn.finished'));
  assert.deepEqual(await daemon.client.asks.list(), [], 'the card is closed');
  const closed = entries.find((e) => e.type === 'ask.closed' && e.ask === ask.id);
  assert.ok(closed && closed.type === 'ask.closed');
  assert.equal(closed.outcome, 'answered');
  assert.equal(closed.allow, true);
  assert.equal(closed.option, 'once');
  assert.deepEqual(closed.answeredBy, { kind: 'surface', id: clientSurface });
  assert.equal(closed.grant, undefined, 'a one-time answer grants nothing');
  assert.deepEqual(actOf(await answered(ask.id)), {
    type: 'ask.answered',
    ask: ask.id,
    kind: 'root',
    option: 'once',
    allow: true,
  });
  assert.deepEqual(
    (await daemon.client.grants.list()).filter(
      (g) => g.principal.kind === 'app' && g.principal.id === 'reader',
    ),
    [],
  );

  const result = toolResult(entries, 'read');
  assert.equal(result.isError, false);
  assert.match(resultText(result), /1\|rice\n2\|spinach\n3\|lemons/);
  const request = model.turnRequests.at(-1)!;
  const toolMessage = request.messages.find((m) => m.role === 'tool');
  assert.ok(toolMessage, 'the model got the tool result');
  assert.match(JSON.stringify(toolMessage.content), /1\|rice\\n2\|spinach\\n3\|lemons/);

  await until(page, 'the answer in the transcript', async () => {
    const answers = await page.locator('.hs-assistant-turn .hs-assistant-text').allInnerTexts();
    return answers.at(-1)?.trim() === 'The list holds rice, spinach and lemons.' ? true : null;
  });
  assert.equal(await panel(page, 'docked').count(), 0, 'the card is gone');
  await visible(page, composer(page), 'the editor back');
});

test('Not now refuses the read and the model hears the refusal', async () => {
  const page = desktop.page;
  const file = join(notes, 'diary.txt');
  const before = (await daemon.client.sessions.entries(session)).length;
  model.queue(
    { toolCalls: [{ name: 'read', arguments: { root: 'workspace', path: file } }] },
    { text: 'I did not read the diary.' },
  );
  await sendMessage(page, 'Read my diary too.');
  const ask = await openAsk('root');
  assert.equal(ask.facts.path, file);
  await visible(page, panel(page, 'docked'), 'the docked card');
  await pastTheGuard();
  await panel(page, 'docked').getByRole('button', { name: 'Not now' }).click();

  const entries = await daemon.waitFor(session, (es) =>
    es.slice(before).some((e) => e.type === 'turn.finished'),
  );
  const closed = entries.find((e) => e.type === 'ask.closed' && e.ask === ask.id);
  assert.ok(closed && closed.type === 'ask.closed');
  assert.equal(closed.allow, false);
  assert.deepEqual(closed.answeredBy, { kind: 'surface', id: clientSurface });
  const act = actOf(await answered(ask.id));
  assert.equal(act.allow, false);
  assert.equal(act.kind, 'root');
  const result = toolResult(entries.slice(before), 'read');
  assert.equal(result.isError, true);
  assert.equal(resultText(result).includes('a private line'), false, 'nothing was read');
  assert.match(resultText(result), /The person did not allow this call\./);
  const request = model.turnRequests.at(-1)!;
  assert.match(
    JSON.stringify(request.messages.filter((m) => m.role === 'tool').at(-1)?.content),
    /The person did not allow this call\./,
  );
});

test('the lasting answer under More grants the folder, and the next read asks nothing', async () => {
  const page = desktop.page;
  const folder = join(notes, 'kept');
  const first = join(folder, 'recipes.txt');
  const before = (await daemon.client.sessions.entries(session)).length;
  model.queue(
    { toolCalls: [{ name: 'read', arguments: { root: 'workspace', path: first } }] },
    { text: 'Two recipes.' },
  );
  await sendMessage(page, 'Read my recipes.');
  const ask = await openAsk('root');
  await visible(page, panel(page, 'docked'), 'the docked card');
  await pastTheGuard();
  await panel(page, 'docked').getByRole('button', { name: 'More' }).click();
  const always = page.getByRole('menuitem', { name: `Always read ${folder}` });
  await visible(page, always, 'the lasting answer');
  assert.deepEqual(await page.locator('.hs-menu [role="menuitem"]').allInnerTexts(), [
    `Read ${folder} for this conversation`,
    `Always read ${folder}`,
  ]);
  await always.click();

  await daemon.waitFor(session, (es) => es.slice(before).some((e) => e.type === 'turn.finished'));
  const grants = (await daemon.client.grants.list()).filter(
    (g) => g.principal.kind === 'app' && g.principal.id === 'reader',
  );
  assert.equal(grants.length, 1);
  assert.equal(grants[0]!.right, 'fs.read');
  assert.equal(grants[0]!.subject, folder);
  assert.equal(grants[0]!.session, undefined, 'the grant outlives the session');
  assert.equal(actOf(await answered(ask.id)).option, 'always');

  const second = join(folder, 'pantry.txt');
  const after = (await daemon.client.sessions.entries(session)).length;
  model.queue(
    { toolCalls: [{ name: 'read', arguments: { root: 'workspace', path: second } }] },
    { text: 'The pantry holds chickpeas.' },
  );
  await sendMessage(page, 'And the pantry list.');
  const entries = await daemon.waitFor(session, (es) =>
    es.slice(after).some((e) => e.type === 'turn.finished'),
  );
  assert.equal(
    entries.slice(after).filter((e) => e.type === 'ask.opened').length,
    0,
    'a granted folder is read without a card',
  );
  assert.match(resultText(toolResult(entries.slice(after), 'read')), /1\|chickpeas/);
});

test('a request of a headless app’s conversation floats over the window', async () => {
  const page = desktop.page;
  const file = join(notes, 'groceries.txt');
  model.queue(
    { toolCalls: [{ name: 'read', arguments: { root: 'workspace', path: file } }] },
    { text: 'Read in the background.' },
  );
  const background = await daemon.client.sessions.create({
    app: 'clerk',
    title: 'Background reading',
    message: { parts: [{ kind: 'text', text: 'Read the grocery list in the background.' }] },
  });
  const ask = await openAsk('root');
  assert.equal(ask.session, background.id);
  const card = await visible(page, panel(page, 'floating'), 'the floating card');
  assert.equal(
    await card.locator('.hs-ask-title').innerText(),
    'Open a file outside Test clerk’s reach?',
  );
  assert.equal(await panel(page, 'docked').count(), 0, 'nothing docks on the conversation shown');
  await visible(page, composer(page), 'the editor of the conversation on screen');
  await pastTheGuard();
  await card.getByRole('button', { name: 'Allow once' }).click();
  await daemon.waitFor(background.id, (es) => es.some((e) => e.type === 'turn.finished'));
  const closed = (await daemon.client.sessions.entries(background.id)).find(
    (e) => e.type === 'ask.closed',
  );
  assert.ok(closed && closed.type === 'ask.closed');
  assert.equal(closed.option, 'once');
  assert.deepEqual(closed.answeredBy, { kind: 'surface', id: clientSurface });
  await until(page, 'the floating card to go', async () =>
    (await panel(page, 'floating').count()) === 0 ? true : null,
  );
});
