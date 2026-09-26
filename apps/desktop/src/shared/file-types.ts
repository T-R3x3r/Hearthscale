/**
 * The kinds of file the client names by extension: the media type an
 * upload carries, and whether a copy may open in the system's own app. A
 * kind opens when the system shows it in a viewer or an editor and never
 * runs it as a program; a page or a drawing that can carry script does not.
 */
const KINDS: Readonly<Record<string, { type: string; opens: boolean }>> = {
  '.pdf': { type: 'application/pdf', opens: true },
  '.png': { type: 'image/png', opens: true },
  '.jpg': { type: 'image/jpeg', opens: true },
  '.jpeg': { type: 'image/jpeg', opens: true },
  '.gif': { type: 'image/gif', opens: true },
  '.webp': { type: 'image/webp', opens: true },
  '.svg': { type: 'image/svg+xml', opens: false },
  '.wav': { type: 'audio/wav', opens: true },
  '.mp3': { type: 'audio/mpeg', opens: true },
  '.ogg': { type: 'audio/ogg', opens: true },
  '.flac': { type: 'audio/flac', opens: true },
  '.m4a': { type: 'audio/mp4', opens: true },
  '.mp4': { type: 'video/mp4', opens: true },
  '.webm': { type: 'video/webm', opens: true },
  '.mov': { type: 'video/quicktime', opens: true },
  '.md': { type: 'text/markdown', opens: true },
  '.markdown': { type: 'text/markdown', opens: true },
  '.txt': { type: 'text/plain', opens: true },
  '.log': { type: 'text/plain', opens: true },
  '.csv': { type: 'text/csv', opens: true },
  '.json': { type: 'application/json', opens: true },
  '.html': { type: 'text/html', opens: false },
  '.htm': { type: 'text/html', opens: false },
  '.rtf': { type: 'application/rtf', opens: true },
  '.docx': {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    opens: true,
  },
  '.xlsx': {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    opens: true,
  },
  '.pptx': {
    type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    opens: true,
  },
  '.odt': { type: 'application/vnd.oasis.opendocument.text', opens: true },
  '.ods': { type: 'application/vnd.oasis.opendocument.spreadsheet', opens: true },
  '.odp': { type: 'application/vnd.oasis.opendocument.presentation', opens: true },
};

const extensionOf = (name: string) => {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot).toLowerCase() : '';
};

/** The media type of a file by its name. */
export function mediaTypeOf(name: string): string {
  return KINDS[extensionOf(name)]?.type ?? 'application/octet-stream';
}

/** The extension a copy of a file of this type is written under to open
 *  in the system's own app; null for a type that must not open there. */
export function openingExtension(mediaType: string): string | null {
  const bare = mediaType.split(';')[0]!.trim().toLowerCase();
  for (const [extension, kind] of Object.entries(KINDS)) {
    if (kind.opens && kind.type === bare) return extension;
  }
  return null;
}
