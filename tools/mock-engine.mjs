// A person-run stand-in for an engine: an OpenAI-compatible endpoint that
// lists one model and answers a completion the way its mode says. Added
// to the daemon as an OpenAI-compatible provider record, it makes the
// failure paths of compaction reproducible on demand.
//
//   node tools/mock-engine.mjs [--port 8766] [--mode normal|empty|overflow|overflow-once|cut|unclosed]
//
// `normal` streams a short answer with token counts; `empty` streams a
// reply with no text; `overflow` refuses with `context_overflow`, as a
// runtime does when the prompt is larger than its window; `overflow-once`
// refuses one request and answers normally from then on; `cut` stops the
// stream part way through the answer, with no `finish_reason` and no
// `[DONE]`, as a provider whose connection drops does; `unclosed` streams the
// normal answer but leaves out `[DONE]`. `POST /mode`
// with `{ "mode": "…" }` switches the mode while it runs, and
// `GET /requests` lists the prompt sizes it was sent.
import { createServer } from 'node:http';

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const at = args.indexOf(`--${name}`);
  return at === -1 ? fallback : args[at + 1];
};
const port = Number(flag('port', '8766'));
let mode = flag('mode', 'normal');
const requests = [];

const json = (res, status, body) => {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify(body));
};

createServer((req, res) => {
  let body = '';
  req.on('data', (chunk) => (body += chunk));
  req.on('end', () => {
    if (req.url === '/v1/models') return json(res, 200, { data: [{ id: 'mock' }] });
    if (req.url === '/mode' && req.method === 'POST') {
      mode = JSON.parse(body).mode;
      return json(res, 200, { mode });
    }
    if (req.url === '/requests') return json(res, 200, requests);
    if (req.url !== '/v1/chat/completions') return json(res, 404, { error: 'no such route' });
    const parsed = JSON.parse(body || '{}');
    const chars = JSON.stringify(parsed.messages ?? []).length;
    requests.push({
      at: new Date().toISOString(),
      chars,
      messages: (parsed.messages ?? []).length,
      mode,
    });
    if (mode === 'overflow' || mode === 'overflow-once') {
      if (mode === 'overflow-once') mode = 'normal';
      return json(res, 400, {
        error: {
          code: 'context_overflow',
          message: `the prompt of ${chars} characters exceeds the context window`,
        },
      });
    }
    res.setHeader('content-type', 'text/event-stream');
    const send = (frame) => res.write(`data: ${JSON.stringify(frame)}\n\n`);
    if (mode === 'cut') {
      send({ choices: [{ delta: { content: 'A short answer ' } }] });
      return res.end();
    }
    if (mode === 'normal' || mode === 'unclosed') {
      send({ choices: [{ delta: { content: 'A short answer ' } }] });
      send({ choices: [{ delta: { content: 'from the stand-in.' }, finish_reason: 'stop' }] });
    } else {
      send({ choices: [{ delta: { content: '' }, finish_reason: 'stop' }] });
    }
    send({
      usage: { prompt_tokens: Math.ceil(chars / 4), completion_tokens: mode === 'empty' ? 0 : 6 },
      choices: [],
    });
    if (mode === 'unclosed') return res.end();
    res.end('data: [DONE]\n\n');
  });
}).listen(port, '127.0.0.1', () =>
  console.log(`mock engine on http://127.0.0.1:${port}, mode ${mode}`),
);
