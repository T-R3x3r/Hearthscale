import { createContext, useContext, useState } from 'react';
import type { ModelIdentity } from '@hearthscale/contract';
import { BrandMark, brandOfPublisher } from './brand-marks.js';
import { PackageGlyph } from './shell-icons.js';
import { useFloatingTips } from './ShellMenu.js';

/** Where a host serves the picture of a model's publisher: the address of
 *  the picture the Hearthscale Server `server` keeps of the Hugging Face
 *  user or organisation `owner`, or none where the host serves none. */
export type PublisherPictures = (server: string | undefined, owner: string) => string | undefined;

/** The publisher pictures the avatars under it show; without a provider,
 *  none. @category Icons */
export const PublisherPicturesContext = createContext<PublisherPictures>(() => undefined);

/** A model's publisher: the picture its Server keeps of the publisher,
 *  else the bundled brand mark, else the publisher's initial. `server` is
 *  the Hearthscale Server the model comes from, a card's `provider` or the
 *  Server a Discover search ran on. @category Icons */
export function ModelAvatar({
  identity,
  server,
  size = 24,
}: {
  identity: ModelIdentity;
  server?: string;
  size?: number;
}) {
  return (
    <PublisherAvatar
      key={`${server}:${identity.repository}:${identity.publisher}`}
      identity={identity}
      server={server}
      size={size}
    />
  );
}

function PublisherAvatar({
  identity,
  server,
  size,
}: {
  identity: ModelIdentity;
  server: string | undefined;
  size: number;
}) {
  const pictures = useContext(PublisherPicturesContext);
  const owner = identity.repository?.split('/')[0];
  const picture = owner ? pictures(server, owner) : undefined;
  const [failed, setFailed] = useState(false);
  const brand = brandOfPublisher(identity.publisher);
  const tips = useFloatingTips();
  const { hover, tip } = tips('avatar', identity.publisher);
  return (
    <span
      className="hs-model-avatar"
      style={{ width: size, height: size }}
      role="img"
      aria-label={identity.publisher}
      {...hover}
    >
      {tip}
      {picture && !failed ? (
        <img
          src={picture}
          alt=""
          width={size}
          height={size}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
        />
      ) : brand ? (
        <BrandMark brand={brand} size={size} />
      ) : identity.publisher ? (
        <span className="hs-model-avatar-initial">{identity.publisher.slice(0, 1)}</span>
      ) : (
        <PackageGlyph size={size} />
      )}
    </span>
  );
}
