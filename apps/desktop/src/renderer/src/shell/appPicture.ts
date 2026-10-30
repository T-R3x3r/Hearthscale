/**
 * Pictures out of an app's own package, such as its icon, as object URLs:
 * fetched once per stamp of the package's files and name, and kept for
 * the window's lifetime.
 */
import { useEffect, useState } from 'react';
import { client } from '../platform.ts';

const held = new Map<string, Promise<string>>();

/** The address of a picture of an app's package, whose files `content`
 *  stamps. */
export function appPicture(app: string, content: string, name: string): Promise<string> {
  const key = `${app}@${content}/${name}`;
  const known = held.get(key);
  if (known) return known;
  const url = client.apps
    .file(app, name)
    .then(({ bytes, mediaType }) =>
      URL.createObjectURL(new Blob([bytes as BlobPart], { type: mediaType })),
    );
  url.catch(() => held.delete(key));
  held.set(key, url);
  return url;
}

/** A picture of an app's package, whose files `content` stamps; null
 *  until it arrives, for none, and while the package's folder does not
 *  read. */
export function useAppPicture(
  app: string,
  content: string | null,
  name: string | null,
): string | null {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    setSrc(null);
    if (!name || content === null) return;
    let live = true;
    void appPicture(app, content, name).then(
      (url) => {
        if (live) setSrc(url);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [app, content, name]);
  return src;
}
