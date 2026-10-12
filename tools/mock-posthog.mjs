// A person-run stand-in for PostHog's batch capture, the endpoint the api
// forwards usage events to. Set the api's POSTHOG_HOST to its address and
// POSTHOG_PROJECT_TOKEN to its token, and every forwarded event lands here
// instead of in a PostHog project.
//
//   node tools/mock-posthog.mjs [--port 8767] [--token phc_local] [--mode normal|down|slow]
//
// `normal` keeps each event of a batch and answers 200; `down` answers 503
// to every batch, as PostHog does in an outage; `slow` holds each batch for
// 30 seconds before it answers, longer than the api waits. A batch with
// another project token is refused with 401. `POST /mode` with
// `{ "mode": "…" }` switches the mode while it runs, and `GET /events`
// lists every event kept, oldest first, with the time it came.
import { createServer } from 'node:http';
import { gunzipSync } from 'node:zlib';

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const at = args.indexOf(`--${name}`);
  return at === -1 ? fallback : args[at + 1];
};
const port = Number(flag('port', '8767'));
const token = flag('token', 'phc_local');
let mode = flag('mode', 'normal');
const events = [];

const json = (res, status, body) => {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify(body));
};

// ---------- posthog-js routes ----------
//
// The site's `posthog-js` (built with POSTHOG_HOST at this stand-in and
// POSTHOG_PROJECT_TOKEN at its token) runs in its cookieless mode. It reads
// its remote settings from `GET /array/<token>/config`, which here are the
// project's: autocapture, heatmaps, dead clicks, web vitals and exceptions
// on; session replay, surveys and feature flags off. It sends its events to
// `/e/`, gzip-compressed, or form-encoded base64 from a page-leave beacon
// whose gzip failed. A cookieless event arrives with the distinct id
// `$posthog_cookieless`, and the stand-in treats it as a project with
// cookieless tracking on does: the distinct id becomes a hash of the
// request's IP address, the user agent, the site's domain and the project,
// salted for the event's calendar day; the session id is kept for the hash
// until 30 minutes pass with no event; the user agent is dropped, and the
// IP address is never kept. An event that lacks the user agent or the host
// is not kept, as PostHog drops it. Each event lands in `events` beside the
// api's, and `GET /requests` lists every request posthog-js made, oldest
// first: its method, its address, its encoding and the names of the events
// it carried. An event with another project token is refused with 401.
import { createHmac, randomBytes } from 'node:crypto';

/** Every request posthog-js made. */
const requests = [];

/** The remote settings of the website's project. */
const remoteConfig = () => ({
  supportedCompression: ['gzip', 'gzip-js'],
  hasFeatureFlags: false,
  autocapture_opt_out: false,
  autocaptureExceptions: true,
  captureDeadClicks: true,
  capturePerformance: { network_timing: false, web_vitals: true },
  heatmaps: true,
  surveys: false,
  sessionRecording: false,
});

/** Whether a request is one of posthog-js's, or the list of them. */
function isPostHogJs(req) {
  const path = new URL(req.url ?? '/', 'http://stand-in').pathname;
  return path === '/requests' || path.startsWith('/array/') || path === '/e/';
}

/** The salt of each calendar day, made at the day's first event. */
const salts = new Map();
/** Each hash's session: its id and the time of its last event. */
const sessions = new Map();
const SESSION_IDLE_MS = 30 * 60_000;

/** A cookieless event as PostHog keeps it, or null where it drops it.
 *  The day is the event's own, in the visitor's time zone; the domain is
 *  the host's last two labels with its port. */
function cookieless(event, ip, received) {
  const { $raw_user_agent: agent, $host: host, $timezone: zone } = event.properties;
  if (!agent || !host) return null;
  const time = Date.parse(event.timestamp ?? received);
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: zone ?? 'UTC' }).format(time);
  if (!salts.has(day)) salts.set(day, randomBytes(16));
  const [name, port] = host.split(':');
  const domain = name.split('.').slice(-2).join('.') + (port ? `:${port}` : '');
  const hash = createHmac('sha256', salts.get(day))
    .update(`${token}-${ip}-${domain}-${agent}`)
    .digest()
    .subarray(0, 16)
    .toString('base64')
    .replace(/=+$/, '');
  const session = sessions.get(hash);
  const sessionId = session && time - session.last <= SESSION_IDLE_MS ? session.id : randomUUID();
  sessions.set(hash, { id: sessionId, last: time });
  const properties = {
    ...event.properties,
    distinct_id: `cookieless_${hash}`,
    $device_id: `cookielessd_${hash}`,
    $session_id: sessionId,
  };
  delete properties.$raw_user_agent;
  return { ...event, properties };
}

/** The JSON a posthog-js body carries, gzip or the base64 `data` field. */
function decodePostHogJs(raw) {
  if (raw[0] === 0x1f && raw[1] === 0x8b) return { encoding: 'gzip', data: gunzipSync(raw) };
  const data = new URLSearchParams(raw.toString()).get('data') ?? '';
  return { encoding: 'base64', data: Buffer.from(data, 'base64') };
}

function answerPostHogJs(req, res, raw) {
  const url = new URL(req.url ?? '/', 'http://stand-in');
  // The site's pages read the answers across origins, with no credentials.
  res.setHeader('access-control-allow-origin', '*');
  if (url.pathname === '/requests') return json(res, 200, requests);
  const received = new Date().toISOString();
  const request = { received, method: req.method, url: req.url };
  requests.push(request);
  const config = /^\/array\/([^/]+)\/config$/.exec(url.pathname);
  if (config) return config[1] === token ? json(res, 200, remoteConfig()) : json(res, 401, {});
  const { encoding, data } = decodePostHogJs(raw);
  const parsed = JSON.parse(data.toString() || '[]');
  const batch = Array.isArray(parsed) ? parsed : (parsed.batch ?? [parsed]);
  Object.assign(request, { encoding, events: batch.map((event) => event.event) });
  if (batch.some((event) => event.properties?.token !== token)) return json(res, 401, {});
  const ip = req.socket.remoteAddress;
  const kept = batch
    .map((event) => (event.properties.$cookieless_mode ? cookieless(event, ip, received) : event))
    .filter((event) => event !== null);
  for (const event of kept) events.push({ received, ...event });
  console.log(`${received} kept ${kept.length} of ${batch.length} posthog-js events`);
  return json(res, 200, { status: 1 });
}
// ---------- end of posthog-js routes ----------

createServer((req, res) => {
  const raw = [];
  req.on('data', (chunk) => raw.push(chunk));
  req.on('end', () => {
    // Decoded whole: a character can lie across two chunks.
    const body = Buffer.concat(raw).toString();
    if (req.url?.startsWith('/api/projects/')) return answerQuery(req, res, body);
    if (req.url === '/mode' && req.method === 'POST') {
      mode = JSON.parse(body).mode;
      return json(res, 200, { mode });
    }
    if (req.url === '/events' && req.method === 'GET') return json(res, 200, events);
    if (isPostHogJs(req)) return answerPostHogJs(req, res, Buffer.concat(raw));
    if (!['/batch', '/batch/'].includes(req.url ?? '') || req.method !== 'POST') {
      return json(res, 404, { error: 'no such route' });
    }
    const parsed = JSON.parse(body || '{}');
    if (parsed.api_key !== token) {
      return json(res, 401, { type: 'authentication_error', code: 'invalid_api_key' });
    }
    if (mode === 'down') return json(res, 503, { error: 'unavailable' });
    const take = () => {
      const received = new Date().toISOString();
      for (const event of parsed.batch ?? []) events.push({ received, ...event });
      console.log(`${received} kept ${(parsed.batch ?? []).length} events`);
      json(res, 200, { status: 1 });
    };
    if (mode === 'slow') return void setTimeout(take, 30_000);
    return take();
  });
}).listen(port, '127.0.0.1', () =>
  console.log(`mock PostHog on http://127.0.0.1:${port}, token ${token}, mode ${mode}`),
);

// ---------- HogQL query endpoint ----------
// PostHog's query API as the usage dashboard calls it, over the events
// kept above: `POST /api/projects/<id>/query/` with `Authorization: Bearer
// <key>` and `{ "query": { "kind": "HogQLQuery", "query": "…" } }`,
// answered `{ "results": [[…]], "columns": […] }`. Set the api's
// POSTHOG_APP_HOST to this address, POSTHOG_PROJECT_ID to `--project` and
// POSTHOG_PERSONAL_API_KEY to `--personal-key`:
//
//   node tools/mock-posthog.mjs [--project 1] [--personal-key phx_local]
//
// A query runs in an in-memory SQLite (`node:sqlite`) over every event
// kept: its `properties.<key>` become `json_extract`, and the ClickHouse
// functions the dashboard calls are defined below in JavaScript, so it
// answers the dashboard's queries, not all of HogQL. A website event
// takes its distinct id from its properties, where posthog-js puts it.
// Another key gets 401, another project 404, a query SQLite
// cannot run 400 with the reason, and every query 503 while the mode is
// `down`. Each query is logged with its first line.
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const project = flag('project', '1');
const personalKey = flag('personal-key', 'phx_local');
const store = new DatabaseSync(':memory:');
store.exec(
  'CREATE TABLE events (uuid TEXT, event TEXT, distinct_id TEXT, timestamp TEXT, properties TEXT)',
);
let stored = 0;

/** A date or a time of a query as its day: `2026-10-12`. */
const dayOf = (value) => String(value).slice(0, 10);

/** A date or a time moved back by whole days, in the same form. */
function back(value, days) {
  const text = String(value);
  const time = Date.parse(text.length === 10 ? `${text}T00:00:00Z` : text);
  const moved = new Date(time - days * 86_400_000).toISOString();
  return text.length === 10 ? moved.slice(0, 10) : moved;
}

/** The Monday of a date's or a time's week. */
function mondayOf(value) {
  const day = new Date(`${dayOf(value)}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day.toISOString().slice(0, 10);
}

for (const [name, fn] of Object.entries({
  now: () => new Date().toISOString(),
  today: () => new Date().toISOString().slice(0, 10),
  toDate: (value) => (value === null ? null : dayOf(value)),
  toMonday: (value) => (value === null ? null : mondayOf(value)),
  subtractDays: (value, days) => back(value, days),
  subtractWeeks: (value, weeks) => back(value, weeks * 7),
  dateDiff: (unit, from, to) => {
    if (!['day', 'week'].includes(unit)) throw new Error(`dateDiff of ${unit} is not known here`);
    const days = (Date.parse(dayOf(to)) - Date.parse(dayOf(from))) / 86_400_000;
    return Math.round(unit === 'week' ? days / 7 : days);
  },
  toFloat: (value) =>
    value === null || value === '' || Number.isNaN(Number(value)) ? null : Number(value),
})) {
  store.function(name, fn);
}

// The array functions pass an array or a tuple to each other as JSON text,
// the one form a SQLite function returns that holds either; a tuple is a
// JSON array of its elements.

/** JSONExtract into `Array(Tuple(<name> Float64|String, …))`: each object of
 *  the array at the keys, its named values in the tuple's order, 0 or ''
 *  where one is missing. */
store.function('JSONExtract', { varargs: true }, (json, ...args) => {
  const type = args.pop();
  const fields = /^Array\(Tuple\((.+)\)\)$/
    .exec(type)?.[1]
    .split(', ')
    .map((f) => f.split(' '));
  if (!fields) throw new Error(`JSONExtract into ${type} is not known here`);
  let value = JSON.parse(json);
  for (const key of args) value = value?.[key];
  const rows = Array.isArray(value) ? value : [];
  return JSON.stringify(
    rows.map((row) => fields.map(([name, kind]) => row?.[name] ?? (kind === 'Float64' ? 0 : ''))),
  );
});
/** Tuples in ascending order, element by element. */
const compare = (a, b) => {
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  return 0;
};
store.function('arraySort', (array) => JSON.stringify(JSON.parse(array).sort(compare)));
/** An element by its place from 1, or from the end for a negative one;
 *  NULL where there is none. */
store.function('arrayElement', (array, place) => {
  const items = JSON.parse(array);
  const item = items[place > 0 ? place - 1 : items.length + place];
  return item === undefined ? null : JSON.stringify(item);
});
store.function('tupleElement', (tuple, place) =>
  tuple === null ? null : JSON.parse(tuple)[place - 1],
);

const distinct = (step) => ({ start: () => new Set(), step, result: (seen) => seen.size });
for (const [name, aggregate] of Object.entries({
  uniqExact: distinct((seen, value) => (value === null ? seen : seen.add(value))),
  uniqExactIf: distinct((seen, value, condition) =>
    condition && value !== null ? seen.add(value) : seen,
  ),
  countIf: { start: 0, step: (n, condition) => n + (condition ? 1 : 0) },
  sumIf: {
    start: null,
    step: (sum, value, condition) => (condition && value !== null ? (sum ?? 0) + value : sum),
  },
  avgIf: {
    start: () => [0, 0],
    step: ([sum, n], value, condition) =>
      condition && value !== null ? [sum + value, n + 1] : [sum, n],
    result: ([sum, n]) => (n === 0 ? null : sum / n),
  },
  argMax: {
    start: null,
    step: (best, value, by) => (best === null || by > best[1] ? [value, by] : best),
    result: (best) => best?.[0] ?? null,
  },
  argMin: {
    start: null,
    step: (best, value, by) => (best === null || by < best[1] ? [value, by] : best),
    result: (best) => best?.[0] ?? null,
  },
  any: { start: null, step: (first, value) => first ?? value },
})) {
  store.aggregate(name, aggregate);
}

/** Copies the events kept since the last query into the table. */
function storeNew() {
  const insert = store.prepare('INSERT INTO events VALUES (?, ?, ?, ?, ?)');
  for (; stored < events.length; stored += 1) {
    const { received, uuid, event, distinct_id, timestamp, properties = {} } = events[stored];
    insert.run(
      uuid ?? randomUUID(),
      event,
      distinct_id ?? properties.distinct_id ?? '',
      new Date(timestamp ?? received).toISOString(),
      JSON.stringify(properties),
    );
  }
}

/** HogQL's property access as SQLite's: `properties.$pathname` is
 *  `json_extract(properties, '$."$pathname"')`. */
const toSqlite = (hogql) =>
  hogql.replace(/\b((?:\w+\.)?)properties((?:\.\$?\w+)+)/g, (_match, table, path) => {
    const keys = path
      .slice(1)
      .split('.')
      .map((key) => `."${key}"`);
    return `json_extract(${table}properties, '$${keys.join('')}')`;
  });

function answerQuery(req, res, body) {
  if (req.method !== 'POST' || req.url !== `/api/projects/${project}/query/`) {
    return json(res, 404, { type: 'invalid_request', code: 'not_found', detail: 'Not found.' });
  }
  if (req.headers.authorization !== `Bearer ${personalKey}`) {
    return json(res, 401, {
      type: 'authentication_error',
      code: 'authentication_failed',
      detail: 'Personal API key found in request Authorization header is invalid.',
    });
  }
  if (mode === 'down') return json(res, 503, { detail: 'unavailable' });
  const query = JSON.parse(body || '{}').query;
  if (query?.kind !== 'HogQLQuery' || typeof query.query !== 'string') {
    return json(res, 400, { type: 'validation_error', detail: 'Only a HogQLQuery is answered.' });
  }
  console.log(`${new Date().toISOString()} query ${query.query.split('\n')[0].trim()}`);
  storeNew();
  try {
    const statement = store.prepare(toSqlite(query.query));
    statement.setReturnArrays(true);
    const results = statement.all();
    return json(res, 200, {
      results,
      columns: statement.columns().map((column) => column.name),
    });
  } catch (error) {
    return json(res, 400, { type: 'validation_error', code: 'query_error', detail: error.message });
  }
}
