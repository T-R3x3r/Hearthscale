/**
 * Fills the running desktop client with the sessions the site's captures
 * show: each one is a real turn answered by the local model through the
 * platform's own API, then given a short title. Sessions that were there
 * before are archived, so the sidebar carries only the demo set.
 *
 *     pnpm exec tsx apps/landing/scripts/seed-demo.ts
 *
 * Needs the desktop running with Ash installed and a local model ready.
 * The daemon is found the way the CLI finds it: the discovery file in the
 * platform's data root names its port, and the keychain holds the
 * bootstrap token this script registers one attachment with.
 */
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { Entry } from '@napi-rs/keyring';
import { connect, hello, register } from '@hearthscale/client';

const APP = 'ash';

/** Newest first, as the sidebar lists them. */
const SESSIONS: { title: string; prompt: string }[] = [
  {
    title: "Dinner from what's in the fridge",
    prompt:
      'Help me plan dinner from what I have in the fridge: chicken thighs, a lemon, rice, and half a bag of spinach.',
  },
  {
    title: 'Packing list for Lisbon',
    prompt: "I'm going to Lisbon for a long weekend in October, carry-on only. What should I pack?",
  },
  {
    title: 'Rewrite the onboarding email',
    prompt:
      "Rewrite this so it's warmer and half as long: 'Welcome to the team. Please complete the attached forms by Friday and read the handbook before your first day. Contact HR with questions.'",
  },
  {
    title: 'What the lease clause means',
    prompt:
      "In plain words, what does this lease clause mean: 'The tenant shall be liable for all reasonable costs incurred in restoring the premises to its original condition, fair wear and tear excepted.'",
  },
  {
    title: 'Four weeks to 10 km',
    prompt:
      'I can run 5 km comfortably. Give me a four-week plan to get to 10 km, three runs a week.',
  },
  {
    title: 'Birthday message for Dad',
    prompt: 'Write a short, funny birthday message for my dad who just retired and bought a boat.',
  },
];

/** The platform's data root, as the daemon chooses it. */
function dataRoot(): string {
  if (process.env.HEARTHSCALE_DATA_ROOT) return resolve(process.env.HEARTHSCALE_DATA_ROOT);
  switch (process.platform) {
    case 'win32':
      return join(process.env.LOCALAPPDATA!, 'Hearthscale', 'platform');
    case 'darwin':
      return join(homedir(), 'Library', 'Application Support', 'Hearthscale', 'platform');
    default:
      return join(
        process.env.XDG_DATA_HOME ?? join(homedir(), '.local', 'share'),
        'hearthscale',
        'platform',
      );
  }
}

const root = dataRoot();
const discovery = JSON.parse(readFileSync(join(root, 'hearthp.json'), 'utf8')) as {
  port: number;
  instanceId: string;
};
const url = `http://127.0.0.1:${discovery.port}`;
if ((await hello(url)).instanceId !== discovery.instanceId) {
  throw new Error(`${url} is not the daemon the discovery file names`);
}
const bootstrap = new Entry(`hearthscale-platform (${root})`, 'bootstrap').getPassword();
if (!bootstrap) throw new Error(`the keychain holds no bootstrap token for ${root}`);
const registered = await register(url, bootstrap, { commands: false });
const client = connect({ url, token: registered.token });

// The stream keeps the attachment alive for the whole seed and carries
// the turns' ends.
const stream = new AbortController();
const finished = new Map<string, () => void>();
const since = (await client.hello()).seq;
void (async () => {
  for await (const event of client.events(since, stream.signal)) {
    if (event.type === 'entry' && event.entry.type === 'turn.finished') {
      finished.get(event.entry.session)?.();
    }
  }
})().catch(() => undefined);

/** Resolves once the turn just sent in a session has finished. */
function answered(id: string): Promise<void> {
  return new Promise((done, fail) => {
    const timer = setTimeout(
      () => fail(new Error(`session ${id}: no answer within five minutes`)),
      5 * 60_000,
    );
    finished.set(id, () => {
      clearTimeout(timer);
      finished.delete(id);
      done();
    });
  });
}

try {
  for (const s of await client.sessions.list({ app: APP })) {
    await client.sessions.patch(s.id, { archived: true });
    console.log(`archived  ${s.title}`);
  }
  let seeded = 0;
  for (const spec of [...SESSIONS].reverse()) {
    const session = await client.sessions.create({
      app: APP,
      title: spec.title,
      message: { parts: [{ kind: 'text', text: spec.prompt }] },
    });
    process.stdout.write(`answering ${spec.title} …`);
    await answered(session.id);
    console.log(' done');
    seeded += 1;
  }
  console.log(`${seeded} sessions seeded`);
} finally {
  stream.abort();
  await client.detach(registered.surface.id).catch(() => undefined);
}
