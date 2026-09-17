/**
 * Fills the running desktop client with the sessions the site's captures
 * show: each one is a real turn answered by the local model through the
 * platform's own API, then given a short title. Sessions that were there
 * before are archived, so the sidebar carries only the demo set.
 *
 *     pnpm exec tsx apps/landing/scripts/seed-demo.ts
 *
 * Needs the desktop running with Ash installed and a local model ready.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { KeychainSecretStore } from '../../../packages/platform/src/secrets.ts';
import { platformDataRoot } from '../../../packages/platform/src/paths.ts';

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

const root = platformDataRoot();
const { port } = JSON.parse(readFileSync(join(root, 'hearthp.json'), 'utf8')) as { port: number };
const token = await new KeychainSecretStore(root).get('token');
if (!token) throw new Error('no platform token in the keychain');
const base = `http://127.0.0.1:${port}`;

async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(base + path, {
    method,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${await res.text()}`);
  return (await res.json()) as T;
}

interface Summary {
  id: string;
  app: string;
  title: string | null;
  archived: boolean;
}

/** Resolves once the model has answered the turn just sent. */
async function answered(id: string): Promise<void> {
  const deadline = Date.now() + 5 * 60_000;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 2000));
    const res = await fetch(`${base}/session/${id}/entries`, {
      headers: { authorization: `Bearer ${token}` },
    });
    const lines = (await res.text()).split('\n').filter(Boolean);
    const types = lines.map((line) => (JSON.parse(line) as { type: string }).type);
    if (types.lastIndexOf('assistant') > types.lastIndexOf('user')) return;
  }
  throw new Error(`session ${id}: no answer within five minutes`);
}

const before = await api<Summary[]>('GET', '/session');
for (const s of before.filter((s) => s.app === APP && !s.archived)) {
  await api('PATCH', `/session/${s.id}`, { archived: true });
  console.log(`archived  ${s.title ?? s.id}`);
}

const ids: string[] = [];
for (const spec of [...SESSIONS].reverse()) {
  const { id } = await api<Summary>('POST', '/session', { app: APP });
  await api('POST', `/session/${id}/message`, { text: spec.prompt });
  process.stdout.write(`answering ${spec.title} …`);
  await answered(id);
  await api('PATCH', `/session/${id}`, { title: spec.title, rank: Date.now() });
  console.log(' done');
  ids.push(id);
}
console.log(`${ids.length} sessions seeded`);
