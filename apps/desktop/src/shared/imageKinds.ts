/**
 * The picture formats the shell is asked to thumbnail, read by the main
 * process to decide what to ask for and by the renderer to key the answer.
 * Formats the shells have no built-in provider for are left out, so no
 * call is spent on an answer that is always empty.
 */
const IMAGE_KINDS = new Set(['png', 'jpg', 'jpeg', 'gif', 'bmp', 'tif', 'tiff', 'webp', 'heic']);

/** Whether the path's lower-cased extension is one the shell can thumbnail. */
export function isImagePath(path: string): boolean {
  const name = path.split(/[\\/]/).pop() ?? path;
  const dot = name.lastIndexOf('.');
  return dot > 0 && IMAGE_KINDS.has(name.slice(dot + 1).toLowerCase());
}
