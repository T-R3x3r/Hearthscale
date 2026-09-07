/**
 * A review comment: a run of diff rows a user quoted in the panel, held
 * beside the session's draft until the next prompt carries it. Nothing is
 * sent on its own and nothing is persisted.
 *
 * The prompt block is a wire format copied whole — the tag, then the
 * fenced excerpt. The message the user typed rides the prompt beside the
 * blocks, because one message can answer several of them.
 */
import { parsePatch, type DiffLine, type PatchFile } from '@hearthscale/ui';

/** What the panel hands over when the user comments on a selection. */
export interface DiffSelection {
  file: PatchFile;
  /** The hunk header the quoted rows sit under. */
  header: string;
  lines: DiffLine[];
}

export interface ReviewComment {
  /** The repository the patch was read in, and the path that patch names. */
  root: string;
  file: string;
  /** The scope the patch was read at, in the words the toolbar showed. */
  section: string;
  header: string;
  /** The first quoted row's number in each gutter: the anchor a re-read
   *  looks for. */
  oldNo?: number;
  newNo?: number;
  /** The quoted run as the block names it, `L120-L124`. */
  range: string;
  /** The quoted rows, sign and all. */
  lines: string[];
}

/** One row as a patch writes it. */
function signed(line: DiffLine): string {
  return `${line.kind === 'add' ? '+' : line.kind === 'del' ? '-' : ' '}${line.text}`;
}

/** The number a row is addressed by: the new side where it has one, and
 *  the old side for a removed row. */
function lineNo(line: DiffLine): number {
  return line.newNo ?? line.oldNo ?? 0;
}

export function commentOn(root: string, section: string, selection: DiffSelection): ReviewComment {
  const first = selection.lines[0];
  const last = selection.lines[selection.lines.length - 1];
  return {
    root,
    file: selection.file.path,
    section,
    header: selection.header,
    ...(first.oldNo !== undefined && { oldNo: first.oldNo }),
    ...(first.newNo !== undefined && { newNo: first.newNo }),
    range: `L${lineNo(first)}-L${lineNo(last)}`,
    lines: selection.lines.map(signed),
  };
}

/** The block that rides the prompt. */
export function reviewBlock(comment: ReviewComment): string {
  return [
    `<review_comment file="${comment.file}" range="${comment.range}" section="${comment.section}">`,
    '```diff',
    comment.header,
    ...comment.lines,
    '```',
    '</review_comment>',
  ].join('\n');
}

/** Whether a freshly read patch still holds the rows a comment quotes, at
 *  the numbers it was made on: the run starts where it started, reads the
 *  same, and still spans the range the block names. A comment this fails is
 *  dropped — an anchor that moved is never re-pointed and never guessed
 *  at. */
export function stillAnchored(patch: string, comment: ReviewComment): boolean {
  const parsed = parsePatch(patch);
  if (parsed.kind !== 'files') return false;
  const file = parsed.files.find((each) => each.path === comment.file);
  if (!file) return false;
  const rows = file.hunks.flatMap((hunk) => hunk.lines);
  const at = rows.findIndex((row) => row.oldNo === comment.oldNo && row.newNo === comment.newNo);
  if (at === -1) return false;
  const last = rows[at + comment.lines.length - 1];
  if (!last || `L${lineNo(rows[at]!)}-L${lineNo(last)}` !== comment.range) return false;
  return comment.lines.every((line, n) => {
    const row = rows[at + n];
    return row !== undefined && signed(row) === line;
  });
}

/** The comments a freshly read patch leaves standing. One made in another
 *  repository, or on a file this patch was narrowed away from, is none of
 *  this patch's business; every other one must still find its anchor. */
export function anchored(
  patch: string,
  source: { root: string; paths?: string[] },
  comments: ReviewComment[],
): ReviewComment[] {
  return comments.filter((comment) => {
    if (comment.root !== source.root) return true;
    if (source.paths?.length && !source.paths.includes(comment.file)) return true;
    return stillAnchored(patch, comment);
  });
}
