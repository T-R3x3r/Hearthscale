/**
 * The publishers' pictures this Server keeps, for every `ModelAvatar` of
 * the dashboard: each read once from `/v1/publishers/{owner}/picture` with
 * the install's token and shown from a blob address. A publisher the
 * Server knows no picture of shows its brand mark or its initial; a read
 * that fails, as while the Server is stopped, is tried again at the next
 * render that asks for it.
 */
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { PublisherPicturesContext, type PublisherPictures } from '@hearthscale/ui';
import { request } from './daemon.ts';

/** The picture of one publisher as a blob address; null where the Server
 *  knows none. */
async function pictureOf(owner: string): Promise<string | null> {
  const response = await request(`/v1/publishers/${encodeURIComponent(owner)}/picture`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`the Server answered ${response.status}`);
  return URL.createObjectURL(await response.blob());
}

export function ServerPictures({ children }: { children: ReactNode }) {
  /** The pictures read so far, by the publisher's name in lowercase,
   *  which the Hub matches without case. */
  const [held, setHeld] = useState<Record<string, string | null>>({});
  const reading = useRef(new Set<string>());
  const pictures = useCallback<PublisherPictures>(
    (_server, owner) => {
      const key = owner.toLowerCase();
      if (key in held) return held[key] ?? undefined;
      if (!reading.current.has(key)) {
        reading.current.add(key);
        void pictureOf(owner).then(
          (url) => setHeld((h) => ({ ...h, [key]: url })),
          () => reading.current.delete(key),
        );
      }
      return undefined;
    },
    [held],
  );
  return <PublisherPicturesContext value={pictures}>{children}</PublisherPicturesContext>;
}
