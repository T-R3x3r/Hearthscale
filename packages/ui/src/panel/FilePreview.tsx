/**
 * What the Files tab shows of one file. Chromium draws a PDF, a picture,
 * a sound, a video or a page itself, in a guest on the preview partition
 * that loads only the one file the host names. Markdown, a CSV, a Mermaid
 * diagram and a Vega-Lite chart are drawn from the file's text with the
 * renderers the transcript uses; other text shows as it is written. A file
 * with no preview names its kind and size and opens in the system's app.
 */
import { useEffect, useMemo, useState } from 'react';
import type { FsRead } from '@hearthscale/contract';
import { Chart } from '../Chart.js';
import { Diagram } from '../Diagram.js';
import { Markdown, type MarkdownLinks } from '../chat/markdown.js';
import { baseName, sizeWords } from '../chat/tool-words.js';
import { LockClosedGlyph } from '../shell-icons.js';
import { FileKindGlyph, SystemIcon, extensionOf } from './fileIcons.js';
import type { PanelRefusal, PanelSource } from './types.js';

type Drawn = 'markdown' | 'table' | 'diagram' | 'chart';

/** One file's preview, as the tab holds it. */
export type Preview = { path: string } & (
  | { show: 'refused'; reason: string }
  | { show: 'guest'; address: string }
  | { show: 'drawn'; drawn: Drawn; text: string; partial: boolean }
  | { show: 'text'; text: string; partial: boolean }
  | { show: 'open'; size: number }
);

/** The files the guest draws: Chromium's PDF viewer, pictures, players
 *  and pages, each one the platform serves under its own media type. */
const GUEST = new Set([
  '.pdf',
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.avif',
  '.bmp',
  '.ico',
  '.svg',
  '.mp3',
  '.wav',
  '.ogg',
  '.oga',
  '.m4a',
  '.flac',
  '.aac',
  '.mp4',
  '.m4v',
  '.webm',
  '.mov',
  '.ogv',
  '.html',
  '.htm',
]);

const DRAWN: Record<string, Drawn> = {
  '.md': 'markdown',
  '.markdown': 'markdown',
  '.csv': 'table',
  '.mmd': 'diagram',
  '.mermaid': 'diagram',
  '.vega-lite': 'chart',
};

/** What a file is, in the words a person uses for it. */
const KIND_WORDS: Record<string, string> = {
  '.ppt': 'PowerPoint presentation',
  '.pptx': 'PowerPoint presentation',
  '.key': 'Keynote presentation',
  '.odp': 'OpenDocument presentation',
  '.doc': 'Word document',
  '.docx': 'Word document',
  '.rtf': 'Rich text document',
  '.odt': 'OpenDocument text',
  '.xls': 'Excel workbook',
  '.xlsx': 'Excel workbook',
  '.ods': 'OpenDocument spreadsheet',
  '.zip': 'ZIP archive',
  '.rar': 'RAR archive',
  '.7z': '7-Zip archive',
  '.tar': 'TAR archive',
  '.gz': 'Gzip archive',
  '.xz': 'XZ archive',
  '.bz2': 'Bzip2 archive',
  '.exe': 'Application',
  '.msi': 'Windows installer',
  '.dll': 'Dynamic link library',
  '.app': 'Application',
  '.deb': 'Debian package',
  '.rpm': 'RPM package',
  '.appimage': 'AppImage',
  '.iso': 'Disc image',
  '.dmg': 'Disk image',
  '.psd': 'Photoshop document',
  '.ai': 'Illustrator artwork',
  '.sketch': 'Sketch document',
  '.xcf': 'GIMP image',
  '.tif': 'TIFF image',
  '.tiff': 'TIFF image',
  '.heic': 'HEIF image',
  '.raw': 'Camera raw image',
  '.ttf': 'TrueType font',
  '.otf': 'OpenType font',
  '.woff': 'Web font',
  '.woff2': 'Web font',
  '.db': 'Database',
  '.sqlite': 'SQLite database',
  '.sqlite3': 'SQLite database',
  '.blend': 'Blender scene',
  '.obj': '3D model',
  '.fbx': '3D model',
  '.gltf': '3D model',
  '.glb': '3D model',
  '.stl': '3D model',
  '.mkv': 'Matroska video',
  '.avi': 'AVI video',
  '.wmv': 'Windows Media video',
  '.opus': 'Opus audio',
  '.safetensors': 'Model weights',
  '.gguf': 'Model weights',
  '.onnx': 'Model weights',
  '.pt': 'Model weights',
  '.bin': 'Binary',
  '.dat': 'Data file',
  '.pyc': 'Compiled Python',
  '.class': 'Compiled Java',
  '.wasm': 'WebAssembly module',
};

/** A file's kind in words; an unlisted one is named by its extension. */
function kindWords(path: string): string {
  const extension = extensionOf(path);
  return KIND_WORDS[extension] ?? (extension ? `${extension.slice(1).toUpperCase()} file` : 'File');
}

/** Reads what a file's preview needs: the head the platform returns, which
 *  also says whether the platform refuses the file, and for a file the
 *  guest draws, the address the guest loads, asked for only once the
 *  platform reads the file. */
export async function readPreview(source: PanelSource, path: string): Promise<Preview> {
  let read: FsRead;
  try {
    read = await source.fsRead(path);
  } catch (e) {
    return { path, show: 'refused', reason: (e as PanelRefusal).message ?? String(e) };
  }
  const address = GUEST.has(extensionOf(path)) ? await source.previewAddress(path) : null;
  if (address) return { path, show: 'guest', address };
  if (read.text === undefined) return { path, show: 'open', size: read.size };
  const drawn = DRAWN[extensionOf(path)];
  // The platform answers the head of a long file.
  const partial = new TextEncoder().encode(read.text).length < read.size;
  return drawn
    ? { path, show: 'drawn', drawn, text: read.text, partial }
    : { path, show: 'text', text: read.text, partial };
}

/** The words of the button that opens a file in the system's app: the
 *  app by name where the system names one. */
export function useOpenWords(source: PanelSource, path: string | null): string {
  const [known, setKnown] = useState<{ path: string; app: string | null } | null>(null);
  useEffect(() => {
    if (!path) return;
    let live = true;
    void source.defaultApp(path).then(
      (app) => live && setKnown({ path, app }),
      () => live && setKnown({ path, app: null }),
    );
    return () => {
      live = false;
    };
  }, [source, path]);
  const app = known?.path === path ? known.app : null;
  return app ? `Open in ${app}` : 'Open';
}

/** A CSV's rows, with quoted fields kept whole and the doubled quote inside
 *  one read as a single character. */
function csvRows(text: string): string[][] {
  const rows: string[][] = [[]];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charAt(i);
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === ',') {
      rows[rows.length - 1]!.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      rows[rows.length - 1]!.push(field);
      field = '';
      rows.push([]);
    } else field += ch;
  }
  rows[rows.length - 1]!.push(field);
  return rows.filter((row) => row.some((cell) => cell !== ''));
}

/** A CSV as the table it is, in the look of a Markdown table: the first
 *  row is the header. */
function CsvTable({ text }: { text: string }) {
  const [head, ...body] = useMemo(() => csvRows(text), [text]);
  if (!head) return null;
  return (
    <table>
      <thead>
        <tr>
          {head.map((name, i) => (
            <th key={i}>{name}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {body.map((row, r) => (
          <tr key={r}>
            {head.map((_, c) => (
              <td key={c}>{row[c] ?? ''}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function DrawnPreview({
  drawn,
  text,
  source,
}: {
  drawn: Drawn;
  text: string;
  source: PanelSource;
}) {
  const links = useMemo<MarkdownLinks>(
    () => ({ open: (href) => source.openExternal(href), file: () => null }),
    [source],
  );
  return (
    <div className="hs-scroll hs-document-view">
      {drawn === 'markdown' ? (
        <Markdown links={links}>{text}</Markdown>
      ) : drawn === 'table' ? (
        <div className="hs-md">
          <CsvTable text={text} />
        </div>
      ) : drawn === 'diagram' ? (
        <Diagram source={text} />
      ) : (
        <Chart spec={text} />
      )}
    </div>
  );
}

/** A file the platform would not read. */
function RefusedRead({ path, reason }: { path: string; reason: string }) {
  return (
    <div className="hs-document-refusal">
      <div className="hs-document-refusal-content">
        <LockClosedGlyph className="hs-panel-muted-icon" size={20} />
        <span className="hs-document-refusal-title">{baseName(path)}</span>
        <span className="hs-panel-refusal-text">{reason}</span>
      </div>
    </div>
  );
}

export function PreviewBody({
  preview,
  source,
  openWords,
}: {
  preview: Preview;
  source: PanelSource;
  openWords: string;
}) {
  switch (preview.show) {
    case 'refused':
      return <RefusedRead path={preview.path} reason={preview.reason} />;
    case 'guest':
      // Keyed by the address, so another file mounts a fresh guest. The
      // guest reads `plugins` by its presence, and React writes a string
      // attribute where it drops a boolean one.
      return (
        <webview
          key={preview.address}
          className="hs-file-guest"
          src={preview.address}
          partition={source.previewPartition}
          plugins={'' as unknown as boolean}
        />
      );
    case 'drawn':
    case 'text':
      return (
        <>
          {preview.partial && (
            <span className="hs-file-partial">
              This file is long, and only its first part shows here.
            </span>
          )}
          {preview.show === 'drawn' ? (
            <DrawnPreview drawn={preview.drawn} text={preview.text} source={source} />
          ) : (
            <pre className="hs-scroll hs-file-source">{preview.text}</pre>
          )}
        </>
      );
    case 'open':
      return (
        <div className="hs-file-preview-message">
          <div className="hs-file-preview-content">
            <span className="hs-panel-empty-sub">
              {kindWords(preview.path)}, {sizeWords(preview.size)}
            </span>
            <button
              className="hs-glassbtn hs-preview-open"
              onClick={() => source.openPath(preview.path)}
            >
              <SystemIcon
                path={preview.path}
                size={16}
                source={source.fileIcon}
                fallback={<FileKindGlyph path={preview.path} size={16} />}
              />
              {openWords}
            </button>
          </div>
        </div>
      );
  }
}
