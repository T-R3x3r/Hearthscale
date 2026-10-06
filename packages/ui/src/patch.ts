/**
 * The patch parser. `parsePatch` reads a unified patch into files, hunks
 * and lines. A patch it does not understand comes back as the `raw` arm
 * carrying the reason; a patch is never dropped and never guessed at.
 */
interface DiffLine {
  kind: 'add' | 'del' | 'ctx';
  text: string;
  oldNo?: number;
  newNo?: number;
}

interface Hunk {
  header: string;
  oldStart: number;
  newStart: number;
  lines: DiffLine[];
}

interface PatchFile {
  path: string;
  /** Where a renamed file came from. */
  oldPath?: string;
  status: 'added' | 'deleted' | 'modified' | 'renamed';
  additions: number;
  deletions: number;
  hunks: Hunk[];
}

type ParsedPatch =
  { kind: 'files'; files: PatchFile[] } | { kind: 'raw'; text: string; reason: string };

const HUNK_HEADER = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

/** A path as a patch header writes it: the `a/` or `b/` prefix off, and a
 *  tab-separated timestamp behind it dropped. */
function bare(path: string): string {
  const tab = path.indexOf('\t');
  return (tab === -1 ? path : path.slice(0, tab)).replace(/^[ab]\//, '');
}

const started = (path: string): PatchFile => ({
  path,
  status: 'modified',
  additions: 0,
  deletions: 0,
  hunks: [],
});

function read(text: string): ParsedPatch {
  const give = (reason: string): ParsedPatch => ({ kind: 'raw', text, reason });
  const lines = text.split('\n');
  const files: PatchFile[] = [];
  let hunk: Hunk | null = null;
  let oldNo = 0;
  let newNo = 0;
  let oldLeft = 0;
  let newLeft = 0;

  for (const [i, line] of lines.entries()) {
    let file = files[files.length - 1];

    if (hunk && (oldLeft > 0 || newLeft > 0)) {
      const body = line.slice(1);
      if (line.startsWith('\\')) continue;
      if (line.startsWith('+')) {
        if (newLeft === 0) return give('A hunk holds more added lines than its header counts.');
        newLeft--;
        hunk.lines.push({ kind: 'add', text: body, newNo: newNo++ });
      } else if (line.startsWith('-')) {
        if (oldLeft === 0) return give('A hunk holds more removed lines than its header counts.');
        oldLeft--;
        hunk.lines.push({ kind: 'del', text: body, oldNo: oldNo++ });
      } else if (line.startsWith(' ') || line === '') {
        // The split leaves an empty last element for the patch's own final
        // newline, which is not a context line.
        if (line === '' && i === lines.length - 1) continue;
        if (oldLeft === 0 || newLeft === 0)
          return give('A hunk holds more context lines than its header counts.');
        oldLeft--;
        newLeft--;
        hunk.lines.push({ kind: 'ctx', text: body, oldNo: oldNo++, newNo: newNo++ });
      } else {
        return give('A line inside a hunk does not start with a diff marker.');
      }
      continue;
    }
    hunk = null;

    const head = HUNK_HEADER.exec(line);
    if (head) {
      if (!file) return give('A hunk appears before any file header.');
      oldNo = Number(head[1]);
      newNo = Number(head[3]);
      oldLeft = head[2] === undefined ? 1 : Number(head[2]);
      newLeft = head[4] === undefined ? 1 : Number(head[4]);
      hunk = { header: line, oldStart: oldNo, newStart: newNo, lines: [] };
      file.hunks.push(hunk);
      continue;
    }

    if (line.startsWith('diff --git ')) {
      const pair = /^diff --git (.+) (.+)$/.exec(line);
      if (!pair?.[2]) return give('A `diff --git` header does not name two paths.');
      files.push(started(bare(pair[2])));
      continue;
    }
    if (line.startsWith('--- ')) {
      const path = bare(line.slice(4));
      if (!file || file.hunks.length > 0) {
        file = started(path);
        files.push(file);
      }
      if (path === '/dev/null') file.status = 'added';
      else file.oldPath = path;
      continue;
    }
    if (!file) continue;
    if (line.startsWith('+++ ')) {
      const path = bare(line.slice(4));
      if (path === '/dev/null') file.status = 'deleted';
      else file.path = path;
    } else if (line.startsWith('new file mode ')) file.status = 'added';
    else if (line.startsWith('deleted file mode ')) file.status = 'deleted';
    else if (line.startsWith('rename from ')) file.oldPath = line.slice(12);
    else if (line.startsWith('rename to ')) file.path = line.slice(10);
  }

  if (files.length === 0) return give('Nothing here names a file: this is not a unified patch.');

  for (const file of files) {
    if (file.oldPath === file.path || file.oldPath === '/dev/null') delete file.oldPath;
    else if (file.oldPath && file.status === 'modified') file.status = 'renamed';
    for (const each of file.hunks)
      for (const line of each.lines) {
        if (line.kind === 'add') file.additions++;
        if (line.kind === 'del') file.deletions++;
      }
  }
  return { kind: 'files', files };
}

/** The last few patches read, keyed by their own text, so a re-render over an
 *  unchanged patch hands back the same result without reading it again. */
const PARSED = new Map<string, ParsedPatch>();
const PARSED_KEPT = 3;

export function parsePatch(text: string): ParsedPatch {
  const held = PARSED.get(text);
  if (held) return held;
  const parsed = read(text);
  const oldest = PARSED.keys().next().value;
  if (PARSED.size >= PARSED_KEPT && oldest !== undefined) PARSED.delete(oldest);
  PARSED.set(text, parsed);
  return parsed;
}
