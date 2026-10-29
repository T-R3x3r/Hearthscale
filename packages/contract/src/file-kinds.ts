/**
 * The kinds of file Hearthscale names by extension, one table for the
 * client and the daemon: the media type a file is served and uploaded
 * under, and whether a copy may open in the system's own app. A kind opens
 * when the system shows it in a viewer or an editor and never runs it as
 * a program; a page, a script, a font or a drawing that can carry script
 * does not. Where two extensions share a type, the first names the copy,
 * so a source file, plain text, opens as `.txt` in the system's editor and
 * never in a program that would run it.
 */
const KINDS: Readonly<Record<string, { type: string; opens: boolean }>> = {
  '.pdf': { type: 'application/pdf', opens: true },
  '.png': { type: 'image/png', opens: true },
  '.jpg': { type: 'image/jpeg', opens: true },
  '.jpeg': { type: 'image/jpeg', opens: true },
  '.gif': { type: 'image/gif', opens: true },
  '.webp': { type: 'image/webp', opens: true },
  '.bmp': { type: 'image/bmp', opens: true },
  '.avif': { type: 'image/avif', opens: true },
  '.ico': { type: 'image/x-icon', opens: true },
  '.svg': { type: 'image/svg+xml', opens: false },
  '.wav': { type: 'audio/wav', opens: true },
  '.mp3': { type: 'audio/mpeg', opens: true },
  '.ogg': { type: 'audio/ogg', opens: true },
  '.oga': { type: 'audio/ogg', opens: true },
  '.flac': { type: 'audio/flac', opens: true },
  '.m4a': { type: 'audio/mp4', opens: true },
  '.aac': { type: 'audio/aac', opens: true },
  '.mp4': { type: 'video/mp4', opens: true },
  '.m4v': { type: 'video/mp4', opens: true },
  '.webm': { type: 'video/webm', opens: true },
  '.mov': { type: 'video/quicktime', opens: true },
  '.ogv': { type: 'video/ogg', opens: true },
  '.md': { type: 'text/markdown', opens: true },
  '.markdown': { type: 'text/markdown', opens: true },
  '.txt': { type: 'text/plain', opens: true },
  '.log': { type: 'text/plain', opens: true },
  '.csv': { type: 'text/csv', opens: true },
  '.json': { type: 'application/json', opens: true },
  '.html': { type: 'text/html', opens: false },
  '.htm': { type: 'text/html', opens: false },
  '.js': { type: 'text/javascript', opens: false },
  '.mjs': { type: 'text/javascript', opens: false },
  '.css': { type: 'text/css', opens: false },
  '.woff2': { type: 'font/woff2', opens: false },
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
  '.doc': { type: 'application/msword', opens: true },
  '.xls': { type: 'application/vnd.ms-excel', opens: true },
  '.ppt': { type: 'application/vnd.ms-powerpoint', opens: true },
  '.zip': { type: 'application/zip', opens: true },
  '.7z': { type: 'application/x-7z-compressed', opens: true },
  '.tar': { type: 'application/x-tar', opens: true },
  '.gz': { type: 'application/gzip', opens: true },
  '.rar': { type: 'application/vnd.rar', opens: true },
  '.py': { type: 'text/plain', opens: true },
  '.rs': { type: 'text/plain', opens: true },
  '.ts': { type: 'text/plain', opens: true },
  '.tsx': { type: 'text/plain', opens: true },
  '.jsx': { type: 'text/plain', opens: true },
  '.c': { type: 'text/plain', opens: true },
  '.h': { type: 'text/plain', opens: true },
  '.cpp': { type: 'text/plain', opens: true },
  '.hpp': { type: 'text/plain', opens: true },
  '.cs': { type: 'text/plain', opens: true },
  '.java': { type: 'text/plain', opens: true },
  '.kt': { type: 'text/plain', opens: true },
  '.go': { type: 'text/plain', opens: true },
  '.rb': { type: 'text/plain', opens: true },
  '.php': { type: 'text/plain', opens: true },
  '.swift': { type: 'text/plain', opens: true },
  '.sh': { type: 'text/plain', opens: true },
  '.ps1': { type: 'text/plain', opens: true },
  '.toml': { type: 'text/plain', opens: true },
  '.yaml': { type: 'text/plain', opens: true },
  '.yml': { type: 'text/plain', opens: true },
  '.xml': { type: 'text/plain', opens: true },
  '.ini': { type: 'text/plain', opens: true },
  '.sql': { type: 'text/plain', opens: true },
};

const extensionOf = (name: string) => {
  const dot = name.lastIndexOf('.');
  const slash = Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\'));
  return dot > slash + 1 ? name.slice(dot).toLowerCase() : '';
};

/** The extensions, without their dot, of the kinds an `accept` list
 *  names: an extension with its dot, a media type, or a family of them
 *  such as `image/*`. */
export function extensionsFor(accept: string[]): string[] {
  const named = accept.map((entry) => entry.trim().toLowerCase());
  const typed = Object.entries(KINDS)
    .filter(([, { type }]) =>
      named.some((entry) =>
        entry.endsWith('/*') ? type.startsWith(entry.slice(0, -1)) : entry === type,
      ),
    )
    .map(([extension]) => extension);
  const listed = named.filter((entry) => /^\.[a-z0-9]+$/.test(entry));
  return [...new Set([...listed, ...typed])].map((extension) => extension.slice(1));
}

/** The kind of a file a view surface's `opens` names: the extension of
 *  its name, else the first extension of its media type, its parameters
 *  dropped; null with neither. The daemon reads a kind by the same rule. */
export function fileKind(name: string, mediaType: string): string | null {
  const named = extensionOf(name);
  if (named) return named;
  const bare = mediaType.split(';')[0]!.trim().toLowerCase();
  return Object.entries(KINDS).find(([, kind]) => kind.type === bare)?.[0] ?? null;
}

/** The media type of a file by its name or its path. */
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
