/**
 * What an app's backend reaches and calls beyond its storage: a host the
 * person names, asked for on a card at every level and only inside a call
 * a press started, its grant lasting, its own certificate trusted once the
 * person accepts it; `ctx.net.fetch` answering the address after its
 * redirects and stopping at its time limit; the web-standard globals, Intl,
 * Temporal and WebAssembly; `ctx.region()` once a window states it, kept
 * in the data root for a start with no window yet; a
 * notice that opens a place in the app and carries buttons, whose press
 * reaches the backend, also after it stopped; `ctx.surfaces.show` beside
 * the conversation a window shows; and a tool only a person's press starts,
 * refused to agents, to a backend on its own and to a window's plain call,
 * and reached through another app's backend inside a press.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, X509Certificate } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer as createHttps, type Server as HttpsServer } from 'node:https';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { startDaemon, startWithModel, type Daemon } from '../../lib/daemon.ts';
import type { ScriptedModel } from '../../lib/model.ts';
import { PAGE_SURFACE, chatApp, linkApp, writeApp } from '../../lib/fixtures.ts';
import { BRIDGE, textOf, until } from '../../lib/extensions.ts';
import { openAsk } from '../../lib/consent.ts';
import { ofType, refused, turnsDone } from '../../lib/sessions.ts';
import { hostView } from '../../lib/workspace.ts';
import type { Ask, PermissionLevel, PlatformEvent } from '../../../packages/contract/src/index.ts';

let daemon: Daemon;
let model: ScriptedModel;
/** A web server the reach app declares. */
let web: Server;
/** A web server the reach app does not declare, which the person names. */
let named: Server;
/** A second undeclared server, which the person does not allow. */
let declined: Server;
/** A server with a certificate no authority signed. */
let secure: HttpsServer;

/** A certificate for 127.0.0.1 that signs itself, and its key. */
const CERTIFICATE = `-----BEGIN CERTIFICATE-----
MIIBkDCCATagAwIBAgIUe+PMDXD/k9oxN8r5d7h7bCAuxqQwCgYIKoZIzj0EAwIw
FDESMBAGA1UEAwwJMTI3LjAuMC4xMCAXDTI2MTAyOTEzNTk0NFoYDzIxMjYxMDA1
MTM1OTQ0WjAUMRIwEAYDVQQDDAkxMjcuMC4wLjEwWTATBgcqhkjOPQIBBggqhkjO
PQMBBwNCAATRuku+RIhDWLa1fyipQkbp5Zc/uGPfPzbvrQcml+SnDlg4E7LkEJA7
1VuFO7QSdk+TmnlqGPstUUKvtuPTUvbCo2QwYjAdBgNVHQ4EFgQU9XqW/U7/wEtq
CVjMbgmrvzvnVu0wHwYDVR0jBBgwFoAU9XqW/U7/wEtqCVjMbgmrvzvnVu0wDwYD
VR0TAQH/BAUwAwEB/zAPBgNVHREECDAGhwR/AAABMAoGCCqGSM49BAMCA0gAMEUC
IQCngLxTYH6vTzVy6d5YniFs/e/oSE/LnuiDQAcy4UXEwAIgU6Rs/GcuERd/4IAJ
oCdWigK3v2pniyHu6HicOFEFXj0=
-----END CERTIFICATE-----
`;
const KEY = `-----BEGIN PRIVATE KEY-----
MIGHAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBG0wawIBAQQgKW2b6xzQR6cJpuE9
i5dg3K2mPwOs0vfePfPQr5XImBihRANCAATRuku+RIhDWLa1fyipQkbp5Zc/uGPf
PzbvrQcml+SnDlg4E7LkEJA71VuFO7QSdk+TmnlqGPstUUKvtuPTUvbC
-----END PRIVATE KEY-----
`;
/** A second certificate of 127.0.0.1 that signs itself, and its key. */
const OTHER_CERTIFICATE = `-----BEGIN CERTIFICATE-----
MIIBkDCCATagAwIBAgIUbN5jWsSincJz2mEMrv+srcR99QUwCgYIKoZIzj0EAwIw
FDESMBAGA1UEAwwJMTI3LjAuMC4xMCAXDTI2MTAyOTE0MDg0MVoYDzIxMjYxMDA1
MTQwODQxWjAUMRIwEAYDVQQDDAkxMjcuMC4wLjEwWTATBgcqhkjOPQIBBggqhkjO
PQMBBwNCAATqq8nvM4VlRsBtKADRRYPPkVfESuqS9QmBCdTD7jTbLABdC2dc7Xqn
2vk65DyD+d6xNgNIMBhNcYNXntIsTFSFo2QwYjAdBgNVHQ4EFgQU4fg5FexA7H5h
Xzq/qKuK1Uzyb6gwHwYDVR0jBBgwFoAU4fg5FexA7H5hXzq/qKuK1Uzyb6gwDwYD
VR0TAQH/BAUwAwEB/zAPBgNVHREECDAGhwR/AAABMAoGCCqGSM49BAMCA0gAMEUC
IQDrSSyUayI6prCWrjAigGj9eeecY3xEFMv0NViUJyf+EwIgS0apMSNnEgF32cjC
UVWjHCADXlcv+pOStx2J3k0lxCw=
-----END CERTIFICATE-----
`;
const OTHER_KEY = `-----BEGIN PRIVATE KEY-----
MIGHAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBG0wawIBAQQglag9z8kIBM6yNtI1
KxH6KNFT48A38EdacpYEYsCdUmOhRANCAATqq8nvM4VlRsBtKADRRYPPkVfESuqS
9QmBCdTD7jTbLABdC2dc7Xqn2vk65DyD+d6xNgNIMBhNcYNXntIsTFSF
-----END PRIVATE KEY-----
`;
/** A certificate's SHA-256, as a card shows it. */
const fingerprint = (pem: string) =>
  createHash('sha256').update(new X509Certificate(pem).raw).digest('hex');
const FINGERPRINT = fingerprint(CERTIFICATE);

const portOf = (server: Server | HttpsServer) => (server.address() as AddressInfo).port;
const hostOf = (server: Server | HttpsServer) => `127.0.0.1:${portOf(server)}`;

/** A server whose routes answer, redirect and wait as the fetch tests need. */
function webServer(): Server {
  return createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    const redirect = (to: string, status = 302) => {
      res.writeHead(status, { location: to });
      res.end();
    };
    switch (url.pathname) {
      case '/hello':
        res.setHeader('content-type', 'text/plain');
        return res.end(`hello from ${req.headers.host}`);
      case '/hop':
        return redirect('/hello');
      case '/twice':
        return redirect('/hop', 301);
      case '/loop':
        return redirect('/loop');
      case '/away':
        return redirect(url.searchParams.get('to')!);
      case '/late':
        return redirect(`/slow?ms=${url.searchParams.get('ms')}`);
      case '/slow':
        setTimeout(() => res.end('slow answer'), Number(url.searchParams.get('ms')));
        return;
      default:
        res.statusCode = 404;
        return res.end('none');
    }
  });
}

const listen = <T extends Server | HttpsServer>(server: T) =>
  new Promise<T>((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
const closed = (server: Server | HttpsServer | undefined) =>
  server
    ? new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      })
    : Promise.resolve();

const tool = (
  name: string,
  properties: Record<string, unknown> = {},
  flags: { mutating?: boolean; outbound?: boolean; visibility?: string[] } = {},
) => ({
  name,
  title: name,
  description: `The ${name} of the app.`,
  input: { type: 'object', properties },
  mutating: flags.mutating ?? false,
  outbound: flags.outbound ?? false,
  ...(flags.visibility && { visibility: flags.visibility }),
});

const ATTEMPT = `const attempt = async (fn) => {
  try {
    return { ok: (await fn()) ?? null };
  } catch (e) {
    return { error: e.message };
  }
};`;

const REACH_BACKEND = `'use strict';
let ctx;
${ATTEMPT}
const decoded = (base64) => new TextDecoder().decode(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)));
const hex = (buffer) => Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');
const heard = async (line) => {
  let before = '';
  try {
    before = await ctx.fs.read({ root: 'data', path: 'heard.txt' });
  } catch {}
  await ctx.fs.write({ root: 'data', path: 'heard.txt' }, before ? before + '\\n' + line : line);
};
module.exports = {
  activate(context) {
    ctx = context;
    ctx.notifications.on('action', (action) => void heard(JSON.stringify(action)));
  },
  tools: {
    connect: (input) => attempt(() => ctx.net.ask(input)),
    fetch: (input) =>
      attempt(async () => {
        const answer = await ctx.net.fetch(input);
        return { status: answer.status, url: answer.url, text: decoded(answer.body) };
      }),
    region: () => attempt(() => ctx.region()),
    notify: (input) => attempt(() => ctx.notify(input)),
    show: (input) => attempt(() => ctx.surfaces.show(input.surface, input.options)),
    showText: (input) => attempt(() => ctx.surfaces.show(input.surface, input.path)),
    async globals() {
      const out = {};
      const url = new URL('https://example.com/a/b/../c?x=1&y=two#part');
      url.searchParams.append('z', 'three four');
      out.url = { href: url.href, host: url.host, path: url.pathname, y: url.searchParams.get('y') };
      const params = new URLSearchParams('a=1&b=2&a=3');
      out.params = { all: params.getAll('a'), text: params.toString() };
      const blob = new Blob(['hello ', new Uint8Array([119, 111, 114, 108, 100])], { type: 'text/plain' });
      out.blob = { size: blob.size, type: blob.type, text: await blob.text(), tail: await blob.slice(6).text() };
      const random = new Uint8Array(32);
      crypto.getRandomValues(random);
      out.random = { length: random.length, varied: new Set(random).size > 4 };
      out.uuid = crypto.randomUUID();
      const abc = new TextEncoder().encode('abc');
      out.digests = {};
      for (const name of ['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512']) {
        out.digests[name] = hex(await crypto.subtle.digest(name, abc));
      }
      const decode = (label, bytes, options) => new TextDecoder(label, options).decode(new Uint8Array(bytes));
      out.text = {
        windows1252: decode('windows-1252', [0x80, 0x93, 0x48, 0x94]),
        shiftJis: decode('shift_jis', [0x82, 0xa0, 0x82, 0xa2]),
        gb2312: decode('gb2312', [0xc4, 0xe3, 0xba, 0xc3]),
        iso2022jp: decode('iso-2022-jp', [0x1b, 0x24, 0x42, 0x24, 0x22, 0x1b, 0x28, 0x42]),
        utf16le: decode('utf-16le', [0x41, 0x00, 0x42, 0x00]),
        bom: decode('utf-8', [0xef, 0xbb, 0xbf, 0x41], { ignoreBOM: true }).length,
        replaced: decode('utf-8', [0x41, 0xff]),
      };
      const streamed = new TextDecoder();
      out.text.stream = streamed.decode(new Uint8Array([0xe2, 0x82]), { stream: true }) + streamed.decode(new Uint8Array([0xac]));
      out.text.fatal = (() => {
        try {
          new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array([0xff]));
          return 'decoded';
        } catch (e) {
          return e.name;
        }
      })();
      out.text.badLabel = (() => {
        try {
          new TextDecoder('no-such-encoding');
          return 'made';
        } catch (e) {
          return e.name;
        }
      })();
      const hour = (zone, at) =>
        new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', hourCycle: 'h23' }).format(new Date(at));
      out.intl = {
        number: new Intl.NumberFormat('de-DE').format(1234567.891),
        tokyo: hour('Asia/Tokyo', Date.UTC(2026, 0, 1, 0, 0)),
        newYork: hour('America/New_York', Date.UTC(2026, 6, 1, 12, 0)),
        french: new Intl.DisplayNames(['fr'], { type: 'language' }).of('de'),
        japanese: new Intl.DateTimeFormat('ja-JP', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2026, 2, 5))),
        zones: Intl.supportedValuesOf('timeZone').includes('Europe/Berlin'),
      };
      out.temporal = {
        date: Temporal.PlainDate.from('2026-01-31').add({ months: 1 }).toString(),
        zoned: Temporal.ZonedDateTime.from('2026-03-29T01:30:00+01:00[Europe/Berlin]').add({ hours: 1 }).toString(),
      };
      const wasm = new Uint8Array([
        0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
        0x01, 0x07, 0x01, 0x60, 0x02, 0x7f, 0x7f, 0x01, 0x7f,
        0x03, 0x02, 0x01, 0x00,
        0x07, 0x07, 0x01, 0x03, 0x61, 0x64, 0x64, 0x00, 0x00,
        0x0a, 0x09, 0x01, 0x07, 0x00, 0x20, 0x00, 0x20, 0x01, 0x6a, 0x0b,
      ]);
      const { instance } = await WebAssembly.instantiate(wasm);
      out.wasm = instance.exports.add(2, 40);
      return out;
    },
  },
};
`;

const SENDER_BACKEND = `'use strict';
module.exports = {
  tools: {
    send: (input) => 'sent ' + input.text,
  },
};
`;

const RELAY_BACKEND = `'use strict';
let ctx;
${ATTEMPT}
module.exports = {
  async activate(context) {
    ctx = context;
    const tried = await attempt(() => ctx.capabilities.call('sender_send', { text: 'from activate' }));
    await ctx.fs.write({ root: 'data', path: 'activate.json' }, JSON.stringify(tried));
  },
  tools: {
    forward: (input) =>
      attempt(async () => (await ctx.capabilities.call('sender_send', { text: input.text })).text),
  },
};
`;

before(async () => {
  web = await listen(webServer());
  named = await listen(webServer());
  declined = await listen(webServer());
  secure = await listen(
    createHttps({ cert: CERTIFICATE, key: KEY }, (req, res) =>
      res.end(`secure hello from ${req.headers.host}`),
    ),
  );
  ({ daemon, model } = await startWithModel());
  await linkApp(
    daemon,
    await writeApp(
      daemon,
      {
        id: 'reach',
        name: 'Reach',
        version: '1.0.0',
        description: 'An app that reaches servers and the person.',
        environment: { kind: 'process', network: [hostOf(web)] },
        uses: ['net.ask', 'notifications'],
        agent: { name: 'Reach', model: { kind: 'chat', tools: true }, tools: ['show'] },
        surfaces: [
          PAGE_SURFACE,
          {
            id: 'site',
            kind: 'web',
            title: 'Site',
            entry: `http://${hostOf(web)}/hello`,
            placements: ['tab'],
          },
        ],
        tools: [
          tool('connect', {
            host: { type: 'string' },
            purpose: { type: 'string' },
            tls: { type: 'boolean' },
          }),
          tool(
            'fetch',
            { url: { type: 'string' }, timeoutMs: { type: 'number' } },
            { outbound: true },
          ),
          tool('region'),
          tool('notify', {
            title: { type: 'string' },
            body: { type: 'string' },
            session: { type: 'string' },
            open: { type: 'object' },
            actions: { type: 'array' },
          }),
          tool('show', { surface: { type: 'string' }, options: {} }),
          tool('showText', { surface: { type: 'string' }, path: { type: 'string' } }),
          tool('globals'),
        ],
        capabilities: { tools: ['connect', 'fetch', 'region', 'notify', 'showText', 'globals'] },
      },
      { 'backend.js': REACH_BACKEND, 'views/page.js': 'export {};\n' },
    ),
  );
  await linkApp(
    daemon,
    await writeApp(
      daemon,
      {
        id: 'sender',
        name: 'Sender',
        version: '1.0.0',
        description: 'Sends for the person, and only on their press.',
        environment: { kind: 'process' },
        tools: [tool('send', { text: { type: 'string' } }, { visibility: ['person'] })],
        capabilities: { tools: ['send'] },
      },
      { 'backend.js': SENDER_BACKEND },
    ),
  );
  await linkApp(
    daemon,
    await writeApp(
      daemon,
      {
        id: 'relay',
        name: 'Relay',
        version: '1.0.0',
        description: 'A view whose button sends through another app.',
        environment: { kind: 'process' },
        uses: ['catalogue'],
        surfaces: [PAGE_SURFACE],
        tools: [tool('forward', { text: { type: 'string' } }, { visibility: ['app'] })],
      },
      { 'backend.js': RELAY_BACKEND, 'views/page.js': 'export {};\n' },
    ),
  );
  await chatApp(daemon, 'agentic', { tools: BRIDGE });
  await daemon.client.levels.set('reach', 'skip');
  await daemon.client.levels.set('agentic', 'skip');
});

after(async () => {
  await daemon?.stop();
  for (const server of [web, named, declined, secure]) await closed(server);
});

// ---- Helpers ---------------------------------------------------------------

type Outcome = { ok?: unknown; error?: string };

/** One of the reach app's tools, called from the window with no press. */
async function call(name: string, input: Record<string, unknown> = {}): Promise<Outcome> {
  return (await daemon.client.capabilities.call('reach', `reach_${name}`, input))
    .structured as Outcome;
}

/** One of an app's tools, called as a press inside its view would. */
async function press(
  app: string,
  name: string,
  input: Record<string, unknown> = {},
): Promise<Outcome> {
  const view = await hostView(daemon, app);
  return (await daemon.client.views.call(view.instance, name, input, { label: 'Press' }))
    .structured as Outcome;
}

/** The open net.host card of the reach app. */
const hostCard = () =>
  openAsk(
    daemon,
    (a) => a.kind === 'net.host' && a.principal.kind === 'app' && a.principal.id === 'reach',
  );

/** Presses the connect button and answers each card in turn as `answers`
 *  says; answers what the backend got, with the cards that opened. */
async function askWith(
  input: Record<string, unknown>,
  answers: boolean[],
): Promise<{ answer: Outcome; cards: Ask[] }> {
  const asking = press('reach', 'connect', input);
  const cards: Ask[] = [];
  for (const allow of answers) {
    const card = await hostCard();
    cards.push(card);
    await daemon.client.asks.answer(
      card.id,
      allow ? { allow: true, option: 'allow' } : { allow: false },
    );
    await until(
      'the card to close',
      async () => !(await daemon.client.asks.list()).some((a) => a.id === card.id),
    );
  }
  return { answer: await asking, cards };
}

const grantsOf = async (app: string) =>
  (await daemon.client.grants.list()).filter(
    (g) => g.principal.kind === 'app' && g.principal.id === app && g.right === 'net.host',
  );

async function heard(): Promise<string[]> {
  const text = await readFile(
    join(daemon.dataRoot, 'app-data', 'reach', 'heard.txt'),
    'utf8',
  ).catch(() => '');
  return text ? text.split('\n') : [];
}

const notices = (events: PlatformEvent[]) =>
  events.filter((e): e is Extract<PlatformEvent, { type: 'notify' }> => e.type === 'notify');

// ---- A host the person names ---------------------------------------------------

test('a host is asked for only inside a call a press started, and is out of reach until then', async () => {
  const host = hostOf(named);
  assert.deepEqual(await call('connect', { host, purpose: 'Your mail server' }), {
    error: "capability.denied: a host is asked for only inside a call a person's press started",
  });
  assert.deepEqual(await daemon.client.asks.list(), [], 'no card opened');
  assert.deepEqual(await call('fetch', { url: `http://${host}/hello` }), {
    error: `${host} is not a host this app may reach`,
  });
  for (const [input, words] of [
    [{ host: 'mail.example.com:0', purpose: 'x' }, 'mail.example.com:0 names no port 1 to 65535'],
    [
      { host: '*.example.com', purpose: 'x' },
      '*.example.com is not a host name or an IPv4 address',
    ],
    [{ host: '10.1', purpose: 'x' }, '10.1 is not a host name or an IPv4 address'],
  ] as const) {
    assert.deepEqual(await press('reach', 'connect', input), { error: words }, input.host);
  }
});

test('the card names the host and the purpose, Allow reaches the host, and the grant lasts', async () => {
  const host = hostOf(named);
  await daemon.client.levels.set('reach', 'manual');
  const { answer, cards } = await askWith({ host, purpose: 'Your mail server' }, [true]);
  assert.deepEqual(answer, { ok: true });
  assert.equal(cards.length, 1);
  assert.equal(cards[0]!.facts.purpose, 'Your mail server');
  assert.deepEqual(cards[0]!.facts.hosts, [host]);
  assert.equal(cards[0]!.facts.certificate, undefined, 'a plain host shows no certificate');
  assert.deepEqual(
    cards[0]!.options.map((o) => [o.id, o.label]),
    [['allow', 'Allow']],
  );
  const [grant] = await grantsOf('reach');
  assert.equal(grant?.subject, host);
  assert.equal(grant?.label, `Reach may reach ${host}`);
  assert.equal(grant?.pin, undefined);
  await daemon.client.levels.set('reach', 'skip');
  assert.deepEqual(await call('fetch', { url: `http://${host}/hello` }), {
    ok: { status: 200, url: `http://${host}/hello`, text: `hello from ${host}` },
  });
  const again = await askWith({ host, purpose: 'Your mail server' }, []);
  assert.deepEqual(again.answer, { ok: true }, 'a host the person allowed needs no second card');
  assert.equal((await grantsOf('reach')).length, 1);
});

test('Not now answers false at every level and reaches nothing', async () => {
  const host = hostOf(declined);
  for (const level of ['manual', 'auto', 'skip', 'bypass'] as PermissionLevel[]) {
    await daemon.client.levels.set('reach', level);
    const { answer, cards } = await askWith({ host, purpose: `At ${level}` }, [false]);
    assert.deepEqual(answer, { ok: false }, level);
    assert.equal(cards[0]!.facts.purpose, `At ${level}`, level);
  }
  await daemon.client.levels.set('reach', 'skip');
  assert.ok(!(await grantsOf('reach')).some((g) => g.subject === host));
  assert.deepEqual(await call('fetch', { url: `http://${host}/hello` }), {
    error: `${host} is not a host this app may reach`,
  });
});

test('a server whose certificate signs itself shows it on a second card, and is reached once the person trusts it', async () => {
  const host = hostOf(secure);
  assert.match(
    (await call('fetch', { url: `https://${host}/` })).error ?? '',
    new RegExp(`^${host.replace(/\./g, '\\.')} is not a host this app may reach`),
  );
  const { answer, cards } = await askWith({ host, purpose: 'Your own server', tls: true }, [
    true,
    true,
  ]);
  assert.deepEqual(answer, { ok: true });
  assert.equal(cards[0]!.facts.certificate, undefined, 'the first card asks for the host');
  assert.equal(cards[1]!.facts.certificate, FINGERPRINT, 'the second card shows the certificate');
  assert.deepEqual(cards[1]!.facts.hosts, [host]);
  const grant = (await grantsOf('reach')).find((g) => g.subject === host);
  assert.equal(grant?.label, `Reach may reach ${host} and trusts its certificate`);
  assert.equal(grant?.pin, FINGERPRINT);
  assert.deepEqual(await call('fetch', { url: `https://${host}/` }), {
    ok: { status: 200, url: `https://${host}/`, text: `secure hello from ${host}` },
  });
  const again = await askWith({ host, purpose: 'Your own server', tls: true }, []);
  assert.deepEqual(again.answer, { ok: true }, 'a trusted certificate needs no card again');
});

test('a certificate the person does not trust keeps the host allowed and its certificate refused', async () => {
  const other = await listen(
    createHttps({ cert: OTHER_CERTIFICATE, key: OTHER_KEY }, (_req, res) =>
      res.end('other secure'),
    ),
  );
  try {
    const host = hostOf(other);
    const { answer, cards } = await askWith({ host, purpose: 'Another server', tls: true }, [
      true,
      false,
    ]);
    assert.deepEqual(answer, { ok: false });
    assert.equal(cards[1]!.facts.certificate, fingerprint(OTHER_CERTIFICATE));
    const grant = (await grantsOf('reach')).find((g) => g.subject === host);
    assert.equal(grant?.pin, undefined, 'the host stays allowed without its certificate');
    const fetched = await call('fetch', { url: `https://${host}/` });
    assert.equal(fetched.ok, undefined, 'the certificate is not trusted');
    assert.match(fetched.error ?? '', /certificate/i);
  } finally {
    await closed(other);
  }
});

// ---- Fetch ---------------------------------------------------------------------

test('a fetch answers the address that answered after its redirects, and refuses a hop to a host it may not reach', async () => {
  const host = hostOf(web);
  assert.deepEqual(await call('fetch', { url: `http://${host}/twice` }), {
    ok: { status: 200, url: `http://${host}/hello`, text: `hello from ${host}` },
  });
  assert.deepEqual(await call('fetch', { url: `http://${host}/hello` }), {
    ok: { status: 200, url: `http://${host}/hello`, text: `hello from ${host}` },
  });
  const loop = await call('fetch', { url: `http://${host}/loop` });
  assert.deepEqual(
    [(loop.ok as { status: number }).status, (loop.ok as { url: string }).url],
    [302, `http://${host}/loop`],
    'five redirects are followed, and the sixth answer is the answer',
  );
  const away = hostOf(declined);
  assert.deepEqual(
    await call('fetch', {
      url: `http://${host}/away?to=${encodeURIComponent(`http://${away}/hello`)}`,
    }),
    { error: `${away} is not a host this app may reach` },
  );
});

test('timeoutMs ends a fetch that takes longer, its redirects included, and is 1 to 600000', async () => {
  const host = hostOf(web);
  const started = Date.now();
  assert.deepEqual(await call('fetch', { url: `http://${host}/slow?ms=3000`, timeoutMs: 300 }), {
    error: `http://${host}/slow?ms=3000 did not answer within 300 ms`,
  });
  assert.ok(Date.now() - started < 2_500, 'the fetch ended at its limit');
  assert.deepEqual(await call('fetch', { url: `http://${host}/late?ms=1500`, timeoutMs: 400 }), {
    error: `http://${host}/late?ms=1500 did not answer within 400 ms`,
  });
  assert.deepEqual(await call('fetch', { url: `http://${host}/slow?ms=200`, timeoutMs: 5_000 }), {
    ok: { status: 200, url: `http://${host}/slow?ms=200`, text: 'slow answer' },
  });
  for (const timeoutMs of [0, 600_001]) {
    assert.deepEqual(await call('fetch', { url: `http://${host}/hello`, timeoutMs }), {
      error: 'timeoutMs is 1 to 600000',
    });
  }
});

// ---- The backend's globals ---------------------------------------------------------

test('a backend has URL, Blob, crypto, the WHATWG text decoders, Intl with every locale, Temporal and WebAssembly', async () => {
  const answer = await daemon.client.capabilities.call('reach', 'reach_globals', {});
  const digest = (name: string) => createHash(name).update('abc').digest('hex');
  const seen = answer.structured as Record<string, Record<string, unknown>> & {
    uuid: string;
    wasm: number;
  };
  assert.match(seen.uuid, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  const { uuid: _uuid, ...rest } = seen;
  assert.deepEqual(rest, {
    url: {
      href: 'https://example.com/a/c?x=1&y=two&z=three+four#part',
      host: 'example.com',
      path: '/a/c',
      y: 'two',
    },
    params: { all: ['1', '3'], text: 'a=1&b=2&a=3' },
    blob: { size: 11, type: 'text/plain', text: 'hello world', tail: 'world' },
    random: { length: 32, varied: true },
    digests: {
      'SHA-1': digest('sha1'),
      'SHA-256': digest('sha256'),
      'SHA-384': digest('sha384'),
      'SHA-512': digest('sha512'),
    },
    text: {
      windows1252: '€“H”',
      shiftJis: 'あい',
      gb2312: '你好',
      iso2022jp: 'あ',
      utf16le: 'AB',
      bom: 2,
      replaced: 'A�',
      stream: '€',
      fatal: 'TypeError',
      badLabel: 'RangeError',
    },
    intl: {
      number: '1.234.567,891',
      tokyo: '09',
      newYork: '08',
      french: 'allemand',
      japanese: '3月',
      zones: true,
    },
    temporal: {
      date: '2026-02-28',
      zoned: '2026-03-29T03:30:00+02:00[Europe/Berlin]',
    },
    wasm: 42,
  });
});

// ---- Region ----------------------------------------------------------------------

test('ctx.region() rejects until a window states the person’s region, then answers it', async () => {
  assert.deepEqual(await call('region'), {
    error: "no Hearthscale window has stated the person's region yet",
  });
  await daemon.client.sensors.report({
    name: 'Test computer',
    abilities: [],
    region: { locale: 'de-DE-u-fw-mon-hc-h23', timeZone: 'Europe/Berlin' },
  });
  assert.deepEqual(await call('region'), {
    ok: { locale: 'de-DE-u-fw-mon-hc-h23', timeZone: 'Europe/Berlin' },
  });
  await daemon.client.sensors.report({
    name: 'Test computer',
    abilities: [],
    region: { locale: 'ja-JP', timeZone: 'Asia/Tokyo' },
  });
  assert.deepEqual(await call('region'), { ok: { locale: 'ja-JP', timeZone: 'Asia/Tokyo' } });
});

// ---- Notices -----------------------------------------------------------------------

test('a notice opens a place in the app and carries up to two buttons, and a press of one that calls the app reaches the backend once', async () => {
  let answered: Outcome | undefined;
  const events = await daemon.collectEvents(async () => {
    answered = await call('notify', {
      title: 'New mail',
      body: 'Morgan wrote back.',
      open: { surface: 'page', path: '/inbox/7' },
      actions: [
        { title: 'Read on the web', url: 'https://example.com/inbox/7' },
        { title: 'Archive', id: 'archive:7' },
      ],
    });
  });
  assert.deepEqual(answered, { ok: null });
  const [shown] = notices(events);
  assert.ok(shown?.notice, 'a notice with a button that calls the app is kept by a name');
  assert.deepEqual(shown, {
    type: 'notify',
    app: 'reach',
    notice: shown.notice,
    title: 'New mail',
    body: 'Morgan wrote back.',
    open: { surface: 'page', path: '/inbox/7' },
    buttons: [
      { title: 'Read on the web', url: 'https://example.com/inbox/7' },
      { title: 'Archive' },
    ],
  });
  await refused(
    daemon.client.notices.press(shown.notice, 0),
    404,
    'not-found',
    'no kept notice has a button there that calls its app',
  );
  await daemon.client.notices.press(shown.notice, 1);
  assert.deepEqual(
    await until('the backend to hear the press', async () => {
      const lines = await heard();
      return lines.length > 0 && lines;
    }),
    ['{"id":"archive:7"}'],
  );
  await refused(
    daemon.client.notices.press(shown.notice, 1),
    404,
    'not-found',
    'no kept notice has a button there that calls its app',
  );
  const view = await hostView(daemon, 'reach');
  const fromView = await daemon.raw('POST', view.path(`/notices/${shown.notice}/buttons/1`));
  assert.equal(fromView.status, 404, 'a view reaches no notice route');

  const plain = notices(
    await daemon.collectEvents(async () => {
      await call('notify', {
        title: 'Plain',
        body: 'Only a link.',
        actions: [{ title: 'Site', url: 'https://example.com/' }],
      });
    }),
  );
  assert.equal(
    plain[0]?.notice ?? undefined,
    undefined,
    'a notice whose buttons only open links is not kept',
  );
});

test('a press reaches a backend that is not running, which starts to hear it', async () => {
  const events = await daemon.collectEvents(async () => {
    await call('notify', {
      title: 'Later',
      body: 'Press me later.',
      actions: [{ title: 'Snooze', id: 'snooze' }],
    });
  });
  const notice = notices(events)[0]!.notice!;
  await daemon.client.apps.disable('reach');
  await daemon.client.apps.enable(await daemon.client.apps.get('reach'));
  assert.equal(
    (await daemon.client.apps.environment('reach')).host,
    undefined,
    'the backend stopped',
  );
  await daemon.client.notices.press(notice, 0);
  await until('the started backend to hear the press', async () =>
    (await heard()).includes('{"id":"snooze"}'),
  );
  assert.ok((await daemon.client.apps.environment('reach')).host, 'the press started the backend');
});

test('a notice that names what it cannot open or carry is refused in words', async () => {
  const session = await daemon.client.sessions.create({ app: 'reach' });
  const cases: [Record<string, unknown>, string][] = [
    [{ open: { surface: 'nope' } }, 'the app places no surface "nope" in the rail or a tab'],
    [{ open: { surface: 'page', path: 'inbox' } }, '"path" is a string that starts with /'],
    [{ open: { surface: 'site', path: '/x' } }, '"site" is a web page, which opens on no path'],
    [
      { open: { surface: 'page' }, session: session.id },
      'a notice opens a conversation or a place in the app, not both',
    ],
    [
      {
        actions: [
          { title: 'One', id: 'one' },
          { title: 'Two', id: 'two' },
          { title: 'Three', id: 'three' },
        ],
      },
      '"actions" lists at most 2 buttons',
    ],
    [
      { actions: [{ title: 'Web', url: 'http://example.com/' }] },
      'http://example.com/ is no https: address',
    ],
    [
      { actions: [{ title: 'x'.repeat(41), id: 'long' }] },
      "a button's title has 1 to 40 characters",
    ],
    [
      { actions: [{ title: 'Both', id: 'a', url: 'https://example.com/' }] },
      'a button has a "url" or an "id" of 1 to 256 characters',
    ],
    [{ actions: [{ title: 'Neither' }] }, 'a button has a "url" or an "id" of 1 to 256 characters'],
  ];
  const events = await daemon.collectEvents(async () => {
    for (const [extra, words] of cases) {
      assert.deepEqual(
        await call('notify', { title: 'T', body: 'B', ...extra }),
        { error: words },
        JSON.stringify(extra),
      );
    }
  });
  assert.deepEqual(notices(events), [], 'no refused notice reached a window');
  const opened = notices(
    await daemon.collectEvents(async () => {
      await call('notify', { title: 'Site', body: 'Open the site.', open: { surface: 'site' } });
    }),
  );
  assert.deepEqual(opened[0]?.open, { surface: 'site' }, 'a web surface opens with no path');
});

// ---- Surfaces ------------------------------------------------------------------------

test('ctx.surfaces.show opens the app’s view at a path beside the conversation a window shows', async () => {
  assert.deepEqual(await call('showText', { surface: 'page', path: '/notes/3' }), {
    error: 'ctx.surfaces.show takes the surface and an object { app?, path?, file?, asset? }',
  });
  const session = await daemon.client.sessions.create({ app: 'reach' });
  const showing = async (input: Record<string, unknown>): Promise<Outcome> => {
    const before = ofType(await daemon.client.sessions.entries(session.id), 'turn.finished').length;
    model.queue({ toolCalls: [{ name: 'show', arguments: input }] }, { text: 'Shown.' });
    await daemon.client.sessions.post(session.id, {
      type: 'user.message',
      parts: [{ kind: 'text', text: 'Show it.' }],
    });
    const entries = await turnsDone(daemon, session.id, before + 1);
    return ofType(entries, 'tool.result').at(-1)!.structured as Outcome;
  };
  assert.deepEqual(await showing({ surface: 'page', options: { path: '/notes/3' } }), {
    error: 'No window shows this conversation, so nothing can open beside it.',
  });
  await daemon.client.workspace.report({
    tiles: [
      { tabs: [{ app: 'reach', surface: 'page', title: 'Page', session: session.id }], active: 0 },
    ],
    focus: 0,
  });
  let shown: Outcome | undefined;
  const events = await daemon.collectEvents(async () => {
    shown = await showing({ surface: 'page', options: { path: '/notes/3' } });
  });
  assert.deepEqual(shown, { ok: 'The window opens Reach, "Page" beside this conversation.' });
  const opens = events.filter(
    (e): e is Extract<PlatformEvent, { type: 'workspace.open' }> => e.type === 'workspace.open',
  );
  assert.equal(opens.length, 1);
  assert.deepEqual(opens[0]!.open, {
    app: 'reach',
    surface: 'page',
    from: session.id,
    path: '/notes/3',
  });
  assert.deepEqual(await showing({ surface: 'page', options: { path: 'notes' } }), {
    error: '"path" is a string that starts with /',
  });
  assert.deepEqual(await showing({ surface: 'site', options: { path: '/x' } }), {
    error: '"Site" is a web page, which opens on no address and no file',
  });
  assert.match(
    (await showing({ surface: 'nope', options: {} })).error ?? '',
    /^reach has no surface "nope" to open\. The surfaces you can open are: /,
  );
  assert.deepEqual(await showing({ surface: 'page', options: { app: 'relay' } }), {
    error: 'capability.denied: the manifest does not use "surfaces.open"',
  });
  assert.deepEqual(await call('showText', { surface: 'page' }), {
    error: "capability.denied: surfaces.show runs inside a conversation's tool call",
  });
});

// ---- A tool only a person's press starts ------------------------------------------------

test('a tool only a press starts is reached through another app’s backend inside the press', async () => {
  assert.deepEqual(await press('relay', 'forward', { text: 'hello' }), { ok: 'sent hello' });
  const view = await hostView(daemon, 'relay');
  const unpressed = await daemon.client.views.call(
    view.instance,
    'forward',
    { text: 'quiet' },
    null,
  );
  assert.deepEqual(unpressed.structured, {
    error: 'refused: there is no tool named "sender_send"',
  });
});

test('a tool only a press starts is refused to a backend on its own, a window’s plain call and an agent', async () => {
  const view = await hostView(daemon, 'relay');
  await daemon.client.views.call(view.instance, 'forward', { text: 'start' }, null);
  const activated = JSON.parse(
    await until('the relay to record its start', () =>
      readFile(join(daemon.dataRoot, 'app-data', 'relay', 'activate.json'), 'utf8').catch(() => ''),
    ),
  );
  assert.deepEqual(activated, { error: 'refused: there is no tool named "sender_send"' });
  await refused(
    daemon.client.capabilities.call('sender', 'sender_send', { text: 'from the window' }),
    403,
    'refused',
    'refused: there is no tool named "sender_send"',
  );
  const session = await daemon.client.sessions.create({ app: 'agentic' });
  model.queue(
    {
      toolCalls: [
        {
          name: 'tool_call',
          arguments: { calls: [{ name: 'sender_send', arguments: { text: 'agent' } }] },
        },
      ],
    },
    { text: 'Could not.' },
  );
  await daemon.client.sessions.post(session.id, {
    type: 'user.message',
    parts: [{ kind: 'text', text: 'Send it.' }],
  });
  const entries = await turnsDone(daemon, session.id);
  const result = ofType(entries, 'tool.result')[0]!;
  assert.match(textOf(result.content), /there is no tool named "sender_send"/);
  assert.ok(
    !(await daemon.client.capabilities.list('agentic')).some((e) => e.name === 'sender_send'),
    'no agent is shown the tool',
  );
});

// ---- The kept region ---------------------------------------------------------------

test('ctx.region() answers the region the last window stated while no window has reported, also after a restart', async () => {
  const dataRoot = daemon.dataRoot;
  assert.deepEqual(JSON.parse(await readFile(join(dataRoot, 'region.json'), 'utf8')), {
    locale: 'ja-JP',
    timeZone: 'Asia/Tokyo',
  });
  await daemon.stop({ keep: true });
  daemon = await startDaemon({ dataRoot });
  assert.deepEqual(await call('region'), { ok: { locale: 'ja-JP', timeZone: 'Asia/Tokyo' } });
});
