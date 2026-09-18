import type { MarketEntry } from '@hearthscale/contract';

/**
 * Reading a catalogue entry: the consent facts as rows, the ids an entry
 * recommends, and a README's relative links made absolute against the
 * address it was read from.
 */

/** The fact's kind, capitalised. */
export function factLabel(fact: string): string {
  const kind = fact.slice(0, fact.indexOf(':'));
  return kind.slice(0, 1).toUpperCase() + kind.slice(1);
}

/** The rest of the fact verbatim. A tool fact pads its flags with empty
 *  fields, and only those trailing separators are dropped. */
export function factValue(fact: string): string {
  return fact.slice(fact.indexOf(':') + 1).replace(/:+$/, '');
}

/** The ids an entry recommends, read out of the facts the listing carries. */
export function recommendsOf(entry: MarketEntry): string[] {
  if (!('facts' in entry)) return [];
  return entry.facts
    .filter((fact) => fact.startsWith('recommends:'))
    .map((fact) => fact.slice('recommends:'.length));
}

/** A README's relative image and link addresses, made absolute against
 *  the folder the README was read from, so a picture beside it draws. */
export function absoluteReadme(markdown: string, readmeUrl: string): string {
  const base = readmeUrl.slice(0, readmeUrl.lastIndexOf('/') + 1);
  return markdown.replace(
    /(!?\[[^\]]*\]\()(?!(?:[a-z]+:|#|\/))([^)\s]+)/g,
    (_match, open: string, path: string) => `${open}${base}${path}`,
  );
}

/** The entry's date fields, absent on a connector. */
export function datesOf(entry: MarketEntry): { published: string; updated: string } | null {
  return 'publishedAt' in entry ? { published: entry.publishedAt, updated: entry.updatedAt } : null;
}
