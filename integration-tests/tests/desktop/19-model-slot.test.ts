/**
 * A view's model slot: the view places a slot for a kind of model its app
 * runs, and the shell draws its own model picker there with the app's
 * models of that kind. A pick sets the app's model of that kind, the
 * choice the platform's models answer names, and the slot follows that
 * choice when it changes elsewhere.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Locator } from 'playwright-core';
import { startWithModel, type Daemon } from '../../lib/daemon.ts';
import { linkApp, writeApp } from '../../lib/fixtures.ts';
import { FakeProvider } from '../../lib/providers.ts';
import { until as listed } from '../../lib/extensions.ts';
import { launchDesktop, until, visible, type Desktop } from '../../lib/desktop.ts';

let daemon: Daemon;
let desktop: Desktop;
const fake = new FakeProvider(['m-a', 'm-b']);

/** The view of the chooser app: a model slot for its chat models across
 *  the top of the page. */
const CHOOSER_PAGE = `import {
  App,
  McpUiMessageResultSchema as Answer,
  PostMessageTransport,
} from '@modelcontextprotocol/ext-apps';

const app = new App({ name: 'Chooser', version: '1.0.0' }, {}, { autoResize: false });
await app.connect(new PostMessageTransport(window.parent, window.parent));
await app.request(
  {
    method: 'hearthscale/ui/slots',
    params: {
      slots: [
        {
          id: 'picker',
          kind: 'model',
          model: 'chat',
          insets: { left: 0, top: 0, right: 0, bottom: Math.max(0, innerHeight - 48) },
        },
      ],
    },
  },
  Answer,
);
`;

/** The card the app runs chat on, as the platform's models answer it. */
async function chosen(): Promise<string | null> {
  const choice = (await daemon.client.models.list()).appEffective.chooser?.chat;
  return choice && choice.card !== null ? choice.card : null;
}

before(async () => {
  ({ daemon } = await startWithModel());
  await fake.start();
  await daemon.client.providers.create({
    kind: 'openai-compatible',
    label: 'Slot Fake',
    baseUrl: fake.openai,
    contextTokens: 8192,
    tools: true,
  });
  await listed('the fake provider’s cards', async () => {
    const cards = (await daemon.client.models.list()).cards.map((c) => c.id);
    return cards.includes('slot-fake/m-a') && cards.includes('slot-fake/m-b');
  });
  await linkApp(
    daemon,
    await writeApp(
      daemon,
      {
        id: 'chooser',
        name: 'Test chooser',
        version: '1.0.0',
        description: 'An app whose view lets the person choose its chat model.',
        environment: { kind: 'process' },
        models: { chat: { required: false } },
        surfaces: [
          {
            id: 'main',
            kind: 'view',
            title: 'chooser',
            entry: 'views/main.js',
            placements: ['rail'],
          },
        ],
      },
      { 'views/main.js': CHOOSER_PAGE },
    ),
  );
  await daemon.client.models.setAppCard('chooser', 'chat', 'slot-fake/m-a');
  desktop = await launchDesktop({ dataRoot: daemon.dataRoot });
});

after(async () => {
  await desktop?.close();
  await daemon?.stop();
  await fake.close();
});

test('a view’s model slot shows the shell’s picker on the app’s model, a pick sets the app’s model of that kind, and the slot follows a change made elsewhere', async () => {
  const page = desktop.page;
  const plate = page.locator('.hs-rail-plate[aria-label="chooser"]');
  await until(page, 'the chooser plate', async () => ((await plate.count()) === 1 ? true : null));
  await plate.click();
  const trigger: Locator = page.locator('.hs-slot[data-kind="model"] .hs-model-trigger');
  await visible(page, trigger, 'the picker in the model slot');
  await until(page, 'the app’s model on the trigger', async () =>
    (await trigger.innerText()).includes('m-a') ? true : null,
  );

  await trigger.click();
  const row = page.locator('.hs-picker-row', { hasText: 'm-b' });
  await visible(page, row, 'the other model in the picker');
  assert.ok(
    (await page.locator('.hs-picker-row').allInnerTexts()).some((t) => t.includes('m-a')),
    'the picker lists the app’s models of the kind',
  );
  await row.click();
  await until(page, 'the pick to set the app’s model', async () =>
    (await chosen()) === 'slot-fake/m-b' ? true : null,
  );
  const choice = (await daemon.client.models.list()).appEffective.chooser?.chat;
  assert.ok(choice && choice.card !== null && choice.source === 'app', JSON.stringify(choice));
  await until(page, 'the trigger to show the pick', async () =>
    (await trigger.innerText()).includes('m-b') ? true : null,
  );

  await daemon.client.models.setAppCard('chooser', 'chat', 'slot-fake/m-a');
  await until(page, 'the slot to follow the choice made elsewhere', async () =>
    (await trigger.innerText()).includes('m-a') ? true : null,
  );
});
