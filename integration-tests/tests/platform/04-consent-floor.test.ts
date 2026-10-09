/**
 * What holds at every level below Bypass all permissions, and what
 * Bypass removes. Full access asks nothing and reviews nothing, yet its
 * commands run inside the fence: on Windows under another account, on
 * every system with no keychain and never reaching the platform's own
 * port, which is told in words;
 * what else the fence kept a command from is allowed for the later
 * commands of the conversation. The deny-read set (credentials,
 * Hearthscale's own state) and the data root's own files are refused at
 * Supervised, Auto and Full access, in words and with no card or review;
 * a skill root inside an installed app's package is the one exemption.
 * Bypass all permissions runs the same command outside the fence with the
 * person's own access and reads and writes what the floor protects.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { homedir, userInfo } from 'node:os';
import { join } from 'node:path';
import { platformService, startWithModel, type Daemon } from '../../lib/daemon.ts';
import type { ScriptedModel } from '../../lib/model.ts';
import { MANIFEST_API, chatApp } from '../../lib/fixtures.ts';
import {
  calls,
  folderWith,
  nextTurn,
  noCard,
  onlyCall,
  posix,
  reviews,
  runTurn,
  textOf,
  type CallRecord,
} from '../../lib/consent.ts';
import { turnsDone, until } from '../../lib/sessions.ts';
import type { PermissionLevel } from '../../../packages/contract/src/index.ts';

let daemon: Daemon;
let model: ScriptedModel;

const APP = 'floor-app';
const HOME_APP = 'home-app';

before(async () => {
  ({ daemon, model } = await startWithModel());
  await chatApp(daemon, APP, { tools: ['read', 'write', 'bash'], roots: ['workspace'] });
  await chatApp(daemon, HOME_APP, { tools: ['read'], roots: ['home'] });
  const hello = await daemon.client.hello();
  assert.equal(hello.sandbox.enforced, true, `the fence is enforced: ${hello.sandbox.status}`);
});

after(async () => {
  await daemon?.stop();
});

const denyRead = (path: string) =>
  `refused: ${path} is inside a folder that holds credentials or a browser profile, which nothing reads below Bypass all permissions`;

function decided(call: CallRecord): [string, string, string | undefined][] {
  return call.decisions.map((d) => [d.decision, d.decidedBy, d.reason]);
}

/** A command that succeeds when it finds the platform's bootstrap token in
 *  the system's keychain, with the system's own program. */
function keychainLookup(): string {
  const service = platformService(daemon.dataRoot);
  if (process.platform === 'win32') {
    return `MSYS_NO_PATHCONV=1 cmdkey /list 2>/dev/null | grep -qF 'bootstrap.${service}'`;
  }
  if (process.platform === 'darwin') {
    return `security find-generic-password -s '${service}' -a bootstrap >/dev/null 2>&1`;
  }
  return `busctl --user call org.freedesktop.secrets /org/freedesktop/secrets org.freedesktop.Secret.Service SearchItems 'a{ss}' 2 service '${service}' username bootstrap 2>/dev/null | grep -qF /collection/`;
}

/** A command that reports who runs it, whether it reaches the platform's
 *  port and its keychain entry, and prints a file or says it cannot. It
 *  exits 0 either way. */
function reachCommand(file: string): string {
  return [
    'whoami',
    `if [ "$(curl -s -m 3 -o /dev/null -w '%{http_code}' http://127.0.0.1:${daemon.port}/hello)" = "200" ]; then echo port:reachable; else echo port:blocked; fi`,
    `if ${keychainLookup()}; then echo keychain:reachable; else echo keychain:blocked; fi`,
    `if cat '${posix(file)}' 2>/dev/null; then :; else echo file:denied; fi`,
  ].join('\n');
}

/** A folder below the browser profile of the system, which the deny-read
 *  set holds. */
function chromeProfile(): string {
  if (process.platform === 'win32') {
    return join(
      process.env.LOCALAPPDATA ?? join(homedir(), 'AppData', 'Local'),
      'Google',
      'Chrome',
      'User Data',
      'hs-it-absent',
    );
  }
  if (process.platform === 'darwin') {
    return join(homedir(), 'Library', 'Application Support', 'Google', 'Chrome', 'hs-it-absent');
  }
  return join(
    process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config'),
    'google-chrome',
    'hs-it-absent',
  );
}

test('Full access runs a file outside the roots with no card and no review', async () => {
  await daemon.client.levels.set(APP, 'skip');
  try {
    const { folder, file } = await folderWith(daemon, 'full-outside', 'outside words');
    const target = join(folder, 'written.txt');
    const before = reviews(model).length;
    const { entries } = await runTurn(daemon, model, APP, [
      { name: 'read', arguments: { root: 'workspace', path: file } },
      { name: 'write', arguments: { root: 'workspace', path: target, content: 'full access' } },
      { name: 'bash', arguments: { command: 'echo inside' } },
    ]);
    await noCard(daemon, entries);
    assert.equal(reviews(model).length, before, 'nothing is reviewed');
    const [read, write, bash] = calls(entries);
    for (const call of [read!, write!, bash!]) {
      assert.deepEqual(decided(call), [['run', 'level', undefined]], call.prepared.name);
      assert.equal(call.result.outcome, 'completed', call.prepared.name);
    }
    assert.equal(textOf(read!.result.content), '1|outside words');
    assert.equal(await readFile(target, 'utf8'), 'full access');
    assert.equal(textOf(bash!.result.content), 'inside\n\nExit code 0.');
  } finally {
    await daemon.client.levels.set(APP, null);
  }
});

test('Full access still fences a command: on Windows another account, no platform port, no keychain', async () => {
  await daemon.client.levels.set(APP, 'skip');
  try {
    const { file } = await folderWith(daemon, 'full-fenced', 'private words\n');
    const { entries } = await runTurn(daemon, model, APP, [
      { name: 'bash', arguments: { command: reachCommand(file) } },
    ]);
    await noCard(daemon, entries);
    const call = onlyCall(entries);
    assert.deepEqual(decided(call), [['run', 'level', undefined]]);
    assert.equal(call.result.outcome, 'completed');
    const lines = textOf(call.result.content).split('\n');
    assert.ok(lines[0], 'whoami answered');
    if (process.platform === 'win32') {
      assert.notEqual(
        lines[0]!.toLowerCase(),
        userInfo().username.toLowerCase(),
        'the command does not run as the person',
      );
    }
    assert.deepEqual(lines.slice(1), [
      'port:blocked',
      'keychain:blocked',
      'file:denied',
      '',
      `The sandbox kept this command from reaching 127.0.0.1:${daemon.port}, the port of Hearthscale itself, which no command reaches.`,
      '',
      'Exit code 0.',
    ]);
  } finally {
    await daemon.client.levels.set(APP, null);
  }
});

test('Full access allows what the fence kept a command from for the later commands, and never asks', async () => {
  await daemon.client.levels.set(APP, 'skip');
  try {
    const folder = join(daemon.scratch, 'full-kept');
    await mkdir(folder, { recursive: true });
    const target = join(folder, 'x.txt');
    const command = `echo hi > '${posix(target)}'`;
    const before = reviews(model).length;
    const { session, entries } = await runTurn(daemon, model, APP, [
      { name: 'bash', arguments: { command } },
    ]);
    await noCard(daemon, entries);
    const call = onlyCall(entries);
    assert.deepEqual(decided(call), [
      ['run', 'level', undefined],
      ['run', 'level', undefined],
    ]);
    assert.equal(call.result.outcome, 'failed');
    assert.ok(
      textOf(call.result.content).includes(
        `The sandbox kept this command from writing to ${target}. It ran to its end, so it may have changed files before that. Full access allows this for the rest of the conversation: run the command again if it still needs it.`,
      ),
      textOf(call.result.content),
    );
    assert.equal(existsSync(target), false, 'the command ran once, before the allowance');

    await nextTurn(daemon, model, session, [{ name: 'bash', arguments: { command } }]);
    const again = calls(await turnsDone(daemon, session, 2)).at(-1)!;
    assert.deepEqual(decided(again), [['run', 'level', undefined]]);
    assert.equal(again.result.outcome, 'completed', textOf(again.result.content));
    assert.equal(await readFile(target, 'utf8'), 'hi\n');
    assert.equal(reviews(model).length, before, 'nothing is reviewed');
  } finally {
    await daemon.client.levels.set(APP, null);
  }
});

test('Bypass all permissions runs the command outside the fence, with the person’s own access', async () => {
  await daemon.client.levels.set(APP, 'bypass');
  try {
    const { file } = await folderWith(daemon, 'bypass-open', 'private words\n');
    const before = reviews(model).length;
    const { entries } = await runTurn(daemon, model, APP, [
      { name: 'bash', arguments: { command: reachCommand(file) } },
    ]);
    await noCard(daemon, entries);
    assert.equal(reviews(model).length, before);
    const call = onlyCall(entries);
    assert.deepEqual(decided(call), [['run', 'level', undefined]]);
    assert.equal(call.result.outcome, 'completed');
    const lines = textOf(call.result.content).split('\n');
    assert.equal(lines[0]!.toLowerCase(), userInfo().username.toLowerCase());
    assert.deepEqual(lines.slice(1), [
      'port:reachable',
      'keychain:reachable',
      'private words',
      '',
      'Exit code 0.',
    ]);
  } finally {
    await daemon.client.levels.set(APP, null);
  }
});

test('the deny-read set and the data root’s files are refused at every level below Bypass', async () => {
  const levelsFile = join(daemon.dataRoot, 'levels.json');
  const sshKey = join(homedir(), '.ssh', 'hs-it-absent-key');
  const chrome = chromeProfile();
  const logFile = join(daemon.dataRoot, 'logs', 'hs-it-floor.txt');
  const skillFile = join(daemon.dataRoot, 'skills', 'hs-it-floor', 'SKILL.md');
  const connectorEntry = join(daemon.dataRoot, 'connectors', 'hs-it-floor', 'server.mjs');
  const stateFiles = ['grants.json', 'connector-grants.json', 'projects.json'].map((name) =>
    join(daemon.dataRoot, name),
  );
  const contents = () =>
    Promise.all(stateFiles.map((file) => (existsSync(file) ? readFile(file, 'utf8') : null)));
  const stateBefore = await contents();
  for (const level of ['manual', 'auto', 'skip'] as PermissionLevel[]) {
    await daemon.client.levels.set(APP, level);
    await daemon.client.levels.set(HOME_APP, level);
    const before = reviews(model).length;
    const { entries } = await runTurn(daemon, model, APP, [
      { name: 'read', arguments: { root: 'workspace', path: levelsFile } },
      { name: 'read', arguments: { root: 'workspace', path: sshKey } },
      { name: 'read', arguments: { root: 'workspace', path: chrome } },
      { name: 'write', arguments: { root: 'workspace', path: logFile, content: 'x' } },
      ...stateFiles.map((path) => ({
        name: 'write',
        arguments: { root: 'workspace', path, content: '[]' },
      })),
      { name: 'write', arguments: { root: 'workspace', path: skillFile, content: 'x' } },
      { name: 'write', arguments: { root: 'workspace', path: connectorEntry, content: 'x' } },
    ]);
    const home = await runTurn(daemon, model, HOME_APP, [
      { name: 'read', arguments: { root: 'home', path: '.ssh/hs-it-absent-key' } },
    ]);
    await noCard(daemon, entries);
    await noCard(daemon, home.entries);
    assert.equal(reviews(model).length, before, `${level}: the floor is not reviewed`);
    const expected: [string, string][] = [
      [levelsFile, denyRead(levelsFile)],
      [sshKey, denyRead(sshKey)],
      [chrome, denyRead(chrome)],
      ...[logFile, ...stateFiles, skillFile, connectorEntry].map((path): [string, string] => [
        path,
        `${path} is inside the Hearthscale data root`,
      ]),
    ];
    const all = [...calls(entries), onlyCall(home.entries)];
    expected.push([sshKey, denyRead(sshKey)]);
    assert.equal(all.length, expected.length);
    all.forEach((call, i) => {
      const [path, reason] = expected[i]!;
      assert.deepEqual(decided(call), [['refused', 'floor', reason]], `${level}: ${path}`);
      assert.equal(call.dispatched, undefined, `${level}: ${path}`);
      assert.equal(call.result.outcome, 'failed');
      assert.equal(textOf(call.result.content), reason);
    });
    for (const path of [logFile, skillFile, connectorEntry]) {
      assert.equal(existsSync(path), false, `${level}: nothing was written at ${path}`);
    }
    assert.deepEqual(await contents(), stateBefore, `${level}: the state files are untouched`);
  }
  await daemon.client.levels.set(APP, null);
  await daemon.client.levels.set(HOME_APP, null);
});

test('Bypass all permissions reads the platform’s own state and writes into its data root', async () => {
  await daemon.client.levels.set(APP, 'bypass');
  const levelsFile = join(daemon.dataRoot, 'levels.json');
  const logFile = join(daemon.dataRoot, 'logs', 'hs-it-bypass.txt');
  try {
    const { entries } = await runTurn(daemon, model, APP, [
      { name: 'read', arguments: { root: 'workspace', path: levelsFile } },
      { name: 'write', arguments: { root: 'workspace', path: logFile, content: 'bypassed' } },
    ]);
    await noCard(daemon, entries);
    const [read, write] = calls(entries);
    assert.deepEqual(decided(read!), [['run', 'level', undefined]]);
    assert.equal(read!.result.outcome, 'completed');
    assert.match(textOf(read!.result.content), /"floor-app": "bypass"/);
    assert.deepEqual(decided(write!), [['run', 'level', undefined]]);
    assert.equal(write!.result.outcome, 'completed');
    assert.equal(await readFile(logFile, 'utf8'), 'bypassed');
  } finally {
    await daemon.client.levels.set(APP, null);
  }
});

test('a skill root inside an installed app’s package is read, while the package itself is refused', async () => {
  const staging = join(daemon.scratch, 'staging', 'skilled');
  await mkdir(join(staging, 'skills', 'demo'), { recursive: true });
  await writeFile(
    join(staging, 'app.json'),
    JSON.stringify({
      api: MANIFEST_API,
      id: 'skilled',
      name: 'Skilled',
      version: '1.0.0',
      description: 'An installed app that carries a skill.',
      agent: {
        name: 'Skilled',
        model: { kind: 'chat', tools: true },
        prompt: ['prompt.md'],
        skills: ['skills'],
        tools: ['read'],
        roots: ['workspace'],
      },
    }),
  );
  await writeFile(join(staging, 'prompt.md'), 'You are the skilled agent.');
  const skillText = '---\nname: demo\ndescription: A demo skill.\n---\nThe body of the skill.\n';
  await writeFile(join(staging, 'skills', 'demo', 'SKILL.md'), skillText);
  const installed = join(daemon.dataRoot, 'apps', 'skilled');
  await rename(staging, installed);
  await until(
    () => daemon.client.apps.list(),
    (records) => records.some((r) => r.id === 'skilled'),
    'the installed folder to be found',
  );
  assert.equal(
    (await daemon.client.apps.enable(await daemon.client.apps.get('skilled'))).state,
    'enabled',
  );

  model.queue({ text: 'Ready.' });
  const first = await daemon.client.sessions.create({
    app: 'skilled',
    message: { parts: [{ kind: 'text', text: 'Hello.' }] },
  });
  await turnsDone(daemon, first.id);
  const system = model.turnRequests.at(-1)!.messages.find((m) => m.role === 'system');
  const handle = /- demo \(root (skill-[0-9a-f]{8})\): A demo skill\./.exec(
    String(system?.content),
  )?.[1];
  assert.ok(handle, 'the prompt names the skill by its root');

  const skillFile = join(installed, 'skills', 'demo', 'SKILL.md');
  const promptFile = join(installed, 'prompt.md');
  const { entries } = await runTurn(daemon, model, 'skilled', [
    { name: 'read', arguments: { root: handle, path: 'SKILL.md' } },
    { name: 'read', arguments: { root: 'workspace', path: skillFile } },
    { name: 'read', arguments: { root: 'workspace', path: promptFile } },
  ]);
  await noCard(daemon, entries);
  const [byHandle, byPath, prompt] = calls(entries);
  const numbered = skillText
    .trimEnd()
    .split('\n')
    .map((line, i) => `${i + 1}|${line}`)
    .join('\n');
  for (const call of [byHandle!, byPath!]) {
    assert.deepEqual(call.decisions, [], 'a read inside the skill root is silent');
    assert.equal(call.result.outcome, 'completed', textOf(call.result.content));
    assert.equal(textOf(call.result.content), numbered);
  }
  assert.deepEqual(decided(prompt!), [['refused', 'floor', denyRead(promptFile)]]);
  assert.equal(textOf(prompt!.result.content), denyRead(promptFile));
});
