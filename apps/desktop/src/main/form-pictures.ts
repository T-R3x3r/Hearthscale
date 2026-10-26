/**
 * The pictures of an app's form card that come from the network. The
 * window draws one only from an `https:` address on a host the asking
 * app's `environment.network` covers; this process reads it on a session
 * of its own and follows no redirect, so a declared host cannot hand the
 * window a picture from a host the app does not declare. The window draws
 * the bytes as a `data:` address.
 */
import { session } from 'electron';
import { answer } from './window-channels.ts';

/** The largest picture a form draws, in bytes. */
const PICTURE_BYTES = 4 * 1024 * 1024;

/** The bytes of a body, refused once they pass the limit. */
async function boundedBytes(body: ReadableStream<Uint8Array>, src: string): Promise<Buffer> {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(chunks);
    size += value.byteLength;
    if (size > PICTURE_BYTES) {
      await reader.cancel();
      throw new Error(`${src} is larger than a form's picture may be`);
    }
    chunks.push(value);
  }
}

export function registerFormPictures(): void {
  const fetcher = session.fromPartition('form-pictures');
  answer('hs:form-picture', async (_event, src: unknown) => {
    if (typeof src !== 'string' || !URL.canParse(src) || new URL(src).protocol !== 'https:') {
      throw new Error('a form reads its pictures from https addresses only');
    }
    const read = await fetcher.fetch(src, { redirect: 'error', credentials: 'omit' });
    const type = read.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() ?? '';
    if (!read.ok || !read.body || !type.startsWith('image/')) {
      throw new Error(`${src} answered no picture`);
    }
    const bytes = await boundedBytes(read.body, src);
    return `data:${type};base64,${bytes.toString('base64')}`;
  });
}
