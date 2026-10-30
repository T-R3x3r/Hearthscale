/**
 * A publisher's picture comes from the Server, out of what it keeps of
 * the Hub's answers: an owner whose picture is kept answers its bytes, its
 * media type and a day's cache, in either case of its name; an owner the
 * Hub names no picture for answers 404 in the contract's error body; and
 * a name that is not one Hub path segment, `..`, `a/b`, an empty name or
 * one with a space, is refused with 400. Both owners are kept as checked
 * now, so nothing is read from the Hub.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { request, type IncomingHttpHeaders } from 'node:http';
import { png } from '../../lib/media.ts';
import { startServer, writePictures, type Server } from '../../lib/server.ts';
import { LOOPBACK_PORT, type InferenceError } from '../../../packages/contract/src/index.ts';

const PICTURE = png(8, 8);
const KEPT = 'kept-publisher';
const NONE = 'pictureless-publisher';

let server: Server;

before(async () => {
  ({ server } = await startServer({
    models: [],
    stage: (staged) =>
      writePictures(staged.data, {
        [KEPT]: { type: 'image/png', bytes: PICTURE },
        [NONE]: null,
      }),
  }));
});

after(async () => {
  await server?.stop();
});

interface Got {
  status: number;
  headers: IncomingHttpHeaders;
  bytes: Buffer;
}

/** A GET of an owner's picture with the install's token, its path sent as
 *  it is written: `fetch` resolves a `..` segment before it sends. */
const picture = (owner: string) =>
  new Promise<Got>((done, fail) => {
    const asked = request(
      {
        host: '127.0.0.1',
        port: LOOPBACK_PORT,
        path: `/v1/publishers/${owner}/picture`,
        headers: { authorization: `Bearer ${server.token}` },
      },
      (answer) => {
        const parts: Buffer[] = [];
        answer.on('data', (part: Buffer) => parts.push(part));
        answer.on('end', () =>
          done({
            status: answer.statusCode!,
            headers: answer.headers,
            bytes: Buffer.concat(parts),
          }),
        );
        answer.on('error', fail);
      },
    );
    asked.on('error', fail);
    asked.end();
  });

const errorIn = (got: Got) => (JSON.parse(got.bytes.toString('utf8')) as InferenceError).error;

describe('publisher pictures', () => {
  test('a kept picture answers its bytes, its media type and a day’s cache', async () => {
    for (const owner of [KEPT, KEPT.toUpperCase()]) {
      const got = await picture(owner);
      assert.equal(got.status, 200, `${owner}: ${got.bytes.toString('utf8').slice(0, 300)}`);
      assert.equal(got.headers['content-type'], 'image/png');
      assert.equal(got.headers['cache-control'], 'max-age=86400');
      assert.deepEqual(got.bytes, PICTURE);
    }
  });

  test('an owner the Hub names no picture for answers 404 in the contract’s error', async () => {
    const got = await picture(NONE);
    assert.equal(got.status, 404);
    assert.deepEqual(errorIn(got), {
      code: 'invalid_request',
      message: `No picture is known for the publisher ${NONE}.`,
    });
  });

  test('a name that is not one Hub path segment is refused', async () => {
    for (const owner of ['..', 'a%2Fb', '', 'a%20b']) {
      const got = await picture(owner);
      assert.equal(got.status, 400, `${JSON.stringify(owner)} answered ${got.status}`);
      const refused = errorIn(got);
      assert.equal(refused.code, 'invalid_request');
      assert.match(refused.message, /is not the name of a Hugging Face user or organisation/);
    }
  });
});
