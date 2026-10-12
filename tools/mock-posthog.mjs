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

createServer((req, res) => {
  let body = '';
  req.on('data', (chunk) => (body += chunk));
  req.on('end', () => {
    if (req.url === '/mode' && req.method === 'POST') {
      mode = JSON.parse(body).mode;
      return json(res, 200, { mode });
    }
    if (req.url === '/events' && req.method === 'GET') return json(res, 200, events);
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
