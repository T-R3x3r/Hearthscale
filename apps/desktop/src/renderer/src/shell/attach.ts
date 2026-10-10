/**
 * The window's hands for attaching files, by the rule of `attacher.ts`:
 * the platform on the window's attachment, the main process for the
 * picker and for files read from disk.
 */
import { attacher } from './attacher.ts';
import { client } from '../platform.ts';

export const { pickFiles, takeFiles, attachHeld, heldPath } = attacher({
  attachFile: (session, path) => client.sessions.attachFile(session, path),
  uploadFile: (session, path) => window.hearthscale.platform.uploadFile(path, session),
  uploadBytes: async (session, file) =>
    client.assets.upload(session, file.name, file.type, new Uint8Array(await file.arrayBuffer())),
  bmpOf: (path) => window.hearthscale.files.bmp(path),
  stat: (path) => window.hearthscale.files.stat(path),
  pictureOf: (path) => window.hearthscale.files.picture(path),
  pathOf: (file) => window.hearthscale.files.pathOf(file),
  pickFiles: () => window.hearthscale.pickFiles(),
});
