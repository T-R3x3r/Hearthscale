/**
 * An app's speech model on its page, against a stand-in of this computer's
 * Server that answers its greeting, its library, its Discover and each model's
 * settings. A card holds only the repository it came from, so a repository whose
 * name starts its own is suggested, and the card keeps the facts of its own. A
 * search or a listing that failed runs again when a menu opens, a search's words
 * go when it runs, and a search that answered does not run again. Picks of
 * languages in a row search once. The hardware of a model shows only once that
 * model's settings answered. An introduction card finds the best model of a kind
 * through the task that lists the kind, and a manifest that names a kind no task
 * lists is refused. A wheel scrolls the languages menu. The tool an app names for a kind says what the app recommends:
 * the menu shows its words in its order, and an app with no such tool has no words.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { RequestListener } from 'node:http';
import { startDaemon, type Daemon } from '../../lib/daemon.ts';
import { MANIFEST_API, linkApp, writeApp } from '../../lib/fixtures.ts';
import { launchDesktop, openSettings, until, visible, type Desktop } from '../../lib/desktop.ts';
import { CONTRACT_VERSION, parseManifest } from '../../../packages/contract/src/index.ts';

/** The model in use, a file of `pub/whisper-turbo`, and another one. */
const TURBO = 'pub/whisper-turbo-0123456789ab';
const OTHER = 'pub/other-abcdef012345';
/** How long the settings of `OTHER` take to answer, in milliseconds. */
const OTHER_SETTINGS_MS = 2_000;
/** The name each repository's one file goes by. */
const FILES: Record<string, string> = {
  'pub/whisper': 'Whisper file',
  'pub/whisper-turbo': 'Turbo file',
  'pub/chatty': 'Chatty file',
};

/** More languages than the menu shows at once. */
const LANGUAGES =
  'en de fr es it pt nl sv da no fi pl cs sk sl hu ro bg el tr ru uk ar he hi ja ko zh vi th'.split(
    ' ',
  );

const factsOf = (errors: Record<string, number>) => ({
  languages: LANGUAGES,
  errors,
  seconds: 1,
  processorSeconds: 1,
  translates: null,
  detects: null,
});

const rowOf = (id: string, label: string, repository: string, errors: Record<string, number>) => ({
  id,
  label,
  identity: { publisher: 'pub', repository },
  role: 'transcription',
  sizeBytes: 1_000,
  capabilities: {
    vision: false,
    tools: false,
    reasoning: false,
    tasks: ['automatic-speech-recognition'],
    speech: factsOf(errors),
  },
  jobs: {},
  state: 'present',
});

const repositoryOf = (repo: string, errors: Record<string, number>) => ({
  identity: { publisher: 'pub', repository: repo },
  formats: ['gguf'],
  tasks: ['automatic-speech-recognition'],
  repo,
  author: 'pub',
  downloads: 1_000,
  likes: 1,
  gated: false,
  vision: false,
  tools: false,
  reasoning: false,
  speech: factsOf(errors),
});

const listingOf = (repo: string) => ({
  repo,
  model: repositoryOf(repo, {}),
  files: 1,
  fileToTake: `${FILES[repo]}.gguf`,
  candidates: [
    {
      id: `${repo}-000000000000`,
      name: FILES[repo],
      path: `${FILES[repo]}.gguf`,
      quantization: 'Q8_0',
      sizeBytes: 1_000,
      engine: 'transcribe.cpp',
      verifiable: true,
      components: [],
      requires: [],
      offers: [],
      projector: false,
      projectorOptions: [],
      role: 'transcription',
      format: 'gguf',
    },
  ],
  companions: [],
  capabilities: { vision: false, tools: false, reasoning: false, tasks: [] },
});

/** The searches and the listings the stand-in was asked for, and how many of
 *  the next ones it fails. */
const searches: URLSearchParams[] = [];
const listings: string[] = [];
let failSearches = 0;
let failListings = 0;

const engine: RequestListener = (req, res) => {
  req.resume();
  const { pathname, searchParams } = new URL(req.url ?? '/', 'http://stand-in');
  const json = (status: number, body: unknown) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  if (pathname === '/hello') {
    json(200, { contractVersion: CONTRACT_VERSION, serverId: 'stand-in' });
  } else if (pathname === '/control/events') {
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.flushHeaders();
  } else if (pathname === '/control/models') {
    json(200, {
      models: [
        rowOf(TURBO, 'Turbo in use', 'pub/whisper-turbo', { en: 4 }),
        rowOf(OTHER, 'Other model', 'pub/other', {}),
      ],
      recommended: {},
    });
  } else if (pathname === '/control/discover') {
    searches.push(searchParams);
    if (failSearches > 0) {
      failSearches -= 1;
      json(429, { error: { message: 'Hugging Face answered 429' } });
    } else if (searchParams.get('task') === 'text') {
      json(200, [repositoryOf('pub/chatty', {})]);
    } else {
      json(200, [
        repositoryOf('pub/whisper', { en: 30 }),
        repositoryOf('pub/whisper-turbo', { en: 4 }),
      ]);
    }
  } else if (pathname.startsWith('/control/discover/')) {
    const repo = pathname.slice('/control/discover/'.length);
    listings.push(repo);
    if (failListings > 0) {
      failListings -= 1;
      json(500, { error: { message: 'Hugging Face did not answer' } });
    } else {
      json(200, listingOf(repo));
    }
  } else if (pathname.endsWith('/settings') && pathname.startsWith('/local/models/')) {
    const settings = {
      overrides: { audio: pathname.includes(TURBO) ? { hardware: 'cpu' } : {} },
      unavailableSettings: {},
      unavailableValues: {},
      files: [],
      hardware: [],
    };
    setTimeout(() => json(200, settings), pathname.includes(OTHER) ? OTHER_SETTINGS_MS : 0);
  } else {
    res.writeHead(404);
    res.end();
  }
};

/** What the app that recommends answers, and each search its tool was given. */
const RECOMMENDS_BACKEND = `
const asked = [];
export default {
  tools: {
    recommend_models(input) {
      asked.push(input);
      return {
        recommended: input.languages.includes('en')
          ? [
              { repo: 'pub/whisper', word: 'Sounds best' },
              { repo: 'pub/whisper-turbo', word: 'Second choice' },
            ]
          : [],
      };
    },
    recommend_asked: () => ({ asked }),
  },
};
`;

let daemon: Daemon;
let desktop: Desktop;

before(async () => {
  daemon = await startDaemon();
  await linkApp(
    daemon,
    await writeApp(
      daemon,
      {
        id: 'chooser',
        name: 'Chooser',
        version: '1.0.0',
        description: 'An app that recommends its speech models.',
        environment: { kind: 'process' },
        models: { transcription: { required: false, recommend: 'recommend_models' } },
        tools: [
          {
            name: 'recommend_models',
            title: 'Recommend models',
            description: 'Says which of the models the app recommends.',
            input: { type: 'object', additionalProperties: true },
            mutating: false,
            outbound: false,
            visibility: ['app'],
          },
          {
            name: 'recommend_asked',
            title: 'What was asked',
            description: 'The searches the recommendation was given.',
            input: { type: 'object', properties: {} },
            mutating: false,
            outbound: false,
          },
        ],
        capabilities: { tools: ['recommend_asked'] },
      },
      { 'backend.js': RECOMMENDS_BACKEND },
    ),
  );
  await linkApp(
    daemon,
    await writeApp(daemon, {
      id: 'speaker',
      name: 'Speaker',
      version: '1.0.0',
      description: 'An app that runs a speech model.',
      models: { transcription: { required: false } },
    }),
  );
  desktop = await launchDesktop({ dataRoot: daemon.dataRoot, engine });
  await until(desktop.page, 'this computer’s Server to answer', async () =>
    (await daemon.client.models.servers()).find((server) => server.here)?.status === 'ready'
      ? true
      : null,
  );
  await daemon.client.models.setAppCard('speaker', 'transcription', `hearthd/${TURBO}`);
  await daemon.client.models.setAppLanguages('speaker', ['en']);
  await daemon.client.models.setAppLanguages('chooser', ['en']);
});

after(async () => {
  await desktop?.close();
  await daemon?.stop();
});

/** Opens the app's page anew, with nothing asked yet. */
async function openPage(): Promise<void> {
  await openSettings(desktop.page, 'General');
  await openSettings(desktop.page, 'Speaker');
}

const trigger = () => desktop.page.locator('[data-row="model-transcription"] .hs-model-trigger');
const pickerRow = (words: string) => desktop.page.locator('.hs-picker-row', { hasText: words });

async function openMenu(): Promise<void> {
  await trigger().click();
  await visible(desktop.page, desktop.page.locator('.hs-picker'), 'the menu of the speech model');
}

async function closeMenu(): Promise<void> {
  await desktop.page.keyboard.press('Escape');
  await until(desktop.page, 'the menu to close', async () =>
    (await desktop.page.locator('.hs-picker').count()) === 0 ? true : null,
  );
}

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

test('a repository whose name starts a card’s is suggested, and the card keeps its own facts', async () => {
  await openPage();
  await openMenu();
  await visible(desktop.page, pickerRow('Whisper file'), 'the suggestion of pub/whisper');
  const own = await pickerRow('Turbo in use').innerText();
  assert.match(own, /4\.0% errors/);
  assert.doesNotMatch(own, /30\.0% errors/);
  assert.ok(!listings.includes('pub/whisper-turbo'), 'the repository of a card is not read');
  await closeMenu();
});

test('a wheel over the languages menu scrolls its list', async () => {
  const page = desktop.page;
  await openPage();
  await page.locator('[data-row="model-languages"] button').first().click();
  const list = page.locator('.hs-multi-select-list');
  await visible(page, list, 'the languages menu');
  const box = (await list.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 300);
  await until(page, 'the list to scroll', async () =>
    (await list.evaluate((element) => element.scrollTop)) > 0 ? true : null,
  );
  await page.keyboard.press('Escape');
});

test('the menu shows what the app recommends, in its order and in its words', async () => {
  const page = desktop.page;
  await openSettings(page, 'General');
  await openSettings(page, 'Chooser');
  await openMenu();
  const best = pickerRow('Whisper file');
  await visible(page, best, 'the model the app recommends most');
  await until(page, 'the word of the app', async () =>
    /Sounds best/.test(await best.innerText()) ? true : null,
  );
  const asked = (await daemon.client.capabilities.call('chooser', 'chooser_recommend_asked', {}))
    .structured as unknown as { asked: { languages: string[]; models: { repo: string }[] }[] };
  const search = asked.asked.at(-1)!;
  assert.deepEqual(search.languages, ['en']);
  assert.deepEqual(
    search.models.map(({ repo }) => repo),
    ['pub/whisper', 'pub/whisper-turbo'],
  );
  await closeMenu();
  await openPage();
  await openMenu();
  await visible(page, pickerRow('Whisper file'), 'the suggestion of an app with no such tool');
  assert.doesNotMatch(await pickerRow('Whisper file').innerText(), /Sounds best/);
  await closeMenu();
});

test('a search that failed runs again when a menu opens, and its words go', async () => {
  const page = desktop.page;
  await openPage();
  failSearches = 1;
  const from = searches.length;
  await openMenu();
  const words = page.getByText(/Hugging Face answered 429/);
  await visible(page, words, 'why the search failed');
  await closeMenu();
  assert.equal(searches.length, from + 1);

  await openMenu();
  await until(page, 'the search to run again', async () =>
    searches.length === from + 2 ? true : null,
  );
  await until(page, 'its words to go', async () => ((await words.count()) === 0 ? true : null));
  await visible(page, pickerRow('Whisper file'), 'what the second search found');
  await closeMenu();

  await openMenu();
  await closeMenu();
  assert.equal(searches.length, from + 2, 'a search that answered does not run again');
});

test('a repository that did not read is read again when a menu opens', async () => {
  const page = desktop.page;
  await openPage();
  failListings = 1;
  const from = listings.length;
  await openMenu();
  await until(page, 'the repository to be asked for', async () =>
    listings.length === from + 1 ? true : null,
  );
  await sleep(300);
  assert.equal(await pickerRow('Whisper file').count(), 0, 'no listing, no suggestion');
  await closeMenu();

  await openMenu();
  await visible(page, pickerRow('Whisper file'), 'the suggestion once its repository reads');
  assert.equal(listings.length, from + 2);
  await closeMenu();
});

test('picks of languages in a row search once, for all of them', async () => {
  const page = desktop.page;
  await openPage();
  await openMenu();
  await visible(page, pickerRow('Whisper file'), 'what the first search found');
  await closeMenu();

  const from = searches.length;
  await page.getByRole('button', { name: 'Languages' }).click();
  await visible(page, page.locator('.hs-multi-select-menu'), 'the menu of languages');
  await page.evaluate(async () => {
    for (const name of ['German', 'French']) {
      const item = [...document.querySelectorAll<HTMLElement>('.hs-multi-select-list [role]')].find(
        (one) => one.textContent?.includes(name),
      );
      if (!item) throw new Error(`no row of ${name}`);
      item.click();
      await new Promise((done) => setTimeout(done, 50));
    }
  });
  await until(page, 'the search', async () => (searches.length > from ? true : null));
  await sleep(1_000);
  assert.equal(searches.length, from + 1);
  assert.equal(searches.at(-1)?.get('language'), 'en,de,fr');
  await page.keyboard.press('Escape');
  await daemon.client.models.setAppLanguages('speaker', ['en']);
});

test('the hardware of a model shows only once that model’s settings answered', async () => {
  const page = desktop.page;
  await openPage();
  const hardware = page.locator('[data-row="speech-hardware"]');
  await visible(page, hardware, 'the hardware of the model in use');
  await openMenu();
  await pickerRow('Other model').click();
  await until(page, 'the other model in the picker', async () =>
    (await trigger().innerText()).includes('Other model') ? true : null,
  );
  assert.equal(await hardware.count(), 0, 'no row holds the settings of the last model');
  await visible(page, hardware, 'the hardware of the other model');
});

test('an introduction card finds the best model of a kind through its task, and a kind no task lists is refused', async () => {
  const page = desktop.page;
  const introduced = (id: string, best: string) => ({
    id,
    name: `Introduced ${id}`,
    version: '1.0.0',
    description: 'An app that offers the best model of a kind.',
    models: { [best]: { required: false } },
    onboarding: {
      version: 1,
      cards: [{ title: 'Download a model.', text: 'It fits you.', download: { best } }],
    },
  });
  const words =
    /the onboarding card "Download a model\." asks for the best upscale model, which no search lists/;
  const nobody = introduced('nobody', 'upscale');
  await assert.rejects(daemon.client.apps.dev(await writeApp(daemon, nobody)), words);
  assert.throws(() => parseManifest({ api: MANIFEST_API, ...nobody }), words);

  await linkApp(daemon, await writeApp(daemon, introduced('talker', 'chat')));
  const card = page.locator('.hs-walk-card[role="dialog"]');
  await visible(page, card, 'the introduction');
  await until(page, 'the search of the task that lists chat models', async () =>
    searches.at(-1)?.get('task') === 'text' ? true : null,
  );
  await visible(page, card.getByText('Chatty file'), 'the model found');
});
