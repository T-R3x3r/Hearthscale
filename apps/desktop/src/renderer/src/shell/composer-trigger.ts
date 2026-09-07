/**
 * The composer's typing triggers and the mention grammar behind them.
 * `/` counts at a line start only; `@` counts at any token start, where a
 * token runs back to the previous whitespace. A mention body is bounded
 * to 512 characters, because an unbounded body makes the scan quadratic
 * on adversarial input, and a path holding whitespace is written quoted,
 * so the token a person reads is the token the scan reads.
 */

export interface ComposerTrigger {
  /** `file` for `@`, `skill` for `/`. */
  kind: 'file' | 'skill';
  /** What was typed between the trigger character and the caret. */
  query: string;
  /** The draft range a selection replaces, trigger character included. */
  start: number;
  end: number;
}

/** Every mention in a draft: quoted, or a bounded run of non-space that
 *  ends at whitespace. */
const MENTION = /(^|\s)@(?:"((?:\\.|[^"\\])*)"|([^\s@"]{1,512}))(?=\s|$)/g;

/** The trigger the caret sits in, or none. */
export function triggerAt(text: string, caret: number): ComposerTrigger | null {
  const before = text.slice(0, caret);
  const lineStart = before.lastIndexOf('\n') + 1;
  const slash = /^\/(\S*)$/.exec(before.slice(lineStart));
  if (slash) return { kind: 'skill', query: slash[1], start: lineStart, end: caret };
  const at = /(?:^|\s)@([^\s@"]{0,512})$/.exec(before);
  if (at) return { kind: 'file', query: at[1], start: caret - at[1].length - 1, end: caret };
  return null;
}

/** The paths a draft mentions, in the workspace-relative form the
 *  platform resolves. Whether each names a file is the walker's answer,
 *  not this scan's. */
export function mentionsIn(text: string): string[] {
  const found: string[] = [];
  for (const match of text.matchAll(MENTION)) {
    const body = match[2] === undefined ? match[3] : match[2].replace(/\\(.)/g, '$1');
    found.push(body.replaceAll('\\', '/'));
  }
  return found;
}

/** One path as a draft carries it: quoted whenever it holds whitespace,
 *  and followed by the space that ends the token. */
export function mentionToken(path: string): string {
  const shown = path.replaceAll('\\', '/');
  return /\s/.test(shown) ? `@"${shown.replace(/["\\]/g, '\\$&')}" ` : `@${shown} `;
}

/** The draft with `start`–`end` replaced, or null when the text under
 *  that range is no longer `expected`: a selection made against a menu
 *  the typing has moved past applies to nothing. */
export function replaceRange(
  text: string,
  start: number,
  end: number,
  replacement: string,
  expected: string,
): string | null {
  if (text.slice(start, end) !== expected) return null;
  return text.slice(0, start) + replacement + text.slice(end);
}
