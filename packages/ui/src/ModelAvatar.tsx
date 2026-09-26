import { useState } from 'react';
import type { ModelIdentity } from '@hearthscale/contract';
import { BrandMark, brandOfPublisher } from './brand-marks.js';
import { PackageGlyph } from './shell-icons.js';
import { useFloatingTips } from './ShellMenu.js';

/** The resolved publisher's artwork, shared by discovery and installed models. @category Icons */
export function ModelAvatar({ identity, size = 24 }: { identity: ModelIdentity; size?: number }) {
  return (
    <PublisherAvatar
      key={`${identity.repository}:${identity.publisher}`}
      identity={identity}
      size={size}
    />
  );
}

function PublisherAvatar({ identity, size }: { identity: ModelIdentity; size: number }) {
  const [source, setSource] = useState<'organizations' | 'users' | null>('organizations');
  const brand = identity.repository ? null : brandOfPublisher(identity.publisher);
  const owner = identity.repository?.split('/')[0];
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
      {owner && source ? (
        <img
          src={`https://huggingface.co/api/${source}/${encodeURIComponent(owner)}/avatar?redirect=true`}
          alt=""
          width={size}
          height={size}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setSource(source === 'organizations' ? 'users' : null)}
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
