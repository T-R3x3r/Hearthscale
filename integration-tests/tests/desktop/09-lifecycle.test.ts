/**
 * The client's two lives with a daemon. Attached to one another process
 * started: when it stops, every window shows the notice that names it and
 * the chat rests; the client starts no daemon of its own, and Restart
 * attaches to the daemon once it is back, where the window works again.
 * With no daemon on its data root: the client starts the platform as a
 * child, the discovery file names that child, a crash of the child shows
 * the notice and only Restart starts it again, and the quit stops the
 * child and removes the discovery file, leaving nothing behind.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import {
  forgetSecrets,
  platformService,
  startDaemon,
  startWithModel,
  type Daemon,
} from '../../lib/daemon.ts';
import { ScriptedModel } from '../../lib/model.ts';
import { chatApp } from '../../lib/fixtures.ts';
import { requireFrom } from '../../lib/repo.ts';
import {
  alive,
  composer,
  launchDesktop,
  sendMessage,
  until,
  visible,
  type Desktop,
} from '../../lib/desktop.ts';
import type { DiscoveryFile } from '../../../packages/contract/src/index.ts';

const keyring = requireFrom('apps/hearthp')('@napi-rs/keyring') as {
  Entry: new (service: string, account: string) => { getPassword(): string | null };
};

let first: Daemon;
let second: Daemon | null = null;
let secondModel: ScriptedModel | null = null;
let desktop: Desktop | null = null;
let dataRoot: string;

before(async () => {
  ({ daemon: first } = await startWithModel());
  dataRoot = first.dataRoot;
  await chatApp(first, 'steady');
});

after(async () => {
  await desktop?.close();
  await second?.stop();
  await secondModel?.close();
  if (first.process.exitCode === null) await first.stop();
});

async function readDiscovery(root: string): Promise<DiscoveryFile | null> {
  try {
    return JSON.parse(await readFile(join(root, 'hearthp.json'), 'utf8')) as DiscoveryFile;
  } catch {
    return null;
  }
}

const notice = (page: Page) => page.locator('.hs-window-notice[role="alert"]');

async function daemonState(page: Page) {
  return page.evaluate(() => window.hearthscale.platform.daemon());
}

test('the notice names the external daemon once it stops, and the client starts none', async () => {
  desktop = await launchDesktop({ dataRoot });
  const page = desktop.page;
  await desktop.waitForLog(/attached to the daemon on /);
  await visible(page, composer(page), 'the chat composer');
  assert.equal(await notice(page).count(), 0, 'no notice while the daemon runs');
  const url = first.url;

  await first.stop({ keep: true });
  assert.equal(await readDiscovery(dataRoot), null, 'the stopped daemon removed its file');
  const shown = await visible(page, notice(page), 'the stopped notice');
  const words = `The platform on ${url} stopped answering.`;
  assert.equal(await shown.locator('.hs-window-notice-text').innerText(), words);
  await visible(page, shown.getByRole('button', { name: 'Restart' }), 'the Restart press');
  assert.deepEqual(await daemonState(page), { kind: 'stopped', reason: words });

  // Nothing starts a daemon behind the person's back.
  await new Promise((r) => setTimeout(r, 3000));
  assert.equal(await readDiscovery(dataRoot), null, 'no daemon was started on the data root');
  assert.equal(
    desktop.log.some((l) => /started the daemon on /.test(l)),
    false,
    'the client started no daemon of its own',
  );
  assert.equal(await notice(page).count(), 1, 'the notice stays');
});

test('Restart attaches to the daemon once it is back, and the window works again', async () => {
  assert.ok(desktop);
  const page = desktop.page;
  secondModel = await new ScriptedModel().start();
  second = await startDaemon({ dataRoot });
  const scripted = (await second.client.providers.list()).find((p) => p.label === 'Scripted');
  assert.ok(scripted, 'the provider record survived the restart');
  await second.client.providers.update(scripted.id, { baseUrl: secondModel.url });
  const hello = await second.client.hello();
  assert.deepEqual(
    hello.attachments.map((a) => a.id),
    [second.surfaceId],
    'the client does not attach again on its own',
  );
  assert.equal(await notice(page).count(), 1, 'the notice waits for the person');

  await notice(page).getByRole('button', { name: 'Restart' }).click();
  await until(page, 'the attach to the returned daemon', async () =>
    desktop!.log.some((l) => l.trim() === `attached to the daemon on ${second!.url}`) ? true : null,
  );
  await until(page, 'the notice to go', async () =>
    (await notice(page).count()) === 0 ? true : null,
  );
  assert.deepEqual(await daemonState(page), {
    kind: 'running',
    url: second.url,
    instanceId: hello.instanceId,
    owned: false,
  });
  await until(page, 'the client’s new attachment', async () => {
    const now = await second!.client.hello();
    return now.attachments.length === 2 ? true : null;
  });
  assert.equal(
    desktop.log.some((l) => /started the daemon on /.test(l)),
    false,
    'it attached rather than starting its own',
  );

  await visible(page, page.locator('.hs-app-row', { hasText: 'steady' }), 'the app row');
  await visible(page, composer(page), 'the composer');
  secondModel.queue({ text: 'Back and answering.' });
  await sendMessage(page, 'Are you back?');
  await until(page, 'the answer after the restart', async () => {
    const answers = await page.locator('.hs-assistant-turn .hs-assistant-text').allInnerTexts();
    return answers.at(-1)?.trim() === 'Back and answering.' ? true : null;
  });
  const sessions = await second.client.sessions.list({ app: 'steady' });
  assert.equal(sessions.length, 1);
  await desktop.close();
  desktop = null;
});

/** A client on an empty data root of its own; cleaned up whatever happens. */
async function withOwnPlatform(run: (root: string) => Promise<void>): Promise<void> {
  const base = await mkdtemp(join(tmpdir(), 'hs-own-'));
  const root = join(base, 'platform');
  try {
    await run(root);
  } finally {
    await desktop?.close();
    desktop = null;
    const left = await readDiscovery(root);
    if (left && alive(left.pid)) process.kill(left.pid);
    forgetSecrets(root);
    for (let i = 0; i < 20; i++) {
      try {
        await rm(base, { recursive: true, force: true });
        break;
      } catch {
        await new Promise((r) => setTimeout(r, 300));
      }
    }
  }
}

test('with no daemon on its data root the client starts one, and its quit stops it', async () => {
  await withOwnPlatform(async (root) => {
    desktop = await launchDesktop({ dataRoot: root });
    const page = desktop.page;
    const line = await desktop.waitForLog(/started the daemon on /, 60_000);
    const url = /started the daemon on (http:\/\/127\.0\.0\.1:\d+)/.exec(line)![1]!;
    const file = await readDiscovery(root);
    assert.ok(file, 'the child wrote its discovery file');
    assert.equal(url, `http://127.0.0.1:${file.port}`);
    assert.ok(alive(file.pid), 'the child runs');
    const answer = (await (await fetch(`${url}/hello`)).json()) as { instanceId: string };
    assert.equal(answer.instanceId, file.instanceId);
    assert.deepEqual(await daemonState(page), {
      kind: 'running',
      url,
      instanceId: file.instanceId,
      owned: true,
    });
    assert.ok(
      new keyring.Entry(platformService(root), 'bootstrap').getPassword(),
      'the child minted the bootstrap token of this data root',
    );
    await visible(page, page.locator('.hs-empty-view-title'), 'the empty window');
    assert.equal(await page.locator('.hs-empty-view-title').innerText(), 'No apps yet');
    assert.equal(
      await page.locator('.hs-sidebar-empty span').innerText(),
      'Install your first app from the Marketplace.',
    );

    const { clean } = await desktop.quit();
    assert.equal(clean, true, 'the client quit within the bound');
    await until(
      page,
      'the child to end',
      async () => (!alive(file.pid) ? true : null),
      30_000,
    ).catch(() => {
      throw new Error(`the child ${file.pid} outlived the quit`);
    });
    assert.equal(existsSync(join(root, 'hearthp.json')), false, 'the discovery file is removed');
    const closed = await fetch(`${url}/hello`).then(
      () => 'answered',
      () => 'closed',
    );
    assert.equal(closed, 'closed', 'nothing listens on the port');
  });
});

test('a crash of the owned daemon shows the notice, and only Restart starts it again', async () => {
  await withOwnPlatform(async (root) => {
    desktop = await launchDesktop({ dataRoot: root });
    const page = desktop.page;
    await desktop.waitForLog(/started the daemon on /, 60_000);
    const crashed = await readDiscovery(root);
    assert.ok(crashed);
    await visible(page, page.locator('.hs-empty-view-title'), 'the empty window');

    process.kill(crashed.pid);
    const shown = await visible(page, notice(page), 'the crash notice');
    const reason = await shown.locator('.hs-window-notice-text').innerText();
    assert.match(reason, /^The platform stopped with exit code 1(\.|: .+)$/);
    assert.deepEqual(await daemonState(page), { kind: 'stopped', reason });
    await new Promise((r) => setTimeout(r, 3000));
    assert.equal(
      desktop.log.filter((l) => /started the daemon on /.test(l)).length,
      1,
      'a crash is not restarted on its own',
    );

    await shown.getByRole('button', { name: 'Restart' }).click();
    await until(page, 'a second start', async () =>
      desktop!.log.filter((l) => /started the daemon on /.test(l)).length === 2 ? true : null,
    );
    await until(page, 'the notice to go', async () =>
      (await notice(page).count()) === 0 ? true : null,
    );
    const restarted = await readDiscovery(root);
    assert.ok(restarted && restarted.pid !== crashed.pid, 'a new child holds the data root');
    assert.ok(alive(restarted.pid));
    const state = await daemonState(page);
    assert.equal(state.kind === 'running' && state.owned, true);
    assert.equal(state.kind === 'running' && state.instanceId, restarted.instanceId);

    await desktop.quit();
    await until(page, 'the restarted child to end', async () =>
      !alive(restarted.pid) ? true : null,
    );
    assert.equal(existsSync(join(root, 'hearthp.json')), false);
  });
});
