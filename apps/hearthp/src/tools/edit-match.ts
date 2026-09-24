/**
 * The edit tool's matching engine, ported from pi-agent-core's edit-diff
 * (MIT). Exact match is tried first; failing that, matching runs in a
 * normalized space — trailing whitespace stripped, smart quotes, Unicode
 * dashes and special spaces folded to ASCII — and the replacements are
 * overlaid back onto the original so untouched lines keep their bytes.
 */

export interface Edit {
  oldText: string;
  newText: string;
}

interface MatchedEdit {
  editIndex: number;
  matchIndex: number;
  matchLength: number;
  newText: string;
}

interface LineSpan {
  start: number;
  end: number;
}

export function detectLineEnding(content: string): '\n' | '\r\n' {
  const crlfIdx = content.indexOf('\r\n');
  const lfIdx = content.indexOf('\n');
  if (lfIdx === -1 || crlfIdx === -1) return '\n';
  return crlfIdx < lfIdx ? '\r\n' : '\n';
}

export function normalizeToLF(text: string): string {
  return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

export function restoreLineEndings(text: string, ending: '\n' | '\r\n'): string {
  return ending === '\r\n' ? text.replace(/\n/g, '\r\n') : text;
}

/** Strip a UTF-8 BOM, returning it separately so it can be written back. */
export function stripBom(content: string): { bom: string; text: string } {
  return content.startsWith('﻿')
    ? { bom: '﻿', text: content.slice(1) }
    : { bom: '', text: content };
}

function normalizeForFuzzyMatch(text: string): string {
  return (
    text
      .normalize('NFKC')
      // Trailing whitespace per line is the most common model mangling.
      .split('\n')
      .map((line) => line.trimEnd())
      .join('\n')
      // Smart single and double quotes.
      .replace(/[‘’‚‛]/g, "'")
      .replace(/[“”„‟]/g, '"')
      // Hyphens, dashes and the minus sign.
      .replace(/[‐‑‒–—―−]/g, '-')
      // Non-breaking and typographic spaces; the class is spelled with the
      // literal characters it folds, so the irregular-whitespace rule is
      // off for this line.
      // eslint-disable-next-line no-irregular-whitespace
      .replace(/[  -   　]/g, ' ')
  );
}

function splitLinesWithEndings(content: string): string[] {
  return content.match(/[^\n]*\n|[^\n]+/g) ?? [];
}

function getLineSpans(content: string): LineSpan[] {
  let offset = 0;
  return splitLinesWithEndings(content).map((line) => {
    const span = { start: offset, end: offset + line.length };
    offset = span.end;
    return span;
  });
}

function getReplacementLineRange(
  lines: LineSpan[],
  replacement: MatchedEdit,
): { startLine: number; endLine: number } {
  const replacementStart = replacement.matchIndex;
  const replacementEnd = replacement.matchIndex + replacement.matchLength;
  let startLine = -1;
  for (let i = 0; i < lines.length; i++) {
    if (replacementStart >= lines[i]!.start && replacementStart < lines[i]!.end) {
      startLine = i;
      break;
    }
  }
  if (startLine === -1) throw new Error('Replacement range is outside the base content.');
  let endLine = startLine;
  while (endLine < lines.length && lines[endLine]!.end < replacementEnd) endLine++;
  if (endLine >= lines.length) throw new Error('Replacement range is outside the base content.');
  return { startLine, endLine: endLine + 1 };
}

function applyReplacements(content: string, replacements: MatchedEdit[], offset = 0): string {
  let result = content;
  for (let i = replacements.length - 1; i >= 0; i--) {
    const replacement = replacements[i]!;
    const matchIndex = replacement.matchIndex - offset;
    result =
      result.substring(0, matchIndex) +
      replacement.newText +
      result.substring(matchIndex + replacement.matchLength);
  }
  return result;
}

/**
 * Apply replacements matched against a normalized view of the content back
 * onto the original: replaced line ranges are rewritten from the normalized
 * base, every other line keeps its original bytes.
 */
function applyReplacementsPreservingUnchangedLines(
  originalContent: string,
  baseContent: string,
  replacements: MatchedEdit[],
): string {
  const originalLines = splitLinesWithEndings(originalContent);
  const baseLines = getLineSpans(baseContent);
  if (originalLines.length !== baseLines.length) {
    throw new Error(
      'Cannot preserve unchanged lines because the base content has a different line count.',
    );
  }

  const groups: { startLine: number; endLine: number; replacements: MatchedEdit[] }[] = [];
  const sorted = [...replacements].sort((a, b) => a.matchIndex - b.matchIndex);
  for (const replacement of sorted) {
    const range = getReplacementLineRange(baseLines, replacement);
    const current = groups[groups.length - 1];
    if (current && range.startLine < current.endLine) {
      current.endLine = Math.max(current.endLine, range.endLine);
      current.replacements.push(replacement);
      continue;
    }
    groups.push({ ...range, replacements: [replacement] });
  }

  let originalLineIndex = 0;
  let result = '';
  for (const group of groups) {
    result += originalLines.slice(originalLineIndex, group.startLine).join('');
    const groupStart = baseLines[group.startLine]!.start;
    const groupEnd = baseLines[group.endLine - 1]!.end;
    result += applyReplacements(
      baseContent.slice(groupStart, groupEnd),
      group.replacements,
      groupStart,
    );
    originalLineIndex = group.endLine;
  }
  result += originalLines.slice(originalLineIndex).join('');
  return result;
}

function fuzzyFindText(
  content: string,
  oldText: string,
): { found: boolean; index: number; matchLength: number; usedFuzzyMatch: boolean } {
  const exactIndex = content.indexOf(oldText);
  if (exactIndex !== -1) {
    return { found: true, index: exactIndex, matchLength: oldText.length, usedFuzzyMatch: false };
  }
  const fuzzyContent = normalizeForFuzzyMatch(content);
  const fuzzyOldText = normalizeForFuzzyMatch(oldText);
  const fuzzyIndex = fuzzyContent.indexOf(fuzzyOldText);
  if (fuzzyIndex === -1) {
    return { found: false, index: -1, matchLength: 0, usedFuzzyMatch: false };
  }
  return { found: true, index: fuzzyIndex, matchLength: fuzzyOldText.length, usedFuzzyMatch: true };
}

function countOccurrences(content: string, oldText: string): number {
  return normalizeForFuzzyMatch(content).split(normalizeForFuzzyMatch(oldText)).length - 1;
}

/**
 * Apply exact-text replacements to LF-normalized content. All edits match
 * against the same original content; replacements apply in reverse order so
 * offsets stay stable. If any edit needed the fuzzy space, the result is
 * overlaid so untouched lines keep their original bytes.
 */
export function applyEdits(normalizedContent: string, edits: Edit[], path: string): string {
  const normalizedEdits = edits.map((edit) => ({
    oldText: normalizeToLF(edit.oldText),
    newText: normalizeToLF(edit.newText),
  }));
  for (let i = 0; i < normalizedEdits.length; i++) {
    if (normalizedEdits[i]!.oldText.length === 0) {
      throw new Error(
        normalizedEdits.length === 1
          ? `oldText must not be empty in ${path}.`
          : `edits[${i}].oldText must not be empty in ${path}.`,
      );
    }
  }

  const usedFuzzyMatch = normalizedEdits.some(
    (edit) => fuzzyFindText(normalizedContent, edit.oldText).usedFuzzyMatch,
  );
  const base = usedFuzzyMatch ? normalizeForFuzzyMatch(normalizedContent) : normalizedContent;

  const matched: MatchedEdit[] = [];
  for (let i = 0; i < normalizedEdits.length; i++) {
    const edit = normalizedEdits[i]!;
    const match = fuzzyFindText(base, edit.oldText);
    if (!match.found) {
      throw new Error(
        normalizedEdits.length === 1
          ? `Could not find the exact text in ${path}. The old text must match exactly including all whitespace and newlines.`
          : `Could not find edits[${i}] in ${path}. The oldText must match exactly including all whitespace and newlines.`,
      );
    }
    const occurrences = countOccurrences(base, edit.oldText);
    if (occurrences > 1) {
      throw new Error(
        normalizedEdits.length === 1
          ? `Found ${occurrences} occurrences of the text in ${path}. The text must be unique. Please provide more context to make it unique.`
          : `Found ${occurrences} occurrences of edits[${i}] in ${path}. Each oldText must be unique. Please provide more context to make it unique.`,
      );
    }
    matched.push({
      editIndex: i,
      matchIndex: match.index,
      matchLength: match.matchLength,
      newText: edit.newText,
    });
  }

  matched.sort((a, b) => a.matchIndex - b.matchIndex);
  for (let i = 1; i < matched.length; i++) {
    const previous = matched[i - 1]!;
    const current = matched[i]!;
    if (previous.matchIndex + previous.matchLength > current.matchIndex) {
      throw new Error(
        `edits[${previous.editIndex}] and edits[${current.editIndex}] overlap in ${path}. Merge them into one edit or target disjoint regions.`,
      );
    }
  }

  const newContent = usedFuzzyMatch
    ? applyReplacementsPreservingUnchangedLines(normalizedContent, base, matched)
    : applyReplacements(base, matched);
  if (newContent === normalizedContent) {
    throw new Error(
      normalizedEdits.length === 1
        ? `No changes made to ${path}. The replacement produced identical content.`
        : `No changes made to ${path}. The replacements produced identical content.`,
    );
  }
  return newContent;
}
