import type { SpeechFacts, SpeechPick } from '@hearthscale/contract';

/** The length of the recording a model's seconds are told for. */
export const SPOKEN_SECONDS = 30;

/** The ceilings of the grades, in percent of errors, and the step of a plus or a
 *  minus inside one. */
const GRADES: [string, number][] = [
  ['A', 5],
  ['B', 10],
  ['C', 20],
];
const GRADE_STEP = Math.cbrt(2);

const names = new Intl.DisplayNames(['en'], { type: 'language' });

/** A language's name by its short code. @category Settings */
export function languageName(code: string): string {
  try {
    return names.of(code) ?? code;
  } catch {
    return code;
  }
}

/** The languages of this computer, as short codes. @category Settings */
export const ownLanguages = (): string[] => [
  ...new Set(navigator.languages.map((language) => language.toLowerCase().split('-')[0]!)),
];

/** The person's languages first, then the rest by name. @category Settings */
export function orderLanguages(codes: string[], own: readonly string[]): string[] {
  const rank = (code: string) => {
    const at = own.indexOf(code);
    return at === -1 ? own.length : at;
  };
  return [...codes].sort(
    (a, b) => rank(a) - rank(b) || languageName(a).localeCompare(languageName(b)),
  );
}

/** A letter for a share of errors: A under 5%, B under 10%, C under 20%, D under
 *  30%, F beyond, each with a plus or a minus. @category Settings */
export function errorGrade(errors: number): string {
  const band = GRADES.find(([, ceiling]) => errors < ceiling);
  if (!band) return errors < 30 ? 'D' : 'F';
  const [letter, ceiling] = band;
  if (errors < ceiling / GRADE_STEP ** 2) return `${letter}+`;
  return errors < ceiling / GRADE_STEP ? letter : `${letter}-`;
}

/** The word of what a speech model was picked for. @category Settings */
export function pickWord(roles: readonly SpeechPick[]): string | undefined {
  if (roles.includes('best')) return 'Recommended';
  if (roles.includes('accurate')) return 'Most accurate';
  return roles.includes('fast') ? 'Fastest' : undefined;
}

/** What a speech model's data states for these languages, in short words: the
 *  grade of each, with its errors where there is one, and the wait. With no
 *  languages, it names one the model was measured in, the person's where it can.
 *  @category Settings */
export function speechWords(facts: SpeechFacts | null, languages: string[]): string {
  const scored = Object.keys(facts?.errors ?? {});
  const told =
    languages.length > 0
      ? languages
      : [ownLanguages()[0]!, ...(facts?.languages ?? [])].filter((code) => scored.includes(code));
  const measured = told.some((code) => facts?.errors[code] !== undefined);
  const heard = (measured && languages.length !== 0 ? told : told.slice(0, 1)).map((code) => {
    const error = facts?.errors[code];
    if (languages.length === 1 || !measured) {
      return error === undefined
        ? 'Not measured'
        : `${errorGrade(error)} ${error.toFixed(1)}% errors`;
    }
    return `${languageName(code)} ${error === undefined ? 'not measured' : errorGrade(error)}`;
  });
  const waits =
    typeof facts?.seconds === 'number'
      ? [`${facts.seconds.toFixed(1)} s for ${SPOKEN_SECONDS} s`]
      : [];
  return [...heard, ...waits].join(', ');
}
