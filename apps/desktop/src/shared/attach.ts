/**
 * How a file becomes part of a conversation, by one rule for every way in
 * (the picker, a drop, a paste): a picture or a sound is uploaded as an
 * asset, because a model sees a picture only as pixels and a transcription
 * takes an asset, and a BMP picture goes as a PNG, because vision services
 * read no BMP; any other file goes as a path to the real file, granted
 * to the conversation when it lies outside its folders. A file that is
 * neither and has no path on this computer is refused in words. Before the
 * conversation exists, what was chosen is held, and the first send
 * attaches it. The window and a realm's bridge share the rule; each
 * supplies the calls.
 */
import type { Asset, UserPart } from '@hearthscale/contract';
// The table's own entry: a realm's sandboxed preload bundles this file and
// cannot carry the rest of the contract.
import { mediaTypeOf } from '@hearthscale/contract/file-kinds';
import type { AttachedPart, ShelfItem } from '@hearthscale/ui';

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
  /** A small picture of a picture file, for its tile. */
  pictureOf(path: string): Promise<string | null>;
  pathOf(file: File): string | null;
  pickFiles(): Promise<string[]>;
  /** Whether a file chosen by its path is still held after a restart, by
   *  the path it is kept under. */
  lasting: boolean;
}

export interface Attacher {
  pickFiles(session: string | null): Promise<ShelfItem[]>;
  takeFiles(
    session: string | null,
    files: File[],
  ): Promise<{ items: ShelfItem[]; refused: string[] }>;
  takePaths(
    session: string | null,
    paths: string[],
  ): Promise<{ items: ShelfItem[]; refused: string[] }>;
  attachHeld(session: string, ref: string): Promise<AttachedPart>;
}

const baseName = (path: string) => path.split(/[\\/]/).pop() ?? path;
const uploads = (mediaType: string) =>
  mediaType.startsWith('image/') || mediaType.startsWith('audio/');
const BMP = 'image/bmp';

/** A BMP picture as a PNG, decoded by Chromium. */
async function asPng(bmp: File): Promise<File> {
  const bitmap = await createImageBitmap(bmp).catch(() => {
    throw new Error(`${bmp.name} could not be read as a picture`);
  });
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error(`${bmp.name} could not be drawn as a PNG`);
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  const png = await canvas.convertToBlob({ type: 'image/png' });
  return new File([png], `${bmp.name.replace(/\.bmp$/i, '')}.png`, { type: 'image/png' });
}

function sorted(results: (ShelfItem | string)[]): { items: ShelfItem[]; refused: string[] } {
  return {
    items: results.filter((r): r is ShelfItem => typeof r !== 'string'),
    refused: results.filter((r): r is string => typeof r === 'string'),
  };
}

export function attacher(host: AttachHost): Attacher {
  /** What was chosen before the conversation existed, by its reference. */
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
      throw new Error(body?.message ?? `${name} could not be uploaded`);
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
    const ref = host.lasting ? path : crypto.randomUUID();
    held.set(ref, { path });
    const mediaType = mediaTypeOf(name);
    const picture = mediaType.startsWith('image/') ? await host.pictureOf(path) : null;
    return {
      kind: 'held',
      ref,
      name,
      mediaType,
      size: stat.size,
      ...(picture && { picture }),
      lasting: host.lasting,
    };
  };

  const takePaths = async (session: string | null, paths: string[]) =>
    sorted(await Promise.all(paths.map((p) => fromPath(session, p))));

  return {
    takePaths,
    pickFiles: async (session) => (await takePaths(session, await host.pickFiles())).items,
    takeFiles: async (session, files) =>
      sorted(
        await Promise.all(
          files.map(async (file): Promise<ShelfItem | string> => {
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
          }),
        ),
      ),
    attachHeld: async (session, ref) => {
      const entry = held.get(ref) ?? (host.lasting ? { path: ref } : null);
      if (!entry) throw new Error('a file chosen before the page loaded again is no longer held');
      held.delete(ref);
      return 'file' in entry ? attachBytes(session, entry.file) : attachPath(session, entry.path);
    },
  };
}
