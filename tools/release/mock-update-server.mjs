// Serves a release directory over loopback, so the whole update flow can
// be driven by hand without cutting a public release. `latest.yml`, the
// package and its blockmap go in the directory; the client reaches it with
// HEARTHSCALE_MOCK_UPDATES=1.
//
//   node tools/release/mock-update-server.mjs <release-mock-dir>
//
// Every request is printed, so "no further request reached the feed" is a
// fact that can be read rather than inferred. A request for several byte
// ranges, as a differential download makes, answers one multipart body.
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join, relative, resolve, sep } from 'node:path';

const PORT = 7284;

const root = resolve(process.argv[2] ?? '');
if (!process.argv[2]) {
  console.error('usage: node tools/release/mock-update-server.mjs <release-mock-dir>');
  process.exit(1);
}

/** The path under the root a request names, or null when it leaves the
 *  root or carries a NUL escape. */
function resolveUnderRoot(target) {
  if (target.includes('%00') || target.includes('\0')) return null;
  let decoded;
  try {
    decoded = decodeURIComponent(new URL(target, 'http://127.0.0.1').pathname);
  } catch {
    return null;
  }
  if (decoded.includes('\0')) return null;
  const file = resolve(join(root, decoded));
  const inside = relative(root, file);
  return inside.startsWith(`..${sep}`) || inside === '..' ? null : file;
}

/** The ranges a `Range` header asks for, in its order and clamped to the
 *  file; null without one, and none for one that cannot be served. */
function rangesOf(header, size) {
  if (!header) return null;
  const asked = /^bytes=(.+)$/.exec(header);
  if (!asked) return [];
  const ranges = [];
  for (const part of asked[1].split(',')) {
    const bounds = /^\s*(\d*)-(\d*)\s*$/.exec(part);
    if (!bounds || (bounds[1] === '' && bounds[2] === '')) return [];
    const [start, end] =
      bounds[1] === ''
        ? [Math.max(0, size - Number(bounds[2])), size - 1]
        : [Number(bounds[1]), bounds[2] === '' ? size - 1 : Math.min(Number(bounds[2]), size - 1)];
    if (start > end || start >= size) return [];
    ranges.push([start, end]);
  }
  return ranges;
}

createServer(async (req, resp) => {
  const file = resolveUnderRoot(req.url ?? '/');
  if (!file) {
    console.log(`${req.method} ${req.url} -> 400`);
    resp.writeHead(400).end('bad path');
    return;
  }
  const info = await stat(file).catch(() => null);
  if (!info?.isFile()) {
    console.log(`${req.method} ${req.url} -> 404`);
    resp.writeHead(404).end('not found');
    return;
  }
  // The updater asks for byte ranges when it downloads differentially: one
  // range alone, or several at once, which go back as one multipart body.
  const ranges = rangesOf(req.headers.range, info.size);
  if (ranges?.length === 0) {
    console.log(`${req.method} ${req.url} -> 416 ${req.headers.range}`);
    resp.writeHead(416, { 'content-range': `bytes */${info.size}` }).end();
    return;
  }
  if (!ranges || ranges.length === 1) {
    const [start, end] = ranges?.[0] ?? [0, info.size - 1];
    console.log(
      `${req.method} ${req.url} -> ${ranges ? 206 : 200} ${end - start + 1}/${info.size} bytes`,
    );
    resp.writeHead(ranges ? 206 : 200, {
      'content-length': String(end - start + 1),
      'accept-ranges': 'bytes',
      ...(ranges && { 'content-range': `bytes ${start}-${end}/${info.size}` }),
    });
    createReadStream(file, { start, end }).pipe(resp);
    return;
  }
  const boundary = `hearthscale-${randomBytes(12).toString('hex')}`;
  const heads = ranges.map(
    ([start, end], i) =>
      `${i === 0 ? '' : '\r\n'}--${boundary}\r\ncontent-type: application/octet-stream\r\n` +
      `content-range: bytes ${start}-${end}/${info.size}\r\n\r\n`,
  );
  const close = `\r\n--${boundary}--\r\n`;
  const length = ranges.reduce(
    (sum, [start, end], i) => sum + Buffer.byteLength(heads[i]) + end - start + 1,
    Buffer.byteLength(close),
  );
  console.log(`${req.method} ${req.url} -> 206 ${ranges.length} ranges, ${length} bytes`);
  resp.writeHead(206, {
    'content-type': `multipart/byteranges; boundary=${boundary}`,
    'content-length': String(length),
    'accept-ranges': 'bytes',
  });
  for (const [i, [start, end]] of ranges.entries()) {
    resp.write(heads[i]);
    for await (const chunk of createReadStream(file, { start, end })) {
      if (!resp.write(chunk)) await once(resp, 'drain');
    }
  }
  resp.end(close);
}).listen(PORT, '127.0.0.1', () => console.log(`mock update feed: ${root} on port ${PORT}`));
