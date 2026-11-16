/**
 * Usage events: what the desktop client and the Server record while the
 * person's Share usage data switch is on, and the api's own account events.
 * A sender keeps its events in a queue on disk and sends them in batches to
 * the api's `POST /api/telemetry`, which checks each event against these
 * shapes, refuses the ones that do not fit, and forwards the rest to
 * PostHog. Every shape is closed: no event carries text a person typed, a
 * file name of their own, or an address. `hearthd` mirrors the Server's
 * events and the batch by hand.
 *
 * In PostHog an event keeps its `id` as `uuid`, its `time` as `timestamp`
 * and its `distinct_id`; its properties gain `source` and, where Cloudflare
 * names one, `country`, which a sender never sends, so no event has a
 * property of either name.
 */
import { z } from 'zod';
import { INFERENCE_ERROR_CODES } from './control.ts';
import { APP_ID_PATTERN } from './manifest.ts';
import type { PerformanceReport } from './reports.ts';

/** A sender drops a queued event older than this, and the api refuses it. */
export const TELEMETRY_QUEUE_DAYS = 30;
/** The most events a queue holds; above it the oldest are dropped. */
export const TELEMETRY_QUEUE_EVENTS = 10_000;
/** A sender sends its queue at start, at quit and this often between. */
export const TELEMETRY_SEND_SECONDS = 300;
/** After a send fails the wait doubles from `TELEMETRY_SEND_SECONDS` up to
 *  this, and returns to it after a send that succeeds. */
export const TELEMETRY_BACKOFF_SECONDS = 3600;
/** The most events in one batch. A sender sends batch after batch until its
 *  queue is empty or the api does not take one. */
export const TELEMETRY_BATCH_EVENTS = 100;
/** The sent events a sender keeps for the person to read. */
export const TELEMETRY_SENT_KEPT = 200;
/** The api refuses an event whose time is later than its own clock by more
 *  than this. */
export const TELEMETRY_FUTURE_SECONDS = 3600;

/** A version of Hearthscale or of the Server: `0.2.0`, `0.2.0-rc.3`. */
const version = z.string().regex(/^\d+\.\d+\.\d+(-[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*)?$/);

/** A random UUID: an installation, a Server, an event. */
const uuid = z.uuid();

/** What a device id hashes before the machine id. */
export const DEVICE_ID_PREFIX = 'hearthscale-device:';

/** A computer, the same for its desktop client and its Server across
 *  updates, installs and data folders: the SHA-256, in lowercase hex, of
 *  `DEVICE_ID_PREFIX` followed by the system's machine id, trimmed and in
 *  lowercase. The machine id is Windows's `MachineGuid`, Linux's
 *  `/etc/machine-id` or macOS's `IOPlatformUUID`; in a container, whose
 *  data volume is all of it that lasts, it is the Server's id. A sender
 *  that reads no machine id sends none. */
export const DEVICE_ID = /^[0-9a-f]{64}$/;
const deviceId = z.string().regex(DEVICE_ID);

/** An account's usage id: random, made by the api, and never the account's
 *  own id or its email. The api deletes it with the account, which leaves
 *  the events that carry it with nothing that names the account. */
export const USAGE_ID = /^[A-Za-z0-9]{32}$/;
const accountId = z.string().regex(USAGE_ID);

/** A name the system gives a release, a processor, a graphics device or a
 *  driver: `Windows 11 (26200)`, `AMD Ryzen 9 7950X 16-Core Processor`. */
const systemName = z.string().regex(/^[A-Za-z0-9 ()[\]@.,:;+/_#*!~-]{1,128}$/);

/** The ids a package event sends for a package the Marketplace does not
 *  list: `dev` for an app linked from a folder for development with
 *  `hearthscale dev`, `unlisted` for any other. The Marketplace lists no
 *  package under them. */
export const UNLISTED_PACKAGE_IDS = ['dev', 'unlisted'] as const;

/** The id of a package the Marketplace lists, or one of
 *  `UNLISTED_PACKAGE_IDS`. */
const packageId = z.string().max(64).regex(APP_ID_PATTERN);

/** A model as the performance reports name it: `catalogue:<id>`,
 *  `huggingface:<repo>` or `github:<repo>/<release>`, each followed by
 *  `/<file>` when the model is one file of it; else `custom`. */
const model = z
  .string()
  .max(200)
  .regex(
    /^(custom|catalogue:[\w.-]+\/[\w.-]+|huggingface:[\w.-]+\/[\w.-]+(\/[\w.()+=,@~ -]+)*|github:[\w.-]+\/[\w.-]+\/[\w.-]+(\/[\w.()+=,@~ -]+)?)$/,
  );

/** A runtime build as the engine set names it:
 *  `llama.cpp-win32-x64-cuda-13.4@b11076`. */
const build = z.string().regex(/^[\w.-]{1,100}@[\w.-]{1,100}$/);

const format = z.enum(['gguf', 'safetensors', 'ckpt', 'ggml', 'onnx', 'diffusers']);

/** As the model or its file name states it: `Q4_K_M`, `int8`. */
const quantization = z.string().regex(/^[\w-]{1,32}$/);

const errorKind = z.enum(INFERENCE_ERROR_CODES);
const count = z.int().min(0);
const seconds = z
  .number()
  .min(0)
  .max(30 * 86400);
const perSecond = z.number().min(0).max(1_000_000);
const mebibytes = z.int().min(0).max(16_777_216);
const gigabytes = z.int().min(0).max(65536);

const desktopCommon = {
  app_version: version,
  os: z.enum(['windows', 'macos', 'linux']),
  os_version: systemName.exactOptional(),
  arch: z.enum(['x64', 'arm64']),
  device_id: deviceId.exactOptional(),
  /** While the installation is linked to an account. */
  account_id: accountId.exactOptional(),
};

const serverCommon = {
  ...desktopCommon,
  /** The installation of this computer's desktop client, once it told the
   *  Server. */
  installation_id: uuid.exactOptional(),
};

const envelope = {
  /** Made by the sender when it records the event, so a batch sent twice
   *  is stored once. */
  id: uuid,
  /** When the event happened, in UTC: `2026-10-12T09:37:00.000Z`. */
  time: z.iso.datetime(),
};

function desktop<E extends string, P extends z.ZodRawShape>(event: E, properties: P) {
  return z.strictObject({
    ...envelope,
    source: z.literal('desktop'),
    /** The installation id. */
    distinct_id: uuid,
    event: z.literal(event),
    properties: z.strictObject({ ...desktopCommon, ...properties }),
  });
}

function server<E extends string, P extends z.ZodRawShape>(event: E, properties: P) {
  return z.strictObject({
    ...envelope,
    source: z.literal('server'),
    /** The Server id. */
    distinct_id: uuid,
    event: z.literal(event),
    properties: z.strictObject({ ...serverCommon, ...properties }),
  });
}

function api<E extends string, P extends z.ZodRawShape>(event: E, properties: P) {
  return z.strictObject({
    ...envelope,
    source: z.literal('api'),
    /** The account's usage id. */
    distinct_id: accountId,
    event: z.literal(event),
    properties: z.strictObject(properties),
  });
}

// ---------- Desktop client ----------

/** `dev` and `unlisted` packages send no version. */
const packageChange = {
  package_id: packageId,
  kind: z.enum(['app', 'headless', 'connector', 'theme']),
  version: z
    .string()
    .regex(/^[0-9A-Za-z][0-9A-Za-z.+-]{0,63}$/)
    .exactOptional(),
  /** Installed from the Marketplace, linked with `hearthscale dev`, placed
   *  in or added from a folder, or a connector added by its address. */
  package_source: z.enum(['marketplace', 'dev', 'folder', 'address']),
};

/** The cards of the desktop's first-start walkthrough, in order. */
export const ONBOARDING_STEPS = [
  'welcome',
  'remote',
  'account',
  'security',
  'sharing',
  'models',
  'apps',
] as const;

/** The level of an app's conversation, by the words of the CLI. */
const level = z.enum(['supervised', 'auto', 'full', 'bypass']);

/** A choice of a setting: `setting` names it, `value` is its new value. */
const choice = <S extends string, V extends readonly [string, ...string[]]>(
  setting: S,
  values: V,
) => z.strictObject({ ...desktopCommon, setting: z.literal(setting), value: z.enum(values) });

/** Every setting whose change is recorded: a switch with its new value, a
 *  choice with its new value, or a setting whose value is not sent. */
const settingChanged = z.strictObject({
  ...envelope,
  source: z.literal('desktop'),
  distinct_id: uuid,
  event: z.literal('setting_changed'),
  properties: z.discriminatedUnion('setting', [
    z.strictObject({
      ...desktopCommon,
      setting: z.enum([
        'launch_at_login',
        'start_minimized',
        'server_at_startup',
        'automatic_updates',
        'provider_tools',
        'provider_vision',
        'views_offline',
        'remote_control',
        'model_api',
        'file_reader',
        'headless_attached',
        'connector_attached',
        'connector_tool',
        'memory',
        'memory_user_wide',
        'skill',
        'share_usage',
      ]),
      value: z.boolean(),
    }),
    z.strictObject({
      ...desktopCommon,
      /** `app_setting` is a setting an app declares in its manifest. */
      setting: z.enum(['glass', 'ui_size', 'chat_size', 'keybinding', 'app_setting']),
    }),
    /** The system's browser, or a browser app. */
    choice('browser', ['system', 'app']),
    /** Where a file type opens: the system's app, an app, or ask each time. */
    choice('file_default', ['system', 'app', 'ask']),
    choice('scheme', ['system', 'light', 'dark']),
    /** The built-in one, or another. */
    choice('theme', ['default', 'other']),
    choice('icons', ['default', 'other']),
    choice('font', ['default', 'other']),
    /** The colourway of either scheme. */
    choice('colourway', ['default', 'ember', 'moss', 'ocean', 'other']),
    /** The global level. */
    choice('level', ['supervised', 'auto', 'full']),
    /** An app's own level, or the global one. */
    choice('app_level', ['global', 'supervised', 'auto', 'full', 'bypass']),
    /** The model of a task, by default or for one app: the recommended
     *  one, or one the person chose. */
    choice('role_model', ['recommended', 'chosen']),
    choice('app_model', ['recommended', 'chosen']),
  ]),
});

const desktopEvents = [
  desktop('installation_created', {}),
  desktop('app_started', {
    after_update: z.boolean(),
    /** After an update: the version that ran before. */
    previous_version: version.exactOptional(),
  }),
  desktop('app_updated', { from: version, to: version }),
  /** Every hour and at quit, for the time since the last one. */
  desktop('app_usage', {
    foreground_seconds: z.int().min(0).max(3600),
    running_seconds: z.int().min(0).max(3600),
  }),
  desktop('onboarding_step', {
    step: z.enum(ONBOARDING_STEPS),
    outcome: z.enum(['completed', 'skipped']),
  }),
  desktop('onboarding_finished', {}),
  desktop('account_linked', {
    /** Where the person started the link. */
    method: z.enum(['onboarding', 'account', 'providers']),
  }),
  desktop('account_unlinked', {
    /** The person signed out, or the api no longer knew the device. */
    method: z.enum(['signed_out', 'revoked']),
  }),
  desktop('app_opened', { app_id: packageId, from: z.enum(['rail', 'tab', 'launcher']) }),
  desktop('package_installed', packageChange),
  desktop('package_removed', packageChange),
  desktop('package_enabled', packageChange),
  desktop('package_disabled', packageChange),
  /** A conversation's first message, by the rule of `message_sent`: a
   *  conversation starts at its first message, not when it is created. */
  desktop('conversation_started', { app_id: packageId }),
  /** One message to a conversation, while the client is attached: from the
   *  person, from a view, or from an app such as a schedule's run. A
   *  message an agent sends, and any message to an agent's helper, is not
   *  one. */
  desktop('message_sent', {
    app_id: packageId,
    /** A Hearthscale Server on this computer or on another, or any other
     *  provider. */
    model_location: z.enum(['this_computer', 'another_computer', 'provider']),
    /** The Server that answered, for a Hearthscale Server. */
    server_id: uuid.exactOptional(),
  }),
  desktop('approval_answered', {
    level,
    /** Allowed once, for the conversation, always, or not. */
    answer: z.enum(['once', 'session', 'always', 'no']),
  }),
  desktop('tile_split', {}),
  desktop('tab_opened', {
    kind: z.enum([
      'launcher',
      'conversation',
      'settings',
      'docs',
      'market',
      'account',
      'surface',
      'view',
      'result',
    ]),
  }),
  settingChanged,
] as const;

// ---------- Server ----------

const serverEvents = [
  server('server_installed', {}),
  server('server_started', {
    cpu: systemName.exactOptional(),
    threads: z.int().min(1).max(1024),
    memory_gb: gigabytes,
    /** The graphics devices the Server can run models on. */
    gpus: z
      .array(
        z.strictObject({
          name: systemName,
          memory_gb: gigabytes,
          /** It takes its memory from the system's, as Apple silicon does. */
          unified: z.boolean(),
          driver: systemName.exactOptional(),
        }),
      )
      .max(16),
  }),
  server('server_updated', { from: version, to: version }),
  server('model_download_finished', {
    model,
    format,
    quantization: quantization.exactOptional(),
    size_gb: z.number().min(0).max(10000),
    seconds,
    /** `cancelled` when the person paused it. */
    outcome: z.enum(['completed', 'failed', 'cancelled']),
    /** When it failed. */
    error_kind: errorKind.exactOptional(),
  }),
  server('model_load_finished', {
    model,
    build,
    quantization: quantization.exactOptional(),
    /** The context the runtime allocated, in tokens. */
    context: z.int().min(0).max(16_777_216).exactOptional(),
    /** Whether all, some or none of the model's layers are on graphics
     *  devices. */
    offload: z.enum(['full', 'partial', 'none']).exactOptional(),
    /** Graphics memory the model holds, in MiB, all devices together. */
    device_mib: mebibytes.exactOptional(),
    /** System memory the model holds, in MiB. */
    host_mib: mebibytes.exactOptional(),
    seconds,
    outcome: z.enum(['completed', 'failed']),
    /** When it failed. */
    error_kind: errorKind.exactOptional(),
  }),
  /** Every hour, per model and origin, for the hour's chat requests. */
  server('model_usage', {
    model,
    /** Requests from this computer, or from another over iroh. */
    origin: z.enum(['this_computer', 'another_computer']),
    requests: count,
    /** Every token of the prompts, those the runtime took from its cache
     *  among them. */
    prompt_tokens: count,
    answer_tokens: count,
    /** Medians in tokens per second, as the reports measure them, of the
     *  requests whose answers state the runtime's timings. */
    prompt_per_second: perSecond.exactOptional(),
    answer_per_second: perSecond.exactOptional(),
  }),
  server('runtime_failed', {
    build,
    error_kind: errorKind,
    /** The model it ran, where the failure is one model's. */
    model: model.exactOptional(),
    /** The code its process exited with; Windows states a code such as
     *  0xC0000005 unsigned. */
    exit_code: z.int().min(-2_147_483_648).max(4_294_967_295).exactOptional(),
    /** The signal that ended its process, on Linux and macOS. */
    signal: z.int().min(1).max(64).exactOptional(),
    /** The source file and line its last log line names: `main.cpp:975`. */
    place: z
      .string()
      .regex(/^[\w.-]{1,64}:\d{1,6}$/)
      .exactOptional(),
  }),
] as const;

/** Every event a sender may send to `POST /api/telemetry`. */
export const telemetryEvent = z.discriminatedUnion('event', [...desktopEvents, ...serverEvents]);
export type TelemetryEvent = z.output<typeof telemetryEvent>;
export type DesktopEvent = Extract<TelemetryEvent, { source: 'desktop' }>;
export type ServerEvent = Extract<TelemetryEvent, { source: 'server' }>;

// ---------- Api ----------

/** The api's own events, which it sends to PostHog itself. */
export const apiEvent = z.discriminatedUnion('event', [
  api('account_created', {}),
  api('signed_in', { method: z.enum(['google', 'github', 'huggingface', 'email', 'passkey']) }),
  api('device_linked', {
    /** The desktop's platform, or a Server. */
    kind: z.enum(['platform', 'inference']),
  }),
]);
export type ApiEvent = z.output<typeof apiEvent>;

// ---------- The route ----------

/** The body of `POST /api/telemetry`. Each event is checked on its own;
 *  the batch is refused whole only when it is not this shape. */
export const telemetryBatch = z.strictObject({
  events: z
    .array(z.looseObject({ id: uuid }))
    .min(1)
    .max(TELEMETRY_BATCH_EVENTS),
});

/** Why the api refused one event of a batch: it does not fit its shape,
 *  it is older than `TELEMETRY_QUEUE_DAYS`, or later than
 *  `TELEMETRY_FUTURE_SECONDS` ahead. */
export interface TelemetryRefusal {
  id: string;
  reason: 'invalid' | 'too_old' | 'in_future';
  /** For `invalid`, where the event first breaks its shape:
   *  `properties.step`. */
  field?: string;
}

/**
 * The answer of `POST /api/telemetry` with status 200: every event not
 * refused went to PostHog. The sender removes the whole batch from its
 * queue, refused events with the rest. With 429 or 503 nothing was taken
 * and the sender keeps the batch for its next send; with 400 or 413 the
 * batch can never be taken and the sender drops it.
 */
export interface TelemetryAnswer {
  ok: true;
  refused: TelemetryRefusal[];
}

// ---------- The Server's state ----------

/**
 * What the Server's `GET /local/telemetry` answers, and
 * `PUT /local/telemetry/sharing` with `{ on }` after it sets the switch.
 * `PUT /local/telemetry/installation` with `{ installationId }` tells the
 * Server the installation of this computer's desktop client, which its
 * events then carry.
 */
export interface TelemetryState {
  /** The Share usage data switch: the Server's usage events and its daily
   *  performance reports. */
  sharing: boolean;
  /** The Server's id, the `distinct_id` of its events. */
  serverId: string;
  /** The events not sent yet, oldest first, as they will leave. */
  queue: ServerEvent[];
  /** The last `TELEMETRY_SENT_KEPT` events sent, newest first, exactly as
   *  they left. */
  sent: ServerEvent[];
  /** The report the Server sends next: a finished week that waits to be
   *  sent, else the week so far, from the moment the switch turned on.
   *  Null while the switch is off or there is nothing to report. */
  nextReport: PerformanceReport | null;
  /** Every report sent from this computer that it still keeps, newest
   *  first, exactly as sent. */
  sentReports: PerformanceReport[];
}
