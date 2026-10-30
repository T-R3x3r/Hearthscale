/**
 * Apps written on the fly for a test: a folder with its manifest and the
 * files it names, linked into a daemon the way `hearthscale dev` links a
 * folder (the link raises a card that the test answers as the person).
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { MANIFEST_API, type Ask, type AppRecord } from '../../packages/contract/src/index.ts';
import type { Daemon } from './daemon.ts';

export { MANIFEST_API };

/** Writes an app folder in the daemon's scratch folder; answers its path. */
export async function writeApp(
  daemon: Daemon,
  manifest: Record<string, unknown>,
  files: Record<string, string> = {},
): Promise<string> {
  const dir = join(daemon.scratch, 'apps', String(manifest.id));
  await mkdir(dir, { recursive: true });
  await writeFile(
    join(dir, 'app.json'),
    JSON.stringify({ api: MANIFEST_API, ...manifest }, null, 2),
  );
  for (const [name, text] of Object.entries(files)) {
    await mkdir(dirname(join(dir, name)), { recursive: true });
    await writeFile(join(dir, name), text);
  }
  return dir;
}

/** Answers the first open card that matches, as the person would. */
export async function answerAsk(
  daemon: Daemon,
  match: (ask: Ask) => boolean,
  answer: { allow: boolean; option?: string; path?: string },
  ms = 30_000,
): Promise<Ask> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const ask = (await daemon.client.asks.list()).find(match);
    if (ask) {
      await daemon.client.asks.answer(ask.id, answer);
      return ask;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('no matching card opened');
}

/** Links a folder as an app and answers the link card with yes. */
export async function linkApp(daemon: Daemon, dir: string): Promise<AppRecord> {
  const linking = daemon.client.apps.dev(dir);
  await answerAsk(daemon, (ask) => ask.kind === 'app.dev', { allow: true, option: 'yes' });
  return linking;
}

/** The view an app places in a tab for a window to host, so the window
 *  calls the platform as the app; `withPage` adds it to a manifest. */
export const PAGE_SURFACE = {
  id: 'page',
  kind: 'view',
  title: 'Page',
  entry: 'views/page.js',
  placements: ['tab'],
};

/** The manifest fields and the file of an app's `page` view, whose app
 *  names `uses`, when it names any. */
export function withPage(uses: string[] = []): {
  fields: Record<string, unknown>;
  files: Record<string, string>;
} {
  return {
    fields: {
      environment: { kind: 'process' },
      ...(uses.length > 0 && { uses }),
      surfaces: [PAGE_SURFACE],
    },
    files: { 'views/page.js': 'export {};\n' },
  };
}

/** A chat app with one agent on the chat model, a prompt file and the
 *  files `files` names. With no surface in `extra` it is a headless app:
 *  the window shows its conversations only when one of them opens. */
export async function chatApp(
  daemon: Daemon,
  id: string,
  agent: Record<string, unknown> = {},
  extra: Record<string, unknown> = {},
  files: Record<string, string> = {},
): Promise<AppRecord> {
  const dir = await writeApp(
    daemon,
    {
      id,
      name: `Test ${id}`,
      version: '1.0.0',
      description: `A test chat app named ${id}.`,
      agent: {
        name: `Agent of ${id}`,
        model: { kind: 'chat', tools: true },
        prompt: ['prompt.md'],
        ...agent,
      },
      ...extra,
    },
    { 'prompt.md': `You are the test agent of ${id}.`, ...files },
  );
  return linkApp(daemon, dir);
}

/** The view of a chat app's rail surface: it places the shell's chat over
 *  the whole page, naming no conversation until the shell tells it the
 *  one the chat shows, which is its tab's, and then the one the shell or
 *  the chat moves it to. */
const CHAT_PAGE = `import {
  App,
  McpUiMessageResultSchema as Answer,
  PostMessageTransport,
} from '@modelcontextprotocol/ext-apps';

const app = new App({ name: 'Chat page', version: '1.0.0' }, {}, { autoResize: false });
let session;
const report = () =>
  app
    .request(
      {
        method: 'hearthscale/ui/slots',
        params: {
          slots: [
            { id: 'chat', kind: 'chat', session, insets: { left: 0, top: 0, right: 0, bottom: 0 } },
          ],
        },
      },
      Answer,
    )
    .catch(() => null);
app.fallbackNotificationHandler = async (note) => {
  if (note.method !== 'hearthscale/ui/slot-session' || note.params?.id !== 'chat') return;
  session = note.params.session;
  await report();
};
await app.connect(new PostMessageTransport(window.parent, window.parent));
await report();
`;

/** The view of `railViewApp`: it connects to its host and draws one
 *  button, whose press gives the view the keyboard. */
const BUTTON_PAGE = `import { App, PostMessageTransport } from '@modelcontextprotocol/ext-apps';

const app = new App({ name: 'Button page', version: '1.0.0' }, {}, { autoResize: false });
const button = document.createElement('button');
button.type = 'button';
button.id = 'press';
button.textContent = 'Press';
document.body.append(button);
await app.connect(new PostMessageTransport(window.parent, window.parent));
`;

/** An app the rail shows whose view draws one button: its rail surface is
 *  titled by the id, and `extra` adds to the manifest and `files` to the
 *  folder. */
export async function railViewApp(
  daemon: Daemon,
  id: string,
  extra: Record<string, unknown> = {},
  files: Record<string, string> = {},
): Promise<AppRecord> {
  const dir = await writeApp(
    daemon,
    {
      id,
      name: `Test ${id}`,
      version: '1.0.0',
      description: `A test app named ${id} with a view.`,
      environment: { kind: 'process' },
      surfaces: [
        { id: 'main', kind: 'view', title: id, entry: 'views/main.js', placements: ['rail'] },
      ],
      ...extra,
    },
    { 'views/main.js': BUTTON_PAGE, ...files },
  );
  return linkApp(daemon, dir);
}

/** A chat app the rail shows: its rail surface is a view that places the
 *  shell's chat over the whole page, and the surface is titled by the id. */
export async function railChatApp(
  daemon: Daemon,
  id: string,
  agent: Record<string, unknown> = {},
): Promise<AppRecord> {
  const dir = await writeApp(
    daemon,
    {
      id,
      name: `Test ${id}`,
      version: '1.0.0',
      description: `A test chat app named ${id}.`,
      environment: { kind: 'process' },
      agent: {
        name: `Agent of ${id}`,
        model: { kind: 'chat', tools: true },
        prompt: ['prompt.md'],
        ...agent,
      },
      surfaces: [
        { id: 'chat', kind: 'view', title: id, entry: 'views/chat.js', placements: ['rail'] },
      ],
    },
    { 'prompt.md': `You are the test agent of ${id}.`, 'views/chat.js': CHAT_PAGE },
  );
  return linkApp(daemon, dir);
}
