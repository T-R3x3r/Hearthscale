/**
 * The usage events of this installation. They live in the client's folder
 * under `telemetry/`: `installation.json` holds the installation's id, the
 * version that ran last and the account the installation was linked to
 * last; `sharing.json` the person's Share usage data switch, on until they
 * turn it off; `queue.jsonl` the events that wait to be sent, one per
 * line; `sent.jsonl` the last ones sent, exactly as they left. An event is
 * recorded only while the switch is on, checked against its shape in the
 * contract, and sent in batches to the account service's
 * `POST /api/telemetry`: at start, every `TELEMETRY_SEND_SECONDS`, and at
 * quit. A send that fails doubles the wait up to
 * `TELEMETRY_BACKOFF_SECONDS`, and the queue keeps the events.
 */
import { randomUUID } from 'node:crypto';
import { appendFile, mkdir, readFile, rm } from 'node:fs/promises';
import { release } from 'node:os';
import { dirname, join } from 'node:path';
import { app, powerMonitor, session } from 'electron';
import { ClientError, type Client } from '@hearthscale/client';
import {
  TELEMETRY_BACKOFF_SECONDS,
  TELEMETRY_BATCH_EVENTS,
  TELEMETRY_QUEUE_DAYS,
  TELEMETRY_QUEUE_EVENTS,
  TELEMETRY_SEND_SECONDS,
  TELEMETRY_SENT_KEPT,
  telemetryEvent,
  type DesktopEvent,
  type TelemetryAnswer,
} from '@hearthscale/contract';
import {
  COMMON_PROPERTIES,
  MAIN_EVENTS,
  type DesktopRecord,
  type LinkPlace,
  type UsageState,
} from '../shared/telemetry.ts';
import { inferenceDataRoot } from './data-root.ts';
import { readSettings, writeSettings, writeWhole } from './setting-file.ts';

/** How long one send may wait for the api's answer: longer than the api's
 *  own 10 seconds before it answers 503. */
const SEND_MS = 15_000;

/** How long the quit waits for its last send. */
const QUIT_SEND_MS = 15_000;

/** The session the sends go out on: in memory, so it keeps nothing on
 *  disk. */
const PARTITION = 'usage-events';

/** One `app_usage` covers at most this long. */
const USAGE_MS = 3_600_000;

/** How long after the person's sign-out the end of the link counts as
 *  theirs: longer than the platform's 10 seconds for the unlink's request
 *  to the account service. */
const SIGN_OUT_MS = 60_000;

/** What a system name may hold: the contract's `os_version` pattern. */
const SYSTEM_NAME = /[^A-Za-z0-9 ()[\]@.,:;+/_#*!~-]/g;

/** macOS releases by their major version, as the Server's reports name
 *  them. */
const MACOS: Record<string, string> = {
  '12': 'Monterey',
  '13': 'Ventura',
  '14': 'Sonoma',
  '15': 'Sequoia',
  '26': 'Tahoe',
};

/** The system's name for its release, in the form the Server's reports
 *  give it: `Windows 11 (26200)`, `macOS 15.4 Sequoia`,
 *  `Linux (Ubuntu 24.04), kernel 6.8.0-45-generic`. Null where the system
 *  states none. */
async function systemVersion(): Promise<string | null> {
  let name: string | null = null;
  if (process.platform === 'win32') {
    const [major, , build] = release().split('.');
    const eleven = Number(build) >= 22000;
    name = build ? `Windows ${eleven ? '11' : major} (${build})` : null;
  } else if (process.platform === 'darwin') {
    const version = process.getSystemVersion().replace(/\.0$/, '');
    const friendly = MACOS[version.split('.')[0] ?? ''];
    name = friendly ? `macOS ${version} ${friendly}` : `macOS ${version}`;
  } else {
    const fields = await readFile('/etc/os-release', 'utf8')
      .then((text) =>
        Object.fromEntries(
          text.split('\n').flatMap((line) => {
            const at = line.indexOf('=');
            return at > 0 ? [[line.slice(0, at), line.slice(at + 1).replace(/^"|"$/g, '')]] : [];
          }),
        ),
      )
      .catch(() => ({}) as Record<string, string>);
    const distro = [fields.NAME, fields.VERSION_ID].filter(Boolean).join(' ');
    name = `Linux${distro ? ` (${distro})` : ''}, kernel ${release()}`;
  }
  const clean = name?.replace(SYSTEM_NAME, ' ').trim().slice(0, 128);
  return clean ? clean : null;
}

/** The events of a JSON-lines file; a line that does not parse is left
 *  out, and a missing file holds none. */
async function readLines(file: string): Promise<DesktopEvent[]> {
  const text = await readFile(file, 'utf8').catch((e: NodeJS.ErrnoException) => {
    if (e.code === 'ENOENT') return '';
    throw e;
  });
  return text.split('\n').flatMap((line) => {
    if (!line.trim()) return [];
    try {
      return [JSON.parse(line) as DesktopEvent];
    } catch {
      return [];
    }
  });
}

/** Writes the events as JSON lines through a temporary file and a rename;
 *  none removes the file. */
async function writeLines(file: string, events: DesktopEvent[]): Promise<void> {
  if (events.length === 0) {
    await rm(file, { force: true });
    return;
  }
  await writeWhole(file, events.map((e) => `${JSON.stringify(e)}\n`).join(''));
}

const words = (e: unknown) => (e instanceof Error ? e.message : String(e));

const isAnswer = (body: unknown): body is TelemetryAnswer =>
  typeof body === 'object' &&
  body !== null &&
  'ok' in body &&
  body.ok === true &&
  'refused' in body &&
  Array.isArray(body.refused);

export class Telemetry {
  private queue: DesktopEvent[] = [];
  private sent: DesktopEvent[] = [];
  /** File work runs one step at a time, in order. */
  private chain: Promise<void> = Promise.resolve();
  private wait = TELEMETRY_SEND_SECONDS;
  private timer: NodeJS.Timeout | null = null;
  private hourly: NodeJS.Timeout | null = null;
  private sending: Promise<void> | null = null;
  private closed = false;
  /** The account service's origin, once the platform named it. */
  private origin: string | null = null;
  /** Whether the platform was linked to an account when last asked; null
   *  until it answered. */
  private linked: boolean | null = null;
  /** Where a link the person started in this window began. */
  private linking: LinkPlace | null = null;
  /** When the person last signed out in this window: the first end of the
   *  link within `SIGN_OUT_MS` of it is theirs; any other is a
   *  revocation. */
  private signedOut = 0;
  private reading: Promise<void> | null = null;
  /** This start told this computer's Server the installation's id. */
  private told = false;
  /** The switch the person set in this start that this computer's Server
   *  has not answered yet. */
  private serverSwitch: boolean | null = null;
  private telling: Promise<void> = Promise.resolve();
  /** The running and foreground time since the last `app_usage`. */
  private usage = { since: Date.now(), focused: 0, focusedSince: null as number | null };
  /** The computer sleeps: from its suspend to its resume. */
  private asleep = false;
  private changed: () => void = () => {};

  private constructor(
    private readonly dir: string,
    private readonly installation: string,
    /** This start made the installation. */
    private readonly first: boolean,
    /** The version that ran before this start; null at the first start. */
    private readonly previous: string | null,
    private account: string | null,
    private sharing: boolean,
    private readonly osVersion: string | null,
    /** The platform on the window's attachment, while it answers. */
    private readonly client: () => Client | null,
  ) {}

  /** Reads the installation, made at the first start, the switch and the
   *  queue, and keeps this version as the one that ran last. */
  static async load(dir: string, client: () => Client | null): Promise<Telemetry> {
    await mkdir(dir, { recursive: true });
    const file = join(dir, 'installation.json');
    const held = await readSettings(file);
    const id = held === null ? randomUUID() : held.id;
    if (typeof id !== 'string') throw new Error(`${file} holds no installation id.`);
    const previous = typeof held?.version === 'string' ? held.version : null;
    const account = typeof held?.account === 'string' ? held.account : null;
    await writeSettings(file, { id, version: app.getVersion(), ...(account && { account }) });
    const switchFile = join(dir, 'sharing.json');
    const switches = await readSettings(switchFile);
    const sharing = switches === null ? true : switches.on;
    if (typeof sharing !== 'boolean') throw new Error(`${switchFile} holds no on setting.`);
    const telemetry = new Telemetry(
      dir,
      id,
      held === null,
      previous,
      account,
      sharing,
      await systemVersion(),
      client,
    );
    if (telemetry.sharing) {
      telemetry.queue = await readLines(telemetry.file('queue'));
      telemetry.capQueue();
    } else {
      await rm(telemetry.file('queue'), { force: true });
    }
    telemetry.sent = await readLines(telemetry.file('sent'));
    return telemetry;
  }

  private file(name: 'queue' | 'sent'): string {
    return join(this.dir, `${name}.jsonl`);
  }

  /** Calls `fn` whenever the switch, the queue or the sent events move. */
  onChange(fn: () => void): void {
    this.changed = fn;
  }

  /** The start: the installation's and this start's events, the first
   *  send, then a send every `TELEMETRY_SEND_SECONDS` and the usage every
   *  hour. The window counts as in front while it has the focus. */
  start(window: Electron.BrowserWindow): void {
    const at = new Date();
    const focus = () => {
      this.usage.focusedSince ??= Date.now();
    };
    const blur = () => {
      const since = this.usage.focusedSince;
      if (since !== null) this.usage.focused += Date.now() - since;
      this.usage.focusedSince = null;
    };
    window.on('focus', focus);
    window.on('blur', blur);
    if (window.isFocused()) focus();
    // Time asleep is neither running nor in front: the usage up to the
    // sleep is recorded, and the count starts again at the wake.
    powerMonitor.on('suspend', () => {
      this.recordUsage();
      this.asleep = true;
    });
    powerMonitor.on('resume', () => {
      this.asleep = false;
      const now = Date.now();
      const { focusedSince } = this.usage;
      this.usage = { since: now, focused: 0, focusedSince: focusedSince === null ? null : now };
    });
    this.hourly = setInterval(() => this.recordUsage(), USAGE_MS);
    void (async () => {
      await this.readAccount();
      const version = app.getVersion();
      const previous = this.previous !== version ? this.previous : null;
      if (this.first) this.record({ event: 'installation_created', properties: {} }, at);
      if (previous)
        this.record({ event: 'app_updated', properties: { from: previous, to: version } }, at);
      this.record(
        {
          event: 'app_started',
          properties: {
            after_update: previous !== null,
            ...(previous && { previous_version: previous }),
          },
        },
        at,
      );
      await this.chain;
      await this.flush();
    })();
  }

  /** Whether the person shares usage data, and what waits and what left. */
  state(): UsageState {
    return { sharing: this.sharing, queue: [...this.queue], sent: [...this.sent] };
  }

  /** Tells this computer's Server the installation's id, once each start,
   *  and the switch the person set here while the Server has not taken it:
   *  now, when the Server comes up, and at each send until it answered. */
  serverUp(): void {
    void this.tell();
  }

  /** One telling at a time, so the Server takes the switches in the order
   *  the person set them. */
  private tell(): Promise<void> {
    this.telling = this.telling.then(() => this.tellNow());
    return this.telling;
  }

  private async tellNow(): Promise<void> {
    const client = this.client();
    if (!client) return;
    if (this.serverSwitch !== null) {
      const on = this.serverSwitch;
      try {
        await client.models.shareTelemetry(on);
        if (this.serverSwitch === on) this.serverSwitch = null;
      } catch (e) {
        console.log(`usage events: the Server's switch waits: ${words(e)}`);
        if (this.serverSwitch === on) await this.leaveServerSwitch(on);
      }
    }
    if (this.told) return;
    try {
      await client.models.tellInstallation(this.installation);
      this.told = true;
    } catch (e) {
      console.log(`usage events: the Server did not hear the installation: ${words(e)}`);
    }
  }

  /** Leaves the switch in `client-switch.json` in this computer's Server's
   *  folder, which the Server takes at its start before it records
   *  anything, and removes once it is given a switch. */
  private async leaveServerSwitch(on: boolean): Promise<void> {
    try {
      const file = join(inferenceDataRoot(), 'telemetry', 'client-switch.json');
      await mkdir(dirname(file), { recursive: true });
      await writeSettings(file, { on });
    } catch (e) {
      console.log(`usage events: the Server's switch was not left for its start: ${words(e)}`);
    }
  }

  /** The switch, and this computer's Server's with it. Off deletes the
   *  queue at once and stops the sends; on starts recording from now. */
  async setSharing(on: boolean): Promise<UsageState> {
    if (on === this.sharing) return this.state();
    await writeSettings(join(this.dir, 'sharing.json'), { on });
    await this.leaveServerSwitch(on);
    this.sharing = on;
    this.serverSwitch = on;
    if (on) {
      this.usage = {
        since: Date.now(),
        focused: 0,
        focusedSince: this.usage.focusedSince === null ? null : Date.now(),
      };
      this.record({
        event: 'setting_changed',
        properties: { setting: 'share_usage', value: true },
      });
      this.schedule();
    } else {
      if (this.timer) clearTimeout(this.timer);
      this.timer = null;
      this.wait = TELEMETRY_SEND_SECONDS;
      this.queue = [];
      await this.serial(() => rm(this.file('queue'), { force: true }));
    }
    this.changed();
    await this.tell();
    return this.state();
  }

  /** Records one event, while the switch is on: checked against its shape,
   *  then queued. One that does not fit is logged and dropped. */
  record(recorded: DesktopRecord, at = new Date()): void {
    if (!this.sharing || this.closed) return;
    const event = {
      id: randomUUID(),
      time: at.toISOString(),
      source: 'desktop',
      distinct_id: this.installation,
      event: recorded.event,
      properties: { ...this.common(), ...recorded.properties },
    };
    const checked = telemetryEvent.safeParse(event);
    if (!checked.success) {
      const issue = checked.error.issues[0];
      console.error(
        `usage event ${recorded.event} does not fit its shape at ${issue?.path.join('.') ?? ''}: ${issue?.message ?? ''}`,
      );
      return;
    }
    void this.serial(() => this.enqueue(checked.data as DesktopEvent));
  }

  /** Records an event the window sends: not one of `MAIN_EVENTS`, and
   *  without the properties this process sets. */
  fromWindow(sent: unknown): void {
    if (typeof sent !== 'object' || sent === null) return;
    const { event, properties } = sent as { event?: unknown; properties?: unknown };
    if (typeof event !== 'string' || (MAIN_EVENTS as readonly string[]).includes(event)) return;
    if (typeof properties !== 'object' || properties === null) return;
    const own = Object.entries(properties).filter(
      ([key]) => !(COMMON_PROPERTIES as readonly string[]).includes(key),
    );
    this.record({ event, properties: Object.fromEntries(own) } as DesktopRecord);
  }

  /** What the window tells of the account: a link the person started
   *  there, their sign-out, or a change of the platform's authority log,
   *  which a link and an unlink write. */
  accountMoved(hint: LinkPlace | 'signed_out' | null): void {
    if (hint === 'signed_out') this.signedOut = Date.now();
    else if (hint !== null) this.linking = hint;
    void this.readAccount();
  }

  /** The quit: the last hour's usage, then one last send, bounded. */
  async close(): Promise<void> {
    this.recordUsage();
    if (this.timer) clearTimeout(this.timer);
    if (this.hourly) clearInterval(this.hourly);
    this.closed = true;
    const deadline = AbortSignal.timeout(QUIT_SEND_MS);
    const expired = new Promise<void>((resolve) =>
      deadline.addEventListener('abort', () => resolve(), { once: true }),
    );
    await Promise.race([
      (async () => {
        await this.sending;
        await this.chain;
        if (this.sharing && !deadline.aborted) await this.round(deadline);
      })(),
      expired,
    ]);
  }

  private common() {
    return {
      app_version: app.getVersion(),
      os:
        process.platform === 'win32'
          ? 'windows'
          : process.platform === 'darwin'
            ? 'macos'
            : 'linux',
      ...(this.osVersion && { os_version: this.osVersion }),
      arch: process.arch,
      ...(this.account && { account_id: this.account }),
    };
  }

  private serial(step: () => Promise<void>): Promise<void> {
    this.chain = this.chain
      .then(step)
      .catch((e: unknown) => console.error(`usage events: ${words(e)}`));
    return this.chain;
  }

  /** Drops what the caps of the contract leave out: an event older than
   *  `TELEMETRY_QUEUE_DAYS`, and the oldest beyond
   *  `TELEMETRY_QUEUE_EVENTS`. Whether any went. */
  private capQueue(): boolean {
    const oldest = Date.now() - TELEMETRY_QUEUE_DAYS * 86_400_000;
    const kept = this.queue.filter((e) => Date.parse(e.time) >= oldest);
    const capped = kept.slice(Math.max(0, kept.length - TELEMETRY_QUEUE_EVENTS));
    const dropped = capped.length !== this.queue.length;
    this.queue = capped;
    return dropped;
  }

  private async enqueue(event: DesktopEvent): Promise<void> {
    if (!this.sharing) return;
    this.queue.push(event);
    if (this.capQueue()) await writeLines(this.file('queue'), this.queue);
    else await appendFile(this.file('queue'), `${JSON.stringify(event)}\n`);
    this.changed();
  }

  /** Moves a batch that left this computer from the queue to the sent
   *  events: the api took it, or can never take it. */
  private async settle(batch: DesktopEvent[]): Promise<void> {
    const ids = new Set(batch.map((e) => e.id));
    this.queue = this.queue.filter((e) => !ids.has(e.id));
    await writeLines(this.file('queue'), this.queue);
    this.sent = [...[...batch].reverse(), ...this.sent].slice(0, TELEMETRY_SENT_KEPT);
    await writeLines(this.file('sent'), this.sent);
    this.changed();
  }

  private recordUsage(): void {
    if (this.asleep) return;
    const now = Date.now();
    const { since, focusedSince } = this.usage;
    const focused = this.usage.focused + (focusedSince === null ? 0 : now - focusedSince);
    this.usage = { since: now, focused: 0, focusedSince: focusedSince === null ? null : now };
    const seconds = (ms: number) => Math.min(3600, Math.max(0, Math.round(ms / 1000)));
    const running = seconds(now - since);
    this.record({
      event: 'app_usage',
      properties: {
        foreground_seconds: Math.min(seconds(focused), running),
        running_seconds: running,
      },
    });
  }

  /** Reads the platform's account: its service's origin, whether it is
   *  linked, and the account's usage id while it is, from the account
   *  service at the first read and after each new link. A change seen here
   *  records a link the person started in this window, and the end of a
   *  link. */
  private readAccount(): Promise<void> {
    this.reading ??= (async () => {
      const client = this.client();
      if (!client) return;
      const state = await client.account.state().catch(() => null);
      if (!state) return;
      this.origin = state.origin;
      let linked = state.linked;
      if (linked && (this.account === null || this.linked !== true)) {
        try {
          await this.keepAccount((await client.account.directory()).account.id);
        } catch (e) {
          if (e instanceof ClientError && e.code === 'unauthorized') linked = false;
        }
      }
      const was = this.linked;
      this.linked = linked;
      if (was === false && linked && this.linking) {
        this.record({ event: 'account_linked', properties: { method: this.linking } });
      }
      if (linked) this.linking = null;
      if (!linked) {
        if (was === true) {
          const theirs = Date.now() - this.signedOut < SIGN_OUT_MS;
          this.signedOut = 0;
          this.record({
            event: 'account_unlinked',
            properties: { method: theirs ? 'signed_out' : 'revoked' },
          });
        }
        await this.keepAccount(null);
      }
    })().finally(() => {
      this.reading = null;
    });
    return this.reading;
  }

  private async keepAccount(account: string | null): Promise<void> {
    if (account === this.account) return;
    this.account = account;
    const file = join(this.dir, 'installation.json');
    await this.serial(() =>
      writeSettings(file, {
        id: this.installation,
        version: app.getVersion(),
        ...(account && { account }),
      }),
    );
  }

  private schedule(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (!this.sharing || this.closed) return;
    this.timer = setTimeout(() => void this.flush(), this.wait * 1000);
  }

  /** One send round now, then the next one after the wait it leaves. */
  private flush(): Promise<void> {
    this.sending ??= (async () => {
      await this.readAccount();
      await this.tell();
      const sent = await this.round();
      this.wait = sent
        ? TELEMETRY_SEND_SECONDS
        : Math.min(this.wait * 2, TELEMETRY_BACKOFF_SECONDS);
      if (!sent) console.log(`usage events: the next send in ${this.wait} s`);
    })().finally(() => {
      this.sending = null;
      this.schedule();
    });
    return this.sending;
  }

  /** Sends batch after batch until the queue is empty or the api takes
   *  none; whether the queue emptied. */
  private async round(deadline?: AbortSignal): Promise<boolean> {
    if (this.capQueue()) await this.serial(() => writeLines(this.file('queue'), this.queue));
    if (this.queue.length === 0) return true;
    if (!this.origin) {
      console.log('usage events: the platform has not named the account service yet');
      return false;
    }
    while (this.sharing && this.queue.length > 0) {
      const batch = this.queue.slice(0, TELEMETRY_BATCH_EVENTS);
      const timeout = AbortSignal.timeout(SEND_MS);
      let status: number;
      let answer: unknown;
      try {
        // A session of its own: the default session's request filter
        // holds the views' network, and refuses this request.
        const response = await session
          .fromPartition(PARTITION)
          .fetch(`${this.origin}/api/telemetry`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ events: batch }),
            signal: deadline ? AbortSignal.any([deadline, timeout]) : timeout,
          });
        status = response.status;
        answer = await response.json().catch(() => null);
      } catch (e) {
        console.log(`usage events: ${this.origin} did not answer: ${words(e)}`);
        return false;
      }
      if (status === 200) {
        // A 200 that is not the api's answer, from anything between this
        // computer and the api, took nothing.
        if (!isAnswer(answer)) {
          console.log(`usage events: ${this.origin} answered 200 with no answer of the api`);
          return false;
        }
        for (const r of answer.refused)
          console.error(`usage events: the api refused ${r.id}: ${r.reason} ${r.field ?? ''}`);
        await this.serial(() => this.settle(batch));
      } else if (status === 400 || status === 413) {
        console.error(`usage events: the api can never take a batch (HTTP ${status}); dropped`);
        await this.serial(() => this.settle(batch));
      } else {
        console.log(`usage events: the api did not take the batch (HTTP ${status})`);
        return false;
      }
    }
    return true;
  }
}
