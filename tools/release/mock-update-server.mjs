// Serves a release directory over loopback, so the whole update flow can
// be driven by hand without cutting a public release. `latest.yml`, the
// package and its blockmap go in the directory; the client reaches it with
// HEARTHSCALE_MOCK_UPDATES=1.
//
//   node tools/release/mock-update-server.mjs <release-mock-dir>
//
// Every request is printed, so "no further request reached the feed" is a
// fact that can be read rather than inferred.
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
  // The updater asks for byte ranges when it downloads differentially.
  const range = /^bytes=(\d+)-(\d+)?$/.exec(req.headers.range ?? '');
  const start = range ? Number(range[1]) : 0;
  const end = range?.[2] ? Number(range[2]) : info.size - 1;
  console.log(
    `${req.method} ${req.url} -> ${range ? 206 : 200} ${end - start + 1}/${info.size} bytes`,
  );
  resp.writeHead(range ? 206 : 200, {
    'content-length': String(end - start + 1),
    'accept-ranges': 'bytes',
    ...(range && { 'content-range': `bytes ${start}-${end}/${info.size}` }),
  });
  createReadStream(file, { start, end }).pipe(resp);
}).listen(PORT, '127.0.0.1', () => console.log(`mock update feed: ${root} on port ${PORT}`));
