/**
 * The `hearthscale` CLI: the developer loop and
 * the person-run checks. It finds the running daemon through the
 * discovery file and the keychain token; `dev` starts a scratch daemon
 * when none runs.
 *
 *   hearthscale dev [dir]              dev-link an app folder, rebuild and re-link on change
 *   hearthscale pack [dir]             the release zips of an app, a theme or a folder of them, the tag and the facts each listing publishes
 *   hearthscale publish [dir]          pack, tag the commit with the version, push the tag and publish the GitHub release that carries the zips
 *   hearthscale doctor                 the catalog: states, majors, capabilities, budgets
 *   hearthscale logs [app]             tail the daemon's local log, optionally one app's lines
 *   hearthscale pair [label]           open a pairing ticket and confirm the dialing fingerprint
 *   hearthscale unpair <id>            close a paired surface's authority
 *   hearthscale account [link|unlink]  the account, its computers, and the two acts
 *   hearthscale connector login <id>   host the OAuth loopback listener on this machine
 *   hearthscale sandbox status|setup   the provider's capabilities; the one elevated step
 *   hearthscale fsck                   check every session log and the index; repairs nothing
 */
import { execFile as execFileCallback } from 'node:child_process';
import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { existsSync, watch } from 'node:fs';
import { cp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { zipSync } from 'fflate';

const execFile = promisify(execFileCallback);
import {
  KeychainSecretStore,
  inferenceDataRoot,
  platformDataRoot,
  readDiscovery,
  readInferenceToken,
  startPlatform,
  FixedSecretStore,
} from '@hearthscale/platform';
import {
  THEME_FOLDERS,
  THEME_SHEETS,
  consentedFacts,
  lintThemeSheet,
  parseAppManifest,
  parseThemeManifest,
  type AccountDirectory,
  type AccountState,
  type HealthStatus,
} from '@hearthscale/contract';

const [, , command, ...args] = process.argv;

interface Daemon {
  url: string;
  token: string;
  dataRoot: string;
}

async function findDaemon(): Promise<Daemon | null> {
  for (const dataRoot of [platformDataRoot(), join(tmpdir(), 'hearthscale-dev')]) {
    const discovery = await readDiscovery(dataRoot);
    if (!discovery) continue;
    const url = `http://127.0.0.1:${discovery.port}`;
    try {
      const hello = (await (await fetch(`${url}/hello`)).json()) as { instanceId?: string };
      if (hello.instanceId !== discovery.instanceId) continue;
    } catch {
      continue;
    }
    const token =
      dataRoot === platformDataRoot()
        ? await new KeychainSecretStore(dataRoot).get('token')
        : 'dev';
    if (token) return { url, token, dataRoot };
  }
  return null;
}

async function api(daemon: Daemon, path: string, init?: RequestInit): Promise<Response> {
  return fetch(`${daemon.url}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${daemon.token}`,
      ...(init?.body ? { 'content-type': 'application/json' } : {}),
    },
  });
}

/** Bundles `backend.ts` / `ui.tsx` when present; otherwise mirrors the
 *  plain files. The build lands outside the project folder, always. */
async function buildApp(source: string, out: string): Promise<void> {
  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  // Parsed for its errors only: a broken manifest stops the build here,
  // before the daemon sees the folder.
  parseAppManifest(JSON.parse(await readFile(join(source, 'app.json'), 'utf8')));
  await cp(join(source, 'app.json'), join(out, 'app.json'));
  for (const extra of ['skills', 'prompt', 'assets']) {
    if (existsSync(join(source, extra))) {
      await cp(join(source, extra), join(out, extra), { recursive: true });
    }
  }
  for (const icon of ['icon.svg', 'icon.png']) {
    if (existsSync(join(source, icon))) await cp(join(source, icon), join(out, icon));
  }
  if (existsSync(join(source, 'ui.css'))) {
    await cp(join(source, 'ui.css'), join(out, 'ui.css'));
  }

  const esbuild = await import('esbuild');
  if (existsSync(join(source, 'backend.ts'))) {
    await esbuild.build({
      entryPoints: [join(source, 'backend.ts')],
      outfile: join(out, 'backend.js'),
      bundle: true,
      platform: 'node',
      format: 'cjs',
      external: ['@hearthscale/app'],
    });
  } else if (existsSync(join(source, 'backend.js'))) {
    await cp(join(source, 'backend.js'), join(out, 'backend.js'));
  }
  if (existsSync(join(source, 'ui.tsx')) || existsSync(join(source, 'ui.ts'))) {
    const entry = existsSync(join(source, 'ui.tsx')) ? 'ui.tsx' : 'ui.ts';
    await esbuild.build({
      entryPoints: [join(source, entry)],
      outfile: join(out, 'ui.js'),
      bundle: true,
      platform: 'browser',
      format: 'esm',
    });
  } else if (existsSync(join(source, 'ui.js'))) {
    await cp(join(source, 'ui.js'), join(out, 'ui.js'));
  }
}

async function dev(): Promise<void> {
  const source = resolve(args[0] ?? '.');
  let daemon = await findDaemon();
  if (!daemon) {
    // A scratch daemon under the OS temp path, keyed by the project path
    // so two projects never fight for one root — and never inside the
    // project folder.
    const key = createHash('sha256').update(source.toLowerCase()).digest('hex').slice(0, 8);
    const dataRoot = join(tmpdir(), `hearthscale-dev-${key}`);
    const platform = await startPlatform({
      secrets: new FixedSecretStore('dev'),
      appHostPath: fileURLToPath(
        new URL('../../../packages/platform/host/app-host.cjs', import.meta.url),
      ),
      codexBridgePath: fileURLToPath(
        new URL('../../../packages/platform/host/codex-bridge.cjs', import.meta.url),
      ),
      uiDir: fileURLToPath(new URL('../../../packages/ui/dist', import.meta.url)),
      bundledDir: fileURLToPath(new URL('../../../bundled', import.meta.url)),
      dev: true,
      iroh: false,
      dataRoot,
    });
    daemon = { url: `http://127.0.0.1:${platform.port}`, token: platform.token, dataRoot };
    console.log(`scratch daemon on ${daemon.url} (data in ${dataRoot})`);
  }

  const key = createHash('sha256').update(source.toLowerCase()).digest('hex').slice(0, 8);
  const built = join(tmpdir(), `hearthscale-build-${key}`);

  // The daemon raises a card naming the resolved path before any code
  // runs; this terminal is the surface that answers it. One approval
  // covers the whole watch loop.
  let approved = false;
  const link = async () => {
    await buildApp(source, built);
    if (!approved) {
      const rl = createInterface({ input: process.stdin, output: process.stdout });
      const answer = await rl.question(`link ${built}\ninto ${daemon.url}? [y/N] `);
      rl.close();
      if (!/^y(es)?$/i.test(answer.trim())) {
        console.log('not linked');
        process.exit(1);
      }
    }
    const posted = api(daemon, '/app/dev', {
      method: 'POST',
      body: JSON.stringify({ path: built }),
    });
    if (!approved) {
      await answerDevAsk(daemon, built);
      approved = true;
    }
    const res = await posted;
    const body = (await res.json()) as { app?: string; error?: string };
    if (!res.ok) {
      console.error(`dev-link refused: ${body.error}`);
      return;
    }
    console.log(`linked ${body.app} from ${source}`);
  };
  await link();

  console.log('watching for changes — Ctrl+C stops');
  let timer: NodeJS.Timeout | null = null;
  watch(source, { recursive: true }, (_event, name) => {
    if (name && /node_modules|\.git/.test(String(name))) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      console.log(`rebuilding (${String(name)})`);
      void link();
    }, 300);
  });
  await new Promise(() => {});
}

/** Answers the daemon's dev-link card for one already-confirmed path.
 *  Gives up quietly when another surface answered first. */
async function answerDevAsk(daemon: Daemon, path: string): Promise<void> {
  for (let i = 0; i < 40; i++) {
    const asks = (await (await api(daemon, '/ask')).json()) as {
      id: string;
      kind: string;
      facts: { path?: string };
    }[];
    const ask = asks.find((a) => a.kind === 'app.dev' && a.facts.path === path);
    if (ask) {
      await api(daemon, `/ask/${ask.id}`, {
        method: 'POST',
        body: JSON.stringify({ allow: true }),
      });
      return;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
}

/** Every file under a folder, keyed by its path inside it. */
async function filesUnder(dir: string): Promise<Record<string, Uint8Array>> {
  const files: Record<string, Uint8Array> = {};
  const walk = async (at: string, prefix: string): Promise<void> => {
    for (const entry of await readdir(at, { withFileTypes: true })) {
      const path = join(at, entry.name);
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) await walk(path, rel);
      else files[rel] = new Uint8Array(await readFile(path));
    }
  };
  await walk(dir, '');
  return files;
}

/** The release artifact of a theme folder: the manifest, the sheets it
 *  holds and its `icons/` and `fonts/`, at the archive root, after every
 *  sheet passes the lint the client applies. */
async function packTheme(source: string, out: string): Promise<{ zip: string; tag: string }> {
  const manifest = parseThemeManifest(
    JSON.parse(await readFile(join(source, 'manifest.json'), 'utf8')),
  );
  const files: Record<string, Uint8Array> = {
    'manifest.json': new Uint8Array(await readFile(join(source, 'manifest.json'))),
  };
  const problems: string[] = [];
  for (const sheet of THEME_SHEETS) {
    if (!existsSync(join(source, sheet))) continue;
    const css = await readFile(join(source, sheet), 'utf8');
    problems.push(...lintThemeSheet(sheet, css));
    files[sheet] = new Uint8Array(Buffer.from(css, 'utf8'));
  }
  if (problems.length > 0) {
    throw new Error(`the theme does not pass the lint:\n  ${problems.join('\n  ')}`);
  }
  for (const folder of THEME_FOLDERS) {
    if (!existsSync(join(source, folder))) continue;
    for (const [rel, bytes] of Object.entries(await filesUnder(join(source, folder)))) {
      files[`${folder}/${rel}`] = bytes;
    }
  }
  const zip = join(out, `${manifest.id}-${manifest.version}.zip`);
  await writeFile(zip, zipSync(files, { level: 9 }));
  console.log(`packed ${Object.keys(files).length} files into ${zip}`);
  console.log(`release tag: ${manifest.version}`);
  return { zip, tag: manifest.version };
}

/** The release artifact: one `<id>-<version>.zip` per package, holding
 *  the built folder's contents at the archive root, which is the only
 *  shape the installer reads. The tag and the facts are printed because
 *  they are what publishing the release asserts: the tag must be the
 *  manifest's version, and every fact becomes public on the browse card.
 *  A folder holding a theme manifest and no `app.json` packs as a theme;
 *  a folder holding neither packs every package folder inside it. */
async function pack(): Promise<void> {
  await packFolder(resolve(args[0] ?? '.'));
}

/** Packs whatever the folder holds and answers the zips and the one tag
 *  the release must carry. */
async function packFolder(source: string): Promise<{ zips: string[]; tag: string }> {
  if (!existsSync(join(source, 'app.json')) && existsSync(join(source, 'manifest.json'))) {
    const one = await packTheme(source, dirname(source));
    return { zips: [one.zip], tag: one.tag };
  }
  if (!existsSync(join(source, 'app.json'))) return packAll(source);
  const one = await packApp(source, dirname(source));
  return { zips: [one.zip], tag: one.tag };
}

/** One command in a folder, answering its stdout; a failure carries the
 *  program's own words. */
async function runIn(cwd: string, program: string, ...argv: string[]): Promise<string> {
  try {
    const { stdout } = await execFile(program, argv, {
      cwd,
      windowsHide: true,
      shell: process.platform === 'win32',
    });
    return stdout.trim();
  } catch (e) {
    const err = e as { stderr?: string; stdout?: string; message: string };
    throw new Error(
      `${program} ${argv[0] ?? ''}: ${(err.stderr || err.stdout || err.message).trim()}`,
    );
  }
}

/** `hearthscale publish`: the release in one step. The folder is packed;
 *  the repository must be clean, on a commit the remote holds, and carry
 *  no tag of the version yet; then the commit is tagged with the version,
 *  the tag pushed, and the GitHub release created with every zip as its
 *  asset, through the GitHub CLI signed in as the publisher. The registry
 *  lists the release on its next poll. */
async function publish(): Promise<void> {
  const source = resolve(args[0] ?? '.');
  await runIn(source, 'gh', '--version').catch(() => {
    throw new Error('publishing needs the GitHub CLI: install gh and run `gh auth login` first');
  });
  const root = await runIn(source, 'git', 'rev-parse', '--show-toplevel');
  const dirty = await runIn(root, 'git', 'status', '--porcelain');
  if (dirty)
    throw new Error(`the repository has uncommitted changes; commit them first:\n${dirty}`);
  const { zips, tag } = await packFolder(source);
  if (await runIn(root, 'git', 'tag', '--list', tag)) {
    throw new Error(`the tag ${tag} exists; raise the version in the manifest`);
  }
  const branch = await runIn(root, 'git', 'rev-parse', '--abbrev-ref', 'HEAD');
  await runIn(root, 'git', 'push', 'origin', branch);
  await runIn(root, 'git', 'tag', '-a', tag, '-m', tag);
  await runIn(root, 'git', 'push', 'origin', tag);
  const url = await runIn(
    root,
    'gh',
    'release',
    'create',
    tag,
    ...zips,
    '--title',
    tag,
    '--notes',
    `Release ${tag}.`,
  );
  console.log(`published ${url}`);
  console.log('the Marketplace reads it within five minutes');
}

/** Every package folder under a folder that is not one itself: each
 *  direct child, and each child of `plugins/`, that holds a manifest,
 *  every zip written into that folder. The release those zips ride must
 *  carry one tag, so every package's version has to agree. */
async function packAll(source: string): Promise<{ zips: string[]; tag: string }> {
  const candidates: string[] = [];
  for (const parent of [source, join(source, 'plugins')]) {
    if (!existsSync(parent)) continue;
    for (const entry of await readdir(parent, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name === 'plugins' || entry.name.startsWith('.')) continue;
      const dir = join(parent, entry.name);
      if (existsSync(join(dir, 'app.json')) || existsSync(join(dir, 'manifest.json'))) {
        candidates.push(dir);
      }
    }
  }
  if (candidates.length === 0) {
    throw new Error(`${source} holds no app.json, no manifest.json, and no folder with one`);
  }
  const versions = new Set<string>();
  for (const dir of candidates) {
    const file = existsSync(join(dir, 'app.json')) ? 'app.json' : 'manifest.json';
    const manifest = JSON.parse(await readFile(join(dir, file), 'utf8')) as { version?: unknown };
    versions.add(String(manifest.version));
  }
  if (versions.size > 1) {
    throw new Error(
      `the packages carry different versions (${[...versions].join(', ')}); one release has one tag`,
    );
  }
  const zips: string[] = [];
  for (const dir of candidates) {
    const one = existsSync(join(dir, 'app.json'))
      ? await packApp(dir, source)
      : await packTheme(dir, source);
    zips.push(one.zip);
  }
  return { zips, tag: [...versions][0]! };
}

/** The release artifact of one app folder. */
async function packApp(source: string, out: string): Promise<{ zip: string; tag: string }> {
  const key = createHash('sha256').update(source.toLowerCase()).digest('hex').slice(0, 8);
  const built = join(tmpdir(), `hearthscale-pack-${key}`);
  await buildApp(source, built);
  const manifest = parseAppManifest(JSON.parse(await readFile(join(built, 'app.json'), 'utf8')));
  const files = await filesUnder(built);
  const zip = join(out, `${manifest.id}-${manifest.version}.zip`);
  await writeFile(zip, zipSync(files, { level: 9 }));
  await rm(built, { recursive: true, force: true });
  const backend = files['backend.js'];
  if (backend) {
    const imports = [
      ...Buffer.from(backend)
        .toString('utf8')
        .matchAll(/require\(["']([^"']+)["']\)/g),
    ]
      .map((m) => m[1])
      .filter((name) => !name.startsWith('.'));
    console.log('imports:', [...new Set(imports)].join(', ') || '(none)');
  }
  console.log(`packed ${Object.keys(files).length} files into ${zip}`);
  console.log(`release tag: ${manifest.version}`);
  console.log('facts the listing publishes:');
  for (const fact of consentedFacts(manifest)) console.log(`  ${fact}`);
  return { zip, tag: manifest.version };
}

async function doctor(): Promise<void> {
  const daemon = await findDaemon();
  if (!daemon) {
    console.error('no running daemon was found');
    process.exitCode = 1;
    return;
  }
  const hello = (await (await api(daemon, '/hello')).json()) as Record<string, unknown>;
  console.log(`daemon ${daemon.url} · api ${String(hello.api)} · seq ${String(hello.seq)}`);
  const inference = (await (await api(daemon, '/inference/models')).json()) as {
    providers: { id: string; kind: string; status: string; modelCount: number }[];
  };
  for (const provider of inference.providers) {
    console.log(
      `provider ${provider.id} · ${provider.kind} · ${provider.status} · ${provider.modelCount} models`,
    );
  }
  await engineLine();
  if (isInsideSynced(daemon.dataRoot)) {
    console.log(`PROBLEM the data root ${daemon.dataRoot} sits inside a synced folder`);
    process.exitCode = 1;
  }
  const catalog = (await (await api(daemon, '/app')).json()) as {
    manifest: {
      id: string;
      version: string;
      api: number;
      uses?: string[];
      tools?: { name: string; description: string }[];
    };
    state: string;
    error?: string;
  }[];
  for (const entry of catalog) {
    const m = entry.manifest;
    const toolBudget = (m.tools ?? []).reduce((sum, t) => sum + t.description.length / 4 + 20, 0);
    console.log(
      `${m.id}@${m.version} · api ${m.api} · ${entry.state}` +
        (m.uses?.length ? ` · uses ${m.uses.join(',')}` : '') +
        (m.tools?.length ? ` · ~${Math.round(toolBudget)} tokens of own tool definitions` : '') +
        (entry.error ? ` · ERROR ${entry.error}` : ''),
    );
  }
  const connectors = (await (await api(daemon, '/connector')).json()) as {
    config: { id: string };
    state: string;
    error?: string;
    tools: { pinned: boolean }[];
    tokenCost: number;
  }[];
  for (const c of connectors) {
    const pending = c.tools.filter((t) => !t.pinned).length;
    console.log(
      `connector ${c.config.id} · ${c.state} · ${c.tools.length} tools` +
        ` · ~${c.tokenCost} tokens when bound` +
        (pending ? ` · ${pending} pending acceptance` : '') +
        (c.error ? ` · ERROR ${c.error}` : ''),
    );
  }
}

/** This machine's engine daemon: its version, each engine's state, and
 *  where its log is. */
async function engineLine(): Promise<void> {
  const log = join(inferenceDataRoot(), 'logs', 'hearthd.log');
  try {
    const res = await fetch('http://127.0.0.1:7283/control/health', {
      headers: { authorization: `Bearer ${await readInferenceToken()}` },
    });
    const health = (await res.json()) as HealthStatus;
    const engines = health.engines
      .map((e) => `${e.name} ${e.version} ${e.state}${e.reason ? ` (${e.reason})` : ''}`)
      .join(' · ');
    console.log(`engine hearthd ${health.version} · ${engines} · log ${log}`);
  } catch (e) {
    console.log(
      `engine hearthd not answering (${e instanceof Error ? e.message : String(e)}) · log ${log}`,
    );
  }
}

/** The folders whose sync clients corrupt an append-only log and a WAL. */
function isInsideSynced(path: string): boolean {
  return /dropbox|onedrive|google drive|icloud/i.test(path);
}

/** `hearthscale connector login <id>`: hosts the loopback listener on
 *  the platform machine for an install where no surface attaches. The
 *  terminal answers the daemon's login card, like `dev` answers its
 *  dev-link card. */
async function connectorLogin(id: string): Promise<void> {
  const daemon = await findDaemon();
  if (!daemon) {
    console.error('no running daemon was found');
    process.exitCode = 1;
    return;
  }
  const { createServer } = await import('node:http');
  const server = createServer();
  const port = await new Promise<number>((resolvePort) => {
    server.listen(0, '127.0.0.1', () => {
      resolvePort((server.address() as { port: number }).port);
    });
  });
  const redirectUri = `http://127.0.0.1:${port}/callback`;

  const posted = api(daemon, `/connector/${id}/login`, {
    method: 'POST',
    body: JSON.stringify({ redirectUri }),
  });
  await answerLoginAsk(daemon, id);
  const res = await posted;
  const body = (await res.json()) as {
    loginId?: string;
    authorizationUrl?: string;
    error?: string;
  };
  if (!res.ok || !body.loginId || !body.authorizationUrl) {
    console.error(`login refused: ${body.error ?? res.status}`);
    server.close();
    process.exitCode = 1;
    return;
  }
  console.log(`open this URL in a browser on this machine:\n\n  ${body.authorizationUrl}\n`);

  const callback = await new Promise<{ code?: string; state?: string; iss?: string }>(
    (resolveCallback) => {
      server.on('request', (req, resp) => {
        const url = new URL(req.url ?? '/', redirectUri);
        resp.end('Signed in. You can close this window.');
        resolveCallback({
          code: url.searchParams.get('code') ?? undefined,
          state: url.searchParams.get('state') ?? undefined,
          iss: url.searchParams.get('iss') ?? undefined,
        });
      });
    },
  );
  server.close();
  const finished = await api(daemon, `/connector/login/${body.loginId}/callback`, {
    method: 'POST',
    body: JSON.stringify(callback),
  });
  const outcome = (await finished.json()) as { connector?: string; error?: string };
  if (!finished.ok) {
    console.error(`login failed: ${outcome.error}`);
    process.exitCode = 1;
    return;
  }
  console.log(`connected: ${outcome.connector}`);
}

/** Prints the daemon's login card in the terminal and answers it. */
async function answerLoginAsk(daemon: Daemon, connector: string): Promise<void> {
  for (let i = 0; i < 40; i++) {
    const asks = (await (await api(daemon, '/ask')).json()) as {
      id: string;
      kind: string;
      facts: { connector?: string; issuer?: string; port?: number };
    }[];
    const ask = asks.find((a) => a.kind === 'connector.login' && a.facts.connector === connector);
    if (ask) {
      const rl = createInterface({ input: process.stdin, output: process.stdout });
      const answer = await rl.question(
        `log ${connector} in at ${ask.facts.issuer} (redirect on port ${ask.facts.port})? [y/N] `,
      );
      rl.close();
      await api(daemon, `/ask/${ask.id}`, {
        method: 'POST',
        body: JSON.stringify({ allow: /^y(es)?$/i.test(answer.trim()) }),
      });
      return;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
}

/** `hearthscale pair`: opens a pairing window on the running daemon,
 *  prints the ticket for another device to dial, then shows each
 *  fingerprint that dials and confirms it from this machine. */
async function pair(): Promise<void> {
  const daemon = await findDaemon();
  if (!daemon) {
    console.error('no running daemon was found');
    process.exitCode = 1;
    return;
  }
  const started = (await (
    await api(daemon, '/surface/pair/start', {
      method: 'POST',
      body: JSON.stringify({ label: args[0] ?? 'A paired device' }),
    })
  ).json()) as { pairingId?: string; ticket?: string; error?: string };
  if (!started.pairingId || !started.ticket) {
    console.error(`pairing could not start: ${started.error ?? 'the remote listener is off'}`);
    process.exitCode = 1;
    return;
  }
  console.log(`ticket (dial this from the other device):\n\n  ${started.ticket}\n`);
  console.log('waiting for the device to dial…');
  for (let i = 0; i < 240; i++) {
    const pending = (await (await api(daemon, '/surface/pair')).json()) as {
      pairingId: string;
      label: string;
      fingerprint: string | null;
    }[];
    const match = pending.find((p) => p.pairingId === started.pairingId);
    if (match) {
      const rl = createInterface({ input: process.stdin, output: process.stdout });
      const answer = await rl.question(
        `a device is dialing with fingerprint ${match.fingerprint}. Does it match the other screen? [y/N] `,
      );
      rl.close();
      await api(daemon, '/surface/pair/confirm', {
        method: 'POST',
        body: JSON.stringify({
          pairingId: started.pairingId,
          accept: /^y(es)?$/i.test(answer.trim()),
        }),
      });
      console.log(/^y(es)?$/i.test(answer.trim()) ? 'paired.' : 'refused.');
      return;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  console.error('no device dialed in time');
  process.exitCode = 1;
}

/** `hearthscale unpair <id>`: closes a surface's authority. */
async function unpair(id: string): Promise<void> {
  const daemon = await findDaemon();
  if (!daemon) {
    console.error('no running daemon was found');
    process.exitCode = 1;
    return;
  }
  const res = await api(daemon, `/surface/${id}`, { method: 'DELETE' });
  const body = (await res.json()) as { unpaired?: boolean; error?: string };
  if (!res.ok) {
    console.error(`unpair refused: ${body.error}`);
    process.exitCode = 1;
    return;
  }
  console.log(`unpaired ${id}`);
}

/** `hearthscale account`: a headless install has no Account card, and the
 *  flow needs no loopback redirect, so the terminal is a whole surface for
 *  it — the approval happens in a browser on any machine. */
async function account(sub: string | undefined): Promise<void> {
  const daemon = await findDaemon();
  if (!daemon) {
    console.error('no running daemon was found');
    process.exitCode = 1;
    return;
  }
  if (sub === 'link') return accountLink(daemon);
  if (sub === 'unlink') return accountUnlink(daemon);
  return accountState(daemon);
}

/** The state, and the listing while the account service answers. */
async function accountState(daemon: Daemon): Promise<void> {
  const state = (await (await api(daemon, '/account')).json()) as AccountState;
  if (state.linking) console.log(`waiting for approval at ${state.linking}`);
  if (!state.linked) {
    console.log('not linked');
    return;
  }
  const res = await api(daemon, '/account/directory');
  if (res.status === 401) {
    console.log('not linked');
    return;
  }
  if (!res.ok) {
    console.log('linked · your computer list is not available right now');
    return;
  }
  const listing = (await res.json()) as AccountDirectory;
  console.log(`linked to ${listing.account.name}`);
  for (const device of listing.devices) {
    console.log(`  ${device.name} · ${device.kind}${device.self ? ' · this computer' : ''}`);
  }
}

async function accountLink(daemon: Daemon): Promise<void> {
  const res = await api(daemon, '/account/link', { method: 'POST' });
  const body = (await res.json()) as { linking?: string; error?: string };
  if (!res.ok || !body.linking) {
    console.error(`link refused: ${body.error ?? res.status}`);
    process.exitCode = 1;
    return;
  }
  console.log(`open this URL in a browser and approve:\n\n  ${body.linking}\n`);
  console.log('waiting for the approval…');
  // The daemon polls for ten minutes and then gives up; this outlasts it
  // so the terminal always reports the end of the flow it started.
  for (let i = 0; i < 330; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    const state = (await (await api(daemon, '/account')).json()) as AccountState;
    if (state.linked) {
      await accountState(daemon);
      return;
    }
    if (!state.linking) {
      console.error('the link did not complete; `hearthscale logs` names why');
      process.exitCode = 1;
      return;
    }
  }
}

async function accountUnlink(daemon: Daemon): Promise<void> {
  const res = await api(daemon, '/account/unlink', { method: 'POST' });
  const body = (await res.json()) as { unlinked?: boolean; error?: string };
  if (!res.ok) {
    console.error(`unlink refused: ${body.error ?? res.status}`);
    process.exitCode = 1;
    return;
  }
  console.log('unlinked');
}

async function logs(): Promise<void> {
  const daemon = await findDaemon();
  if (!daemon) {
    console.error('no running daemon was found');
    process.exitCode = 1;
    return;
  }
  const appFilter = args[0];
  const month = new Date().toISOString().slice(0, 7);
  const day = new Date().toISOString().slice(0, 10);
  const file = join(daemon.dataRoot, 'logs', month, `${day}.log`);
  let offset = 0;
  const drain = async () => {
    try {
      const size = (await stat(file)).size;
      if (size <= offset) return;
      const text = (await readFile(file, 'utf8')).slice(offset);
      offset = size;
      for (const line of text.split('\n')) {
        if (!line) continue;
        if (!appFilter || line.includes(`[app:${appFilter}]`)) console.log(line);
      }
    } catch {
      // The day's file appears with its first line.
    }
  };
  await drain();
  setInterval(() => void drain(), 1000);
  await new Promise(() => {});
}

switch (command) {
  case 'dev':
    await dev();
    break;
  case 'pack':
    await pack();
    break;
  case 'publish':
    await publish();
    break;
  case 'doctor':
    await doctor();
    break;
  case 'logs':
    await logs();
    break;
  case 'pair':
    await pair();
    break;
  case 'unpair':
    if (args[0]) {
      await unpair(args[0]);
    } else {
      console.log('usage: hearthscale unpair <id>');
      process.exitCode = 1;
    }
    break;
  case 'account':
    if (args[0] === undefined || args[0] === 'link' || args[0] === 'unlink') {
      await account(args[0]);
    } else {
      console.log('usage: hearthscale account [link | unlink]');
      process.exitCode = 1;
    }
    break;
  case 'fsck':
    await import('./fsck.ts');
    break;
  case 'connector':
    if (args[0] === 'login' && args[1]) {
      await connectorLogin(args[1]);
    } else {
      console.log('usage: hearthscale connector login <id>');
      process.exitCode = 1;
    }
    break;
  case 'sandbox': {
    const { CoreSandbox, setupWindowsSandbox, denyReadRoots } =
      await import('@hearthscale/platform');
    if (args[0] === 'setup') {
      const outcome = await setupWindowsSandbox();
      console.log(outcome.status);
      process.exitCode = outcome.cancelled ? 1 : 0;
    } else if (args[0] === 'status' || args[0] === undefined) {
      const dataRoot = platformDataRoot();
      const sandbox = new CoreSandbox({
        dataRoot,
        denyRead: denyReadRoots(dataRoot),
        appsDir: join(dataRoot, 'apps'),
        appDataDir: join(dataRoot, 'app-data'),
      });
      const caps = await sandbox.probe();
      console.log(
        `read ${caps.fsRead} · write ${caps.fsWrite} · net ${caps.net} · process ${caps.process}`,
      );
      console.log(caps.status);
      process.exitCode = caps.fsWrite === 'enforced' ? 0 : 1;
    } else {
      console.log('usage: hearthscale sandbox <status | setup>');
      process.exitCode = 1;
    }
    break;
  }
  default:
    console.log(
      'usage: hearthscale <dev [dir] | pack [dir] | publish [dir] | doctor | logs [app] | pair [label] | unpair <id> | account [link|unlink] | connector login <id> | sandbox status|setup | fsck>',
    );
    process.exitCode = command ? 1 : 0;
}
