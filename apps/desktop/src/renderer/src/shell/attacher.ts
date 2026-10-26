/**
 * How a file becomes part of a conversation, by one rule for every way in
 * (the picker, a drop, a paste): a picture or a sound is uploaded as an
 * asset, because a model sees a picture only as pixels and a transcription
 * takes an asset, and a BMP picture goes as a PNG, because vision services
 * read no BMP; any other file goes as a path to the real file, granted
 * to the conversation when it lies outside its folders. A file that is
 * neither and has no path on this computer is refused in words, and so is
 * each file whose attaching fails, while the others attach. Before the
 * conversation exists, what was chosen is held, and the first send
 * attaches it. The window supplies the calls.
 */
import { mediaTypeOf, type Asset, type UserPart } from '@hearthscale/contract';
import type { AttachedPart, ShelfItem } from '@hearthscale/ui';
import { remoteMessage } from './remote-error.ts';

export interface AttachHost {
  /** A file by its path, as the part a message names it by. */
  attachFile(session: string, path: string): Promise<Extract<UserPart, { kind: 'file' }>>;
  /** A picture or a sound on disk, read and uploaded by the main process. */
  uploadFile(session: string, path: string): Promise<{ status: number; body: unknown }>;
  /** A picture or a sound with no path, uploaded from its bytes. */
  uploadBytes(session: string, file: File): Promise<Asset>;
  /** A BMP picture's bytes, read by the main process, which has no decoder
   *  to turn it into a PNG. */
  bmpOf(path: string): Promise<Uint8Array<ArrayBuffer>>;
  stat(path: string): Promise<{ size: number; dir: boolean } | null>;
  /** A small picture of a picture file but a BMP, for its tile. */
  pictureOf(path: string): Promise<string | null>;
  pathOf(file: File): string | null;
  pickFiles(): Promise<string[]>;
}

export interface Attacher {
  pickFiles(session: string | null): Promise<{ items: ShelfItem[]; refused: string[] }>;
  takeFiles(
    session: string | null,
    files: File[],
  ): Promise<{ items: ShelfItem[]; refused: string[] }>;
  attachHeld(session: string, ref: string): Promise<AttachedPart>;
  /** The path a held file attaches by as a file of the conversation, or
   *  null for one that is uploaded. */
  heldPath(ref: string): string | null;
}

const baseName = (path: string) => path.split(/[\\/]/).pop() ?? path;
const uploads = (mediaType: string) =>
  mediaType.startsWith('image/') || mediaType.startsWith('audio/');
const BMP = 'image/bmp';

/** The height of a held BMP picture's tile picture, in pixels. */
const PICTURE_HEIGHT = 128;

/** A failure's words, to end a sentence of this rule's own. */
const reason = (e: unknown) => remoteMessage(e).replace(/\.$/, '');

/** The words for a file that could not be attached, with the reason. */
const refusal = (name: string, e: unknown) => `${name} could not be attached: ${reason(e)}.`;

/** A picture decoded by Chromium and drawn as a PNG, at its own size or
 *  scaled to a height. */
async function drawn(picture: Blob, height?: number): Promise<Blob> {
  const bitmap = await createImageBitmap(
    picture,
    height ? { resizeHeight: height, resizeQuality: 'medium' } : {},
  ).catch(() => {
    throw new Error('it could not be read as a picture');
  });
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('it could not be drawn as a PNG');
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  return canvas.convertToBlob({ type: 'image/png' });
}

/** A BMP picture as a PNG. */
async function asPng(bmp: File): Promise<File> {
  const png = await drawn(bmp);
  return new File([png], `${bmp.name.replace(/\.bmp$/i, '')}.png`, { type: 'image/png' });
}

/** A BMP picture's tile picture, as a data URL a restart keeps. */
async function bmpPicture(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const png = await drawn(new Blob([bytes], { type: BMP }), PICTURE_HEIGHT);
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error ?? new Error('the picture could not be read'));
    reader.readAsDataURL(png);
  });
}

function sorted(results: (ShelfItem | string)[]): { items: ShelfItem[]; refused: string[] } {
  return {
    items: results.filter((r): r is ShelfItem => typeof r !== 'string'),
    refused: results.filter((r): r is string => typeof r === 'string'),
  };
}

export function attacher(host: AttachHost): Attacher {
  /** What was chosen before the conversation existed, by its reference: a
   *  file with a path is kept under its path, so it is still held after a
   *  restart. */
  const held = new Map<string, { path: string } | { file: File }>();

  const assetPart = (asset: Asset, name: string): AttachedPart => ({
    kind: 'asset',
    asset: asset.id,
    name,
    mediaType: asset.mediaType,
  });

  const attachBytes = async (session: string, file: File): Promise<AttachedPart> => {
    const sent = file.type === BMP ? await asPng(file) : file;
    return assetPart(await host.uploadBytes(session, sent), sent.name);
  };

  const attachPath = async (session: string, path: string): Promise<AttachedPart> => {
    const name = baseName(path);
    const mediaType = mediaTypeOf(name);
    if (mediaType === BMP) {
      return attachBytes(session, new File([await host.bmpOf(path)], name, { type: BMP }));
    }
    if (!uploads(mediaType)) return host.attachFile(session, path);
    const answer = await host.uploadFile(session, path);
    if (answer.status >= 300) {
      const body = answer.body as { message?: string } | null;
      throw new Error(body?.message ?? 'the upload failed');
    }
    return assetPart(answer.body as Asset, name);
  };

  const fromPath = async (session: string | null, path: string): Promise<ShelfItem | string> => {
    const name = baseName(path);
    const stat = await host.stat(path);
    if (!stat) return `${name} is no longer there.`;
    if (stat.dir) return `${name} is a folder: attach a folder with +.`;
    if (session) {
      return { kind: 'part', part: await attachPath(session, path), name, size: stat.size };
    }
    const mediaType = mediaTypeOf(name);
    const picture =
      mediaType === BMP
        ? await host
            .bmpOf(path)
            .then(bmpPicture)
            .catch(() => null)
        : mediaType.startsWith('image/')
          ? await host.pictureOf(path)
          : null;
    held.set(path, { path });
    return {
      kind: 'held',
      ref: path,
      name,
      mediaType,
      size: stat.size,
      ...(picture && { picture }),
      lasting: true,
    };
  };

  const fromFile = async (session: string | null, file: File): Promise<ShelfItem | string> => {
    const path = host.pathOf(file);
    if (path) return fromPath(session, path);
    if (!uploads(file.type)) {
      return `${file.name} has no place on this computer, so it cannot be attached.`;
    }
    if (session) {
      return {
        kind: 'part',
        part: await attachBytes(session, file),
        name: file.name,
        size: file.size,
      };
    }
    const ref = crypto.randomUUID();
    held.set(ref, { file });
    return {
      kind: 'held',
      ref,
      name: file.name,
      mediaType: file.type,
      size: file.size,
      ...(file.type.startsWith('image/') && { picture: URL.createObjectURL(file) }),
      lasting: false,
    };
  };

  const takePaths = async (session: string | null, paths: string[]) =>
    sorted(
      await Promise.all(
        paths.map((p) => fromPath(session, p).catch((e: unknown) => refusal(baseName(p), e))),
      ),
    );

  return {
    pickFiles: (session) =>
      host.pickFiles().then(
        (paths) => takePaths(session, paths),
        (e: unknown) => ({
          items: [],
          refused: [`The picker did not open: ${reason(e)}.`],
        }),
      ),
    takeFiles: async (session, files) =>
      sorted(
        await Promise.all(
          files.map((f) => fromFile(session, f).catch((e: unknown) => refusal(f.name, e))),
        ),
      ),
    attachHeld: async (session, ref) => {
      const entry = held.get(ref) ?? { path: ref };
      held.delete(ref);
      const [name, attaching] =
        'file' in entry
          ? [entry.file.name, attachBytes(session, entry.file)]
          : [baseName(entry.path), attachPath(session, entry.path)];
      return attaching.catch((e: unknown) => {
        throw new Error(refusal(name, e));
      });
    },
    heldPath: (ref) => {
      const entry = held.get(ref) ?? { path: ref };
      return 'file' in entry || uploads(mediaTypeOf(baseName(entry.path))) ? null : entry.path;
    },
  };
}
