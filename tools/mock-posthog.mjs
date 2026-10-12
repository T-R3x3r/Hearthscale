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
// POSTHOG_PROJECT_TOKEN at its token) reads its remote settings from
// `GET /array/<token>/config`, which here are the project's: autocapture,
// session replay with console logs and network timing, heatmaps, dead
// clicks, web vitals and exceptions on, surveys and feature flags off. It
// sends its events to `/e/` and its replay to `/s/`, gzip-compressed, or
// form-encoded base64 from a page-leave beacon whose gzip failed. Each event
// lands in `events` beside the api's, replay as `$snapshot` events, and
// `GET /requests` lists every request posthog-js made, oldest first: its
// method, its address, its encoding and the names of the events it carried.
// An event with another project token is refused with 401.

/** Every request posthog-js made. */
const requests = [];

/** The remote settings of the website's project. */
const remoteConfig = () => ({
  supportedCompression: ['gzip', 'gzip-js'],
  hasFeatureFlags: false,
  autocapture_opt_out: false,
  autocaptureExceptions: true,
  captureDeadClicks: true,
  capturePerformance: { network_timing: true, web_vitals: true },
  heatmaps: true,
  surveys: false,
  sessionRecording: { endpoint: '/s/', consoleLogRecordingEnabled: true },
});

/** Whether a request is one of posthog-js's, or the list of them. */
function isPostHogJs(req) {
  const path = new URL(req.url ?? '/', 'http://stand-in').pathname;
  return path === '/requests' || path.startsWith('/array/') || ['/e/', '/s/'].includes(path);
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
  for (const event of batch) events.push({ received, ...event });
  console.log(`${received} kept ${batch.length} posthog-js events from ${url.pathname}`);
  return json(res, 200, { status: 1 });
}
// ---------- end of posthog-js routes ----------

createServer((req, res) => {
  const raw = [];
  req.on('data', (chunk) => raw.push(chunk));
  let body = '';
  req.on('data', (chunk) => (body += chunk));
  req.on('end', () => {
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
