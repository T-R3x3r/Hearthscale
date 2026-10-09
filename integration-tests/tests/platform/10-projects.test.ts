/**
 * Projects: create, list, patch and delete through `/projects`, with every
 * refusal; the folder each project keeps under its app's workspace and the
 * records in `<data>/projects.json`; sessions filed into a project at
 * creation and by a patch; the `project` root a filed session reaches and
 * the instructions and `AGENTS.md` the model reads in its system message;
 * what a delete does to the project's sessions and folder; the
 * `project.changed` events; a view's reach; and a restart.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { PlatformEvent, ProjectRecord } from '../../../packages/contract/src/index.ts';
import { startDaemon, startWithModel, type Daemon } from '../../lib/daemon.ts';
import type { ScriptedModel } from '../../lib/model.ts';
import { chatApp, withPage, writeApp } from '../../lib/fixtures.ts';
import {
  fencedBlocks,
  hostView,
  isRefusal,
  runTurn,
  startSession,
  systemOf,
} from '../../lib/workspace.ts';
import { ofType, refused } from '../../lib/sessions.ts';

let daemon: Daemon;
let model: ScriptedModel;

const PROJECT_SOURCE = 'project instructions, written by the person or found in AGENTS.md';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const workspace = (app: string) => join(daemon.dataRoot, 'workspace', app);
const projectsFile = () => join(daemon.dataRoot, 'projects.json');
const stored = () =>
  JSON.parse(readFileSync(projectsFile(), 'utf8')) as Omit<ProjectRecord, 'folder'>[];
const projectEvents = (events: PlatformEvent[]) =>
  events.filter((e) => e.type === 'project.changed').length;

before(async () => {
  ({ daemon, model } = await startWithModel());
  const agent = { projects: true, tools: ['read', 'write'], roots: ['workspace'] };
  const page = withPage(['sessions']);
  await chatApp(daemon, 'atelier', agent, page.fields, page.files);
  await chatApp(daemon, 'studio', agent);
  await chatApp(daemon, 'plainapp', { tools: ['read'], roots: ['workspace'] });
  await chatApp(daemon, 'duo', agent, {
    agents: {
      helper: {
        name: 'Helper of duo',
        description: 'A second agent of duo.',
        model: { kind: 'chat', tools: true },
        prompt: ['prompt.md'],
        tools: ['read'],
        roots: ['workspace'],
      },
    },
  });
});

after(async () => {
  await daemon?.stop();
});

test('an app whose agent files sessions into projects creates one: the record, the folder, the file', async () => {
  const beforeCreate = Date.now();
  let project!: ProjectRecord;
  const events = await daemon.collectEvents(async () => {
    project = await daemon.client.projects.create('atelier', 'Garden plan');
  });
  const afterCreate = Date.now();
  assert.match(project.id, UUID);
  assert.equal(project.app, 'atelier');
  assert.equal(project.name, 'Garden plan');
  assert.equal(project.instructions, '');
  assert.ok(project.rank >= beforeCreate && project.rank <= afterCreate, 'the rank is the time');
  assert.ok(Date.parse(project.createdAt) >= beforeCreate - 1000);
  assert.equal(project.folder, join(workspace('atelier'), 'Garden plan'));
  assert.ok(statSync(project.folder).isDirectory(), 'the folder is made');
  assert.equal(projectEvents(events), 1, 'one project.changed');
  assert.deepEqual(stored(), [
    {
      id: project.id,
      app: 'atelier',
      name: 'Garden plan',
      instructions: '',
      rank: project.rank,
      createdAt: project.createdAt,
    },
  ]);
  assert.deepEqual(await daemon.client.projects.list('atelier'), [project]);
  assert.deepEqual(await daemon.client.projects.list(), [project]);
  assert.deepEqual(await daemon.client.projects.list('studio'), []);

  const raw = await daemon.raw('POST', '/projects', { app: 'atelier', name: ' Padded name ' });
  assert.equal(raw.status, 201, raw.text);
  assert.equal((raw.body as ProjectRecord).name, 'Padded name', 'the name is trimmed');
  assert.ok(existsSync(join(workspace('atelier'), 'Padded name')));

  const twin = await daemon.client.projects.create('studio', 'Garden plan');
  assert.equal(twin.folder, join(workspace('studio'), 'Garden plan'), 'names are unique per app');
  await daemon.client.projects.delete(twin.id);
});

test('creating a project is refused for bad input, an app without projects and a taken name', async () => {
  const before = readFileSync(projectsFile(), 'utf8');
  const events = await daemon.collectEvents(async () => {
    isRefusal(await daemon.raw('POST', '/projects', {}), 400, 'invalid', 'app is required');
    isRefusal(
      await daemon.raw('POST', '/projects', { app: 'atelier' }),
      400,
      'invalid',
      'name is required',
    );
    isRefusal(
      await daemon.raw('POST', '/projects', { app: 'atelier', name: '   ' }),
      400,
      'invalid',
      'name is required',
    );
    isRefusal(
      await daemon.raw('POST', '/projects', { app: 'atelier', name: 7 }),
      400,
      'invalid',
      'name is required',
    );
    await refused(
      daemon.client.projects.create('plainapp', 'Anything'),
      403,
      'refused',
      'Test plainapp does not file sessions into projects',
    );
    await refused(
      daemon.client.projects.create('ghost', 'Anything'),
      403,
      'refused',
      'ghost does not file sessions into projects',
    );
    for (const name of [
      'a/b',
      'a\\b',
      'bad:name',
      'what?',
      'star*',
      'end.',
      '..',
      'x'.repeat(81),
    ]) {
      await refused(
        daemon.client.projects.create('atelier', name),
        400,
        'invalid',
        'that is not a valid folder name',
      );
    }
    await refused(
      daemon.client.projects.create('atelier', 'tab\there'),
      400,
      'invalid',
      'that is not a valid folder name',
    );
    await refused(
      daemon.client.projects.create('atelier', 'GARDEN PLAN'),
      400,
      'invalid',
      'a project named "GARDEN PLAN" already exists',
    );
  });
  assert.equal(projectEvents(events), 0, 'a refusal changes no project');
  assert.equal(readFileSync(projectsFile(), 'utf8'), before, 'projects.json is untouched');
  assert.deepEqual(
    (await readdir(workspace('atelier'))).sort(),
    ['Garden plan', 'Padded name'],
    'no folder is made for a refused name',
  );
  assert.equal(existsSync(join(workspace('plainapp'), 'Anything')), false);
  assert.equal(existsSync(join(workspace('ghost'), 'Anything')), false);
});

test('only the default agent may declare projects: such a manifest is refused at link', async () => {
  const dir = await writeApp(
    daemon,
    {
      id: 'wrongproj',
      name: 'Wrong projects',
      version: '1.0.0',
      description: 'An app whose named agent declares projects.',
      agent: { name: 'Main', model: { kind: 'chat' } },
      agents: { side: { name: 'Side', model: { kind: 'chat' }, projects: true } },
    },
    {},
  );
  await refused(
    daemon.client.apps.dev(dir),
    403,
    'refused',
    /"agents\.side\.projects": only the default agent files sessions into projects/,
  );
  assert.deepEqual(await daemon.client.asks.list(), [], 'no link card was raised');
});

test('the list is ordered by rank, highest first, and narrowed by app', async () => {
  const first = await daemon.client.projects.create('studio', 'First');
  await new Promise((r) => setTimeout(r, 5));
  const second = await daemon.client.projects.create('studio', 'Second');
  assert.ok(second.rank > first.rank);
  assert.deepEqual(
    (await daemon.client.projects.list('studio')).map((p) => p.name),
    ['Second', 'First'],
  );
  await daemon.client.projects.patch(first.id, { rank: second.rank + 10 });
  assert.deepEqual(
    (await daemon.client.projects.list('studio')).map((p) => p.name),
    ['First', 'Second'],
  );
  const all = await daemon.client.projects.list();
  assert.deepEqual(
    all.map((p) => p.rank),
    [...all.map((p) => p.rank)].sort((a, b) => b - a),
    'every app together, highest rank first',
  );
  assert.deepEqual(new Set(all.map((p) => p.app)), new Set(['atelier', 'studio']));
  const answer = await daemon.raw('GET', '/projects?app=');
  assert.equal((answer.body as ProjectRecord[]).length, all.length, 'an empty app lists all');
  await daemon.client.projects.delete(first.id);
  await daemon.client.projects.delete(second.id);
});

test('a rename moves the folder with its files; instructions and rank are written', async () => {
  const project = await daemon.client.projects.create('atelier', 'Old name');
  await writeFile(join(project.folder, 'keep.txt'), 'kept');
  let renamed!: ProjectRecord;
  const events = await daemon.collectEvents(async () => {
    renamed = await daemon.client.projects.patch(project.id, { name: 'New name' });
  });
  assert.equal(projectEvents(events), 1);
  assert.equal(renamed.id, project.id);
  assert.equal(renamed.name, 'New name');
  assert.equal(renamed.folder, join(workspace('atelier'), 'New name'));
  assert.equal(existsSync(project.folder), false, 'the old folder is gone');
  assert.equal(readFileSync(join(renamed.folder, 'keep.txt'), 'utf8'), 'kept');

  const recased = await daemon.client.projects.patch(project.id, { name: 'NEW NAME' });
  assert.equal(recased.name, 'NEW NAME', 'a project may take its own name in another case');
  assert.ok((await readdir(workspace('atelier'))).includes('NEW NAME'));
  assert.equal(readFileSync(join(recased.folder, 'keep.txt'), 'utf8'), 'kept');

  const written = await daemon.client.projects.patch(project.id, {
    instructions: 'Write in short sentences.',
    rank: 42,
  });
  assert.equal(written.instructions, 'Write in short sentences.');
  assert.equal(written.rank, 42);
  assert.equal(written.name, 'NEW NAME');
  const both = await daemon.client.projects.patch(project.id, {
    name: 'Renamed again',
    instructions: 'Use lists.',
  });
  assert.equal(both.name, 'Renamed again');
  assert.equal(both.instructions, 'Use lists.');
  assert.equal(both.rank, 42);
  const unchanged = await daemon.client.projects.patch(project.id, {});
  assert.deepEqual(unchanged, both, 'an empty patch answers the project as it is');
  assert.deepEqual(
    stored().find((p) => p.id === project.id),
    {
      id: project.id,
      app: 'atelier',
      name: 'Renamed again',
      instructions: 'Use lists.',
      rank: 42,
      createdAt: project.createdAt,
    },
  );

  await rm(both.folder, { recursive: true, force: true });
  const remade = await daemon.client.projects.patch(project.id, { name: 'Remade' });
  assert.ok(statSync(remade.folder).isDirectory(), 'a rename makes a folder that went missing');
  await daemon.client.projects.delete(project.id);
});

test('a patch is refused for an unknown project and for bad fields, and changes nothing', async () => {
  const project = await daemon.client.projects.create('atelier', 'Steady');
  const other = await daemon.client.projects.create('atelier', 'Taken');
  const before = readFileSync(projectsFile(), 'utf8');
  const events = await daemon.collectEvents(async () => {
    await refused(
      daemon.client.projects.patch('00000000-0000-4000-8000-000000000000', { name: 'x' }),
      404,
      'not-found',
      'no such project',
    );
    await refused(
      daemon.client.projects.delete('no-such-project'),
      404,
      'not-found',
      'no such project',
    );
    const path = `/projects/${project.id}`;
    isRefusal(await daemon.raw('PATCH', path, { name: '' }), 400, 'invalid', 'name is a string');
    isRefusal(await daemon.raw('PATCH', path, { name: 5 }), 400, 'invalid', 'name is a string');
    isRefusal(
      await daemon.raw('PATCH', path, { instructions: 5 }),
      400,
      'invalid',
      'instructions is a string',
    );
    isRefusal(
      await daemon.raw('PATCH', path, { rank: 'high' }),
      400,
      'invalid',
      'rank is a number',
    );
    isRefusal(
      await daemon.raw('PATCH', path, { name: 'a/b' }),
      400,
      'invalid',
      'that is not a valid folder name',
    );
    isRefusal(
      await daemon.raw('PATCH', path, { name: 'taken', instructions: 'never written' }),
      400,
      'invalid',
      'a project named "taken" already exists',
    );
  });
  assert.equal(projectEvents(events), 0);
  assert.equal(readFileSync(projectsFile(), 'utf8'), before);
  assert.ok(existsSync(project.folder));
  await daemon.client.projects.delete(project.id);
  await daemon.client.projects.delete(other.id);
});

test('a session is filed into a project when it is created, and only into its own app’s', async () => {
  const project = await daemon.client.projects.create('studio', 'Filed at start');
  const foreign = (await daemon.client.projects.list('atelier'))[0]!;
  const session = await daemon.client.sessions.create({ app: 'studio', project: project.id });
  assert.equal(session.project, project.id);
  const created = ofType(await daemon.client.sessions.entries(session.id), 'session.created')[0]!;
  assert.equal(created.project, project.id, 'the created entry carries the project');
  assert.equal(
    (await daemon.client.sessions.list({ app: 'studio' })).find((s) => s.id === session.id)
      ?.project,
    project.id,
  );

  const count = (await daemon.client.sessions.list()).length;
  await refused(
    daemon.client.sessions.create({ app: 'studio', project: foreign.id }),
    404,
    'not-found',
    'no such project in this app',
  );
  await refused(
    daemon.client.sessions.create({ app: 'studio', project: 'no-such-project' }),
    404,
    'not-found',
    'no such project in this app',
  );
  isRefusal(
    await daemon.raw('POST', '/sessions', { app: 'studio', project: '' }),
    400,
    'invalid',
    'project names one of the app’s projects',
  );
  isRefusal(
    await daemon.raw('POST', '/sessions', { app: 'studio', project: 3 }),
    400,
    'invalid',
    'project names one of the app’s projects',
  );
  assert.equal((await daemon.client.sessions.list()).length, count, 'no session was made');
});

test('a session moves into a project and out of it by a patch', async () => {
  const project = await daemon.client.projects.create('studio', 'Moved into');
  const session = await daemon.client.sessions.create({ app: 'studio' });
  assert.equal(session.project, undefined);
  const into = await daemon.client.sessions.patch(session.id, { project: project.id });
  assert.equal(into.project, project.id);
  const harnessIn = await daemon.client.sessions.harness(session.id);
  assert.deepEqual(
    harnessIn.roots.find((r) => r.kind === 'project'),
    { handle: 'project', path: project.folder, mode: 'read-write', kind: 'project' },
  );
  const out = await daemon.client.sessions.patch(session.id, { project: null });
  assert.equal(out.project, undefined);
  const filings = ofType(await daemon.client.sessions.entries(session.id), 'session.filing');
  assert.deepEqual(
    filings.map(({ project: p, pinned, archived, rank }) => ({
      project: p,
      pinned,
      archived,
      rank,
    })),
    [
      { project: project.id, pinned: false, archived: false, rank: session.rank },
      { project: null, pinned: false, archived: false, rank: session.rank },
    ],
  );
  assert.ok(filings.every((f) => f.by.kind === 'surface' && f.origin === 'user'));
  const harnessOut = await daemon.client.sessions.harness(session.id);
  assert.equal(
    harnessOut.roots.find((r) => r.kind === 'project'),
    undefined,
  );
  isRefusal(
    await daemon.raw('PATCH', `/sessions/${session.id}`, { project: 4 }),
    400,
    'invalid',
    'project, pinned, archived or rank has the wrong type',
  );
});

test('a patch files a session only into a project of its own app', async () => {
  const foreign = await daemon.client.projects.create('atelier', 'Not for studio');
  const session = await daemon.client.sessions.create({ app: 'studio' });
  await refused(
    daemon.client.sessions.patch(session.id, { project: foreign.id }),
    404,
    'not-found',
    'no such project in this app',
  );
  await refused(
    daemon.client.sessions.patch(session.id, { project: 'no-such-project' }),
    404,
    'not-found',
    'no such project in this app',
  );
  assert.equal((await daemon.client.sessions.get(session.id)).project, undefined);
  const harness = await daemon.client.sessions.harness(session.id);
  assert.equal(
    harness.roots.find((r) => r.path === foreign.folder),
    undefined,
    'another app’s project folder never becomes a root of this session',
  );
  await daemon.client.projects.delete(foreign.id);
});

test('only the default agent’s sessions are filed into projects', async () => {
  const project = await daemon.client.projects.create('duo', 'Duo work');
  const main = await daemon.client.sessions.create({ app: 'duo', project: project.id });
  assert.equal(main.project, project.id);
  const count = (await daemon.client.sessions.list({ app: 'duo' })).length;
  const refusal = await daemon.raw('POST', '/sessions', {
    app: 'duo',
    agent: 'helper',
    project: project.id,
  });
  isRefusal(
    refusal,
    400,
    'invalid',
    'only the default agent’s conversations are filed into projects',
  );
  assert.equal((await daemon.client.sessions.list({ app: 'duo' })).length, count);
});

test('a filed session reaches the project folder and the model reads its instructions', async () => {
  const project = await daemon.client.projects.create('atelier', 'Kitchen');
  await daemon.client.projects.patch(project.id, {
    instructions: '  Answer as a chef would. MARK-INSTRUCTIONS  ',
  });
  await writeFile(join(project.folder, 'AGENTS.md'), '\nUse metric units. MARK-AGENTS\n');
  const menu = join(project.folder, 'menu.md');
  const turn = await startSession(
    daemon,
    model,
    { app: 'atelier', project: project.id },
    'Plan a menu.',
    [
      {
        toolCalls: [
          { name: 'write', arguments: { root: 'project', path: 'menu.md', content: '# Menu\n' } },
        ],
      },
      { text: 'Written.' },
    ],
  );
  assert.equal(turn.requests.length, 2);
  const system = systemOf(turn.requests[0]!);
  assert.deepEqual(fencedBlocks(system, PROJECT_SOURCE), [
    'Answer as a chef would. MARK-INSTRUCTIONS\n\nUse metric units. MARK-AGENTS',
  ]);
  assert.ok(
    system.includes(
      `- workspace: ${workspace('atelier')} (read and write)\n- project: ${project.folder} (read and write)`,
    ),
    'the roots layer lists the project root after the workspace',
  );
  const order = [
    'You are an agent running inside Hearthscale',
    'You are the test agent of atelier.',
    'The folders your file tools reach',
    `source="${PROJECT_SOURCE}"`,
  ].map((mark) => system.indexOf(mark));
  assert.ok(
    order.every((at) => at >= 0),
    `every layer is present: ${order.join(', ')}`,
  );
  assert.deepEqual(
    order,
    [...order].sort((a, b) => a - b),
    'core, app, roots, then project',
  );
  assert.equal(systemOf(turn.requests[1]!), system, 'the second round sends the same prefix');

  const result = ofType(turn.entries, 'tool.result')[0]!;
  assert.equal(result.isError, false, JSON.stringify(result.content));
  assert.equal(result.outcome, 'completed');
  assert.deepEqual(result.content, [{ kind: 'text', text: `Wrote 7 bytes to ${menu}` }]);
  assert.deepEqual(result.wrote, [menu]);
  assert.equal(
    ofType(turn.entries, 'consent.decision').length,
    0,
    'a write in the project runs silently',
  );
  assert.equal(readFileSync(menu, 'utf8'), '# Menu\n');

  const harness = await daemon.client.sessions.harness(turn.id);
  assert.deepEqual(harness.roots, [
    { handle: 'workspace', path: workspace('atelier'), mode: 'read-write', kind: 'workspace' },
    { handle: 'project', path: project.folder, mode: 'read-write', kind: 'project' },
  ]);
  assert.deepEqual(
    fencedBlocks(harness.layers.find((l) => l.name === 'project')!.text, PROJECT_SOURCE),
    ['Answer as a chef would. MARK-INSTRUCTIONS\n\nUse metric units. MARK-AGENTS'],
  );

  const renamed = await daemon.client.projects.patch(project.id, { name: 'Cuisine' });
  const after = await daemon.client.sessions.harness(turn.id);
  assert.deepEqual(
    after.roots.find((r) => r.kind === 'project'),
    {
      handle: 'project',
      path: renamed.folder,
      mode: 'read-write',
      kind: 'project',
    },
  );
  assert.equal(readFileSync(join(renamed.folder, 'menu.md'), 'utf8'), '# Menu\n');
  assert.equal((await daemon.client.sessions.get(turn.id)).project, project.id);
});

test('a session outside a project reads the workspace AGENTS.md and reaches no project root', async () => {
  await mkdir(workspace('atelier'), { recursive: true });
  await writeFile(join(workspace('atelier'), 'AGENTS.md'), 'Workspace rule. MARK-WORKSPACE');
  const loose = await startSession(daemon, model, { app: 'atelier' }, 'Hello.');
  const system = systemOf(loose.requests[0]!);
  assert.deepEqual(fencedBlocks(system, PROJECT_SOURCE), ['Workspace rule. MARK-WORKSPACE']);
  assert.ok(!system.includes('- project: '), 'no project root is listed');
  assert.ok(!system.includes('MARK-INSTRUCTIONS'));
  const harness = await daemon.client.sessions.harness(loose.id);
  assert.deepEqual(harness.roots, [
    { handle: 'workspace', path: workspace('atelier'), mode: 'read-write', kind: 'workspace' },
  ]);

  const cuisine = (await daemon.client.projects.list('atelier')).find((p) => p.name === 'Cuisine')!;
  const filed = (await daemon.client.sessions.list({ app: 'atelier' })).find(
    (s) => s.project === cuisine.id,
  )!;
  const next = await runTurn(daemon, model, filed.id, 'And a dessert.');
  const filedSystem = systemOf(next.requests[0]!);
  assert.ok(!filedSystem.includes('MARK-WORKSPACE'), 'a project reads its own AGENTS.md only');
  assert.deepEqual(fencedBlocks(filedSystem, PROJECT_SOURCE), [
    'Answer as a chef would. MARK-INSTRUCTIONS\n\nUse metric units. MARK-AGENTS',
  ]);
});

test('new instructions reach the next turn of a filed session', async () => {
  const cuisine = (await daemon.client.projects.list('atelier')).find((p) => p.name === 'Cuisine')!;
  const filed = (await daemon.client.sessions.list({ app: 'atelier' })).find(
    (s) => s.project === cuisine.id,
  )!;
  await daemon.client.projects.patch(cuisine.id, { instructions: 'Answer as a baker would.' });
  const baker = await runTurn(daemon, model, filed.id, 'Bread?');
  const system = systemOf(baker.requests[0]!);
  assert.deepEqual(fencedBlocks(system, PROJECT_SOURCE), [
    'Answer as a baker would.\n\nUse metric units. MARK-AGENTS',
  ]);
  assert.ok(!system.includes('chef'));

  await daemon.client.projects.patch(cuisine.id, { instructions: '' });
  await rm(join(cuisine.folder, 'AGENTS.md'));
  const bare = await runTurn(daemon, model, filed.id, 'Anything else?');
  const bareSystem = systemOf(bare.requests[0]!);
  assert.deepEqual(fencedBlocks(bareSystem, PROJECT_SOURCE), [], 'no text, no project layer');
  assert.ok(bareSystem.includes(`- project: ${cuisine.folder} (read and write)`));
});

test('deleting a project unfiles its sessions, keeps its folder and says so on the stream', async () => {
  const garden = await daemon.client.projects.create('studio', 'Garden');
  const other = await daemon.client.projects.create('studio', 'Other');
  await writeFile(join(garden.folder, 'plan.txt'), 'tomatoes');
  const plain = await daemon.client.sessions.create({ app: 'studio', project: garden.id });
  const pinned = await daemon.client.sessions.create({ app: 'studio', project: garden.id });
  await daemon.client.sessions.patch(pinned.id, { pinned: true, rank: 7 });
  const archived = await daemon.client.sessions.create({ app: 'studio', project: garden.id });
  await daemon.client.sessions.patch(archived.id, { archived: true });
  const elsewhere = await daemon.client.sessions.create({ app: 'studio', project: other.id });
  const elsewhereBefore = (await daemon.client.sessions.entries(elsewhere.id)).length;

  const events = await daemon.collectEvents(async () => {
    await daemon.client.projects.delete(garden.id);
  });
  assert.equal(projectEvents(events), 1);
  const members = [plain.id, pinned.id, archived.id];
  const changed = events.filter((e) => e.type === 'session.changed').map((e) => e.session);
  assert.deepEqual(new Set(changed), new Set(members));
  const filingEvents = events.flatMap((e) =>
    e.type === 'entry' && e.entry.type === 'session.filing' ? [e.entry] : [],
  );
  assert.deepEqual(
    filingEvents
      .map((f) => ({
        session: f.session,
        project: f.project,
        pinned: f.pinned,
        archived: f.archived,
        rank: f.rank,
      }))
      .sort((a, b) => a.session.localeCompare(b.session)),
    [
      { session: plain.id, project: null, pinned: false, archived: false, rank: plain.rank },
      { session: pinned.id, project: null, pinned: true, archived: false, rank: 7 },
      { session: archived.id, project: null, pinned: false, archived: true, rank: archived.rank },
    ].sort((a, b) => a.session.localeCompare(b.session)),
  );

  for (const id of members) {
    const session = await daemon.client.sessions.get(id);
    assert.equal(session.project, undefined, `${id} is filed under no project`);
    const harness = await daemon.client.sessions.harness(id);
    assert.equal(
      harness.roots.find((r) => r.kind === 'project'),
      undefined,
    );
  }
  assert.equal((await daemon.client.sessions.get(pinned.id)).pinned, true);
  assert.equal((await daemon.client.sessions.get(archived.id)).archived, true);
  assert.equal(
    (await daemon.client.sessions.entries(elsewhere.id)).length,
    elsewhereBefore,
    'a session of another project is untouched',
  );
  assert.equal((await daemon.client.sessions.get(elsewhere.id)).project, other.id);
  assert.equal(readFileSync(join(garden.folder, 'plan.txt'), 'utf8'), 'tomatoes');
  assert.equal(
    stored().some((p) => p.id === garden.id),
    false,
  );
  await refused(daemon.client.projects.delete(garden.id), 404, 'not-found', 'no such project');
  await refused(
    daemon.client.sessions.create({ app: 'studio', project: garden.id }),
    404,
    'not-found',
    'no such project in this app',
  );

  const again = await daemon.client.projects.create('studio', 'Garden');
  assert.notEqual(again.id, garden.id);
  assert.equal(again.folder, garden.folder);
  assert.equal(
    readFileSync(join(again.folder, 'plan.txt'), 'utf8'),
    'tomatoes',
    'a new project of the same name finds the folder as it was left',
  );
});

test('a view reads and changes its own app’s projects and no other app’s', async () => {
  const view = await hostView(daemon, 'atelier');
  const listed = await daemon.raw('GET', view.path('/projects?app=studio'));
  assert.equal(listed.status, 200, listed.text);
  const projects = listed.body as ProjectRecord[];
  assert.ok(projects.length > 0);
  assert.ok(
    projects.every((p) => p.app === 'atelier'),
    'a view lists its own app only',
  );
  const target = projects[0]!;
  const made = await daemon.raw('POST', view.path('/projects'), {
    app: 'atelier',
    name: 'By view',
  });
  assert.equal(made.status, 201, made.text);
  const mine = made.body as ProjectRecord;
  assert.equal(mine.app, 'atelier');
  const patched = await daemon.raw('PATCH', view.path(`/projects/${mine.id}`), {
    instructions: 'Written by the view.',
  });
  assert.equal(patched.status, 200, patched.text);
  assert.equal((patched.body as ProjectRecord).instructions, 'Written by the view.');
  const deleted = await daemon.raw('DELETE', view.path(`/projects/${mine.id}`));
  assert.deepEqual(deleted.body, { deleted: true });

  const theirs = await daemon.client.projects.create('studio', 'Not the view’s');
  const scope = 'a view reaches its own app only';
  isRefusal(
    await daemon.raw('POST', view.path('/projects'), { app: 'studio', name: 'By view' }),
    403,
    'scope',
    scope,
  );
  isRefusal(
    await daemon.raw('PATCH', view.path(`/projects/${theirs.id}`), { instructions: 'x' }),
    403,
    'scope',
    scope,
  );
  isRefusal(await daemon.raw('DELETE', view.path(`/projects/${theirs.id}`)), 403, 'scope', scope);
  assert.deepEqual(
    (await daemon.client.projects.list('studio')).find((p) => p.id === theirs.id),
    theirs,
  );
  await daemon.client.projects.delete(theirs.id);
  isRefusal(await daemon.raw('GET', '/projects', undefined, 'not-a-token'), 401, 'unauthorized');
  assert.deepEqual(
    (await daemon.client.projects.list('atelier')).find((p) => p.id === target.id),
    target,
  );
});

test('projects and the sessions filed in them survive a restart', async () => {
  const projectsBefore = await daemon.client.projects.list();
  const sessionsBefore = await daemon.client.sessions.list();
  const dataRoot = daemon.dataRoot;
  await daemon.stop({ keep: true });
  daemon = await startDaemon({ dataRoot });
  assert.deepEqual(await daemon.client.projects.list(), projectsBefore);
  const sessionsAfter = await daemon.client.sessions.list();
  assert.deepEqual(
    sessionsAfter.map((s) => [s.id, s.project ?? null]).sort(),
    sessionsBefore.map((s) => [s.id, s.project ?? null]).sort(),
  );
});
