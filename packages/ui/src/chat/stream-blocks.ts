/**
 * The part of a streaming reply that is ready to draw: its words up to the
 * last place where the Markdown before it no longer changes its shape as
 * more words arrive. That place is the end of a blank line or of a closing
 * fence, or the start of a list item or of a heading, outside an open
 * fence; only whole lines count, except that a list item's marker already
 * starts a new item on the line that is still arriving. A section title,
 * a heading or a line of bold words alone, holds the place until a line of
 * its section follows, so a title never shows alone above words that are
 * still arriving.
 */

// An opening fence may stand at any indentation, since a fence in a list
// item is indented past the marker; a closing fence stands at most three
// spaces deeper than its opener, and a deeper line is the fence's content.
const FENCE = /^( *)(`{3,}|~{3,})/;
// A blank line holds only spaces and tabs; any other space is words.
const BLANK = /^[ \t]*$/;
// A bullet or a number and the space after it, at any indentation; without
// the space a lone `-` or `1.` could still become something else.
const LIST_ITEM = /^[ \t]*(?:[-*+]|\d{1,9}[.)])[ \t]/;
const SECTION_TITLE = /^ {0,3}(?:#{1,6}(?:[ \t]|$)|\*\*(?:[^*]|\*(?!\*))+\*\*:?$)/;
// A heading at the margin ends the paragraph or the list above it even
// without a blank line; a bold line would carry on the paragraph.
const HEADING = /^#{1,6}(?:[ \t]|$)/;

export function readyText(text: string): string {
  let open: { marker: string; indent: number } | null = null;
  let boundary = -1;
  let lineStart = 0;
  let titleWaits = false;
  for (;;) {
    const newline = text.indexOf('\n', lineStart);
    const line = text
      .slice(lineStart, newline === -1 ? text.length : newline)
      .replace(/[ \t\r]+$/, '');
    if (open === null && lineStart > 0 && !titleWaits && LIST_ITEM.test(line)) {
      boundary = lineStart;
    }
    if (newline === -1) break;
    const fence = FENCE.exec(line);
    if (fence) {
      const indent = fence[1]!.length;
      const marker = fence[2]!;
      if (open === null) {
        open = { marker, indent };
        titleWaits = false;
      } else if (
        marker[0] === open.marker[0] &&
        marker.length >= open.marker.length &&
        indent <= open.indent + 3 &&
        line.length === indent + marker.length
      ) {
        // A closing fence carries no words after its marker.
        open = null;
        boundary = newline + 1;
      }
    } else if (open === null && BLANK.test(line) && lineStart > 0) {
      if (!titleWaits) boundary = newline + 1;
    } else if (open === null) {
      if (lineStart > 0 && !titleWaits && HEADING.test(line)) boundary = lineStart;
      titleWaits = SECTION_TITLE.test(line);
    }
    lineStart = newline + 1;
  }
  return boundary === -1 ? '' : text.slice(0, boundary);
}
