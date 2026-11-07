/**
 * What calls made for the person: pictures in frames that hold their size
 * before the picture arrives and open over the window, videos with their
 * controls, sounds in a compact player, and texts such as a transcript with
 * their words. Each offers Save and, where the host can, the system's own
 * app; a picture can also be copied.
 */
import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  DocGlyph,
  DoneGlyph,
  DownloadGlyph,
  ExternalGlyph,
  CopyGlyph,
  PauseGlyph,
  PlayGlyph,
} from '../shell-icons.js';
import { useCopy } from '../copy.js';
import { useChat, type AssetUrl } from './source.js';
import type { TimelineRow } from './timeline.js';
import { inputOf } from './tool-words.js';
import type { MediaItem } from './work.js';

/** An asset's address, once known; one the host knows at once is there
 *  before the first paint. */
export function useAssetUrl(assetUrl: AssetUrl, asset: string): string | null {
  const [src, setSrc] = useState<string | null>(null);
  useLayoutEffect(() => {
    const url = assetUrl(asset);
    if (typeof url === 'string') {
      setSrc(url);
      return;
    }
    let live = true;
    void url.then(
      (known) => {
        if (live) setSrc(known);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [assetUrl, asset]);
  return src;
}

/** The players on screen, by asset, so a link naming a sound plays it. */
const players = new Map<string, () => void>();

/** Plays a sound of the transcript by its asset; false when none shows. */
export function playAsset(asset: string): boolean {
  const play = players.get(asset);
  if (!play) return false;
  play();
  return true;
}

/** Writes a picture to the clipboard, as the PNG the clipboard takes. The
 *  picture is drawn from its own bytes, because one drawn from another
 *  origin leaves the canvas unreadable. */
async function copyPicture(bytes: Blob): Promise<void> {
  const url = URL.createObjectURL(bytes);
  try {
    const picture = new Image();
    picture.src = url;
    await picture.decode();
    const canvas = document.createElement('canvas');
    canvas.width = picture.naturalWidth;
    canvas.height = picture.naturalHeight;
    canvas.getContext('2d')!.drawImage(picture, 0, 0);
    const png = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('the picture did not encode'))),
        'image/png',
      ),
    );
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The width over height a call asked for, from a size such as
 *  "1024x768"; square when it named none. */
function aspectOf(size: unknown): string {
  const match = typeof size === 'string' ? /^(\d+)\s*[x×]\s*(\d+)$/.exec(size) : null;
  return match ? `${match[1]} / ${match[2]}` : '1 / 1';
}

/** A picture a call made, in a frame of the size it will take. */
function ChatImage({
  item,
  aspect,
  onOpen,
}: {
  item: MediaItem;
  aspect: string;
  onOpen: () => void;
}) {
  const { source } = useChat();
  const src = useAssetUrl(source.assetUrl, item.asset);
  const name = item.name ?? 'picture';
  const [broken, setBroken] = useState(false);
  const { copied, copy } = useCopy();
  return (
    <div className="hs-chat-image" style={{ aspectRatio: aspect }}>
      {broken ? (
        <span className="hs-chat-image-name">{name}</span>
      ) : (
        src && (
          <button
            type="button"
            className="hs-chat-image-open"
            aria-label={`Show ${name}`}
            onClick={onOpen}
          >
            <img src={src} alt={name} onError={() => setBroken(true)} />
          </button>
        )
      )}
      <div className="hs-media-actions">
        {source.saveAsset && (
          <button
            type="button"
            aria-label="Save"
            onClick={() => source.saveAsset?.(item.asset, name)}
          >
            <DownloadGlyph size={14} />
          </button>
        )}
        {src && !broken && (
          <button
            type="button"
            aria-label="Copy the picture"
            onClick={(e) =>
              copy(() => source.assetBlob(item.asset).then(copyPicture), e.currentTarget)
            }
          >
            {copied ? <DoneGlyph size={14} /> : <CopyGlyph size={14} />}
          </button>
        )}
        {source.canOpen?.(name, item.mediaType) && (
          <button
            type="button"
            aria-label="Open"
            onClick={(e) => source.openAsset?.(item.asset, name, item.mediaType, e.currentTarget)}
          >
            <ExternalGlyph size={14} />
          </button>
        )}
      </div>
    </div>
  );
}

const clock = (seconds: number) =>
  Number.isFinite(seconds)
    ? `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
    : '0:00';

/** A sound a call made: play and pause, how far it got, how long it is,
 *  and Save. */
function AudioPlayer({ item }: { item: MediaItem }) {
  const { source } = useChat();
  const src = useAssetUrl(source.assetUrl, item.asset);
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [length, setLength] = useState(0);
  const name = item.name ?? 'sound';
  useEffect(() => {
    const play = () => {
      audio.current?.scrollIntoView({ block: 'nearest' });
      void audio.current?.play();
    };
    players.set(item.asset, play);
    return () => {
      if (players.get(item.asset) === play) players.delete(item.asset);
    };
  }, [item.asset]);
  return (
    <div className="hs-audio">
      {src && (
        <audio
          ref={audio}
          src={src}
          preload="metadata"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)}
          onLoadedMetadata={(e) => setLength(e.currentTarget.duration)}
        />
      )}
      <button
        type="button"
        className="hs-audio-play"
        aria-label={playing ? 'Pause' : 'Play'}
        disabled={!src}
        onClick={() => {
          const el = audio.current;
          if (!el) return;
          if (el.paused) void el.play();
          else el.pause();
        }}
      >
        {playing ? <PauseGlyph size={14} /> : <PlayGlyph size={14} />}
      </button>
      <span className="hs-audio-name">{name}</span>
      <span
        className="hs-audio-bar"
        role="slider"
        aria-label="Position"
        aria-valuemin={0}
        aria-valuemax={Math.round(length)}
        aria-valuenow={Math.round(at)}
        tabIndex={0}
        onClick={(e) => {
          const el = audio.current;
          if (!el || !length) return;
          const box = e.currentTarget.getBoundingClientRect();
          el.currentTime = ((e.clientX - box.left) / box.width) * length;
        }}
      >
        <span
          className="hs-audio-fill"
          style={{ width: length ? `${(at / length) * 100}%` : '0%' }}
        />
      </span>
      <span className="hs-audio-time">
        {clock(at)} / {clock(length)}
      </span>
      {source.saveAsset && (
        <button
          type="button"
          className="hs-audio-save"
          aria-label="Save"
          onClick={() => source.saveAsset?.(item.asset, name)}
        >
          <DownloadGlyph size={14} />
        </button>
      )}
    </div>
  );
}

/** A text a call made, such as a transcript: its name, Save, and its
 *  words. */
function TextFile({ item }: { item: MediaItem }) {
  const { source } = useChat();
  const [words, setWords] = useState<string | null>(null);
  const name = item.name ?? 'text';
  useEffect(() => {
    let live = true;
    void source
      .assetBlob(item.asset)
      .then((blob) => blob.text())
      .then(
        (text) => {
          if (live) setWords(text);
        },
        () => undefined,
      );
    return () => {
      live = false;
    };
  }, [source, item.asset]);
  return (
    <div className="hs-media-text">
      <div className="hs-media-text-head">
        <DocGlyph size={14} />
        <span className="hs-media-text-name">{name}</span>
        {source.saveAsset && (
          <button
            type="button"
            className="hs-media-text-save"
            aria-label="Save"
            onClick={() => source.saveAsset?.(item.asset, name)}
          >
            <DownloadGlyph size={14} />
          </button>
        )}
      </div>
      {words !== null && <div className="hs-media-text-body hs-scroll">{words.trim()}</div>}
    </div>
  );
}

/** A video a call made, in a frame of its size, with its controls. */
function ChatVideo({ item, width, height }: { item: MediaItem; width: unknown; height: unknown }) {
  const { source } = useChat();
  const src = useAssetUrl(source.assetUrl, item.asset);
  const name = item.name ?? 'video';
  const aspect =
    typeof width === 'number' && typeof height === 'number' ? `${width} / ${height}` : undefined;
  return (
    <div className="hs-chat-image" style={{ aspectRatio: aspect ?? VIDEO_ASPECT }}>
      {src && <video src={src} controls aria-label={name} />}
      <div className="hs-media-actions">
        {source.saveAsset && (
          <button
            type="button"
            aria-label="Save"
            onClick={() => source.saveAsset?.(item.asset, name)}
          >
            <DownloadGlyph size={14} />
          </button>
        )}
        {source.openAsset && (
          <button
            type="button"
            aria-label="Open"
            onClick={(event) =>
              source.openAsset?.(item.asset, name, item.mediaType, event.currentTarget)
            }
          >
            <ExternalGlyph size={14} />
          </button>
        )}
      </div>
    </div>
  );
}

/** The frame of a video whose call states no size. */
const VIDEO_ASPECT = '16 / 9';

/** The pictures, videos, sounds and texts of one call, outside the fold. */
export const MediaRow = memo(function MediaRow({
  row,
  onPicture,
}: {
  row: Extract<TimelineRow, { kind: 'media' }>;
  /** Opens the turn's pictures over the window on one of them. */
  onPicture: (asset: string) => void;
}) {
  const input = inputOf(row.call.args);
  const pictures = row.items.filter((i) => i.mediaType.startsWith('image/'));
  const videos = row.items.filter((i) => i.mediaType.startsWith('video/'));
  const sounds = row.items.filter((i) => i.mediaType.startsWith('audio/'));
  const texts = row.items.filter((i) => i.mediaType.startsWith('text/'));
  return (
    <div className="hs-media">
      {pictures.length > 0 && (
        <div className="hs-media-pictures" data-count={pictures.length > 1 ? 'many' : 'one'}>
          {pictures.map((item) => (
            <ChatImage
              key={item.asset}
              item={item}
              aspect={aspectOf(input.size)}
              onOpen={() => onPicture(item.asset)}
            />
          ))}
        </div>
      )}
      {videos.map((item) => (
        <ChatVideo key={item.asset} item={item} width={input.width} height={input.height} />
      ))}
      {sounds.map((item) => (
        <AudioPlayer key={item.asset} item={item} />
      ))}
      {texts.map((item) => (
        <TextFile key={item.asset} item={item} />
      ))}
    </div>
  );
});
