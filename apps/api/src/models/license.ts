import type { HubCard } from './maker.js';

/** Whether a licence is open for commercial use: its name says nothing of a
 *  non-commercial or research licence, and the ranking does not list it among
 *  the names that limit commercial use. */
export const openForCommercialUse = (license: string | null, limiting: string[]): boolean =>
  !/non-commercial|\bNC\b|research/i.test(license ?? '') && !limiting.includes(license ?? '');

const WELL_KNOWN: Record<string, string> = { 'apache-2.0': 'Apache 2.0', mit: 'MIT' };

/** A licence's id on Hugging Face in the words a person reads. */
function named(id: string): string {
  const creative = /^cc-(.+)-(\d+\.\d+)$/.exec(id);
  if (creative) return `CC ${creative[1]!.toUpperCase()} ${creative[2]}`;
  return (
    WELL_KNOWN[id] ??
    id
      .split('-')
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ')
      .replace(/Non Commercial/g, 'Non-Commercial')
  );
}

/** The name of the licence a repository's card states. None for a card that
 *  states none, or that says only "other". */
export function licenseNameOf(card: HubCard | undefined): string | null {
  const [license] = [card?.license ?? []].flat();
  const id = license === 'other' ? card?.license_name : license;
  return id ? named(id) : null;
}
