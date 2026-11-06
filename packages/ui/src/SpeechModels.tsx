import type { ReactNode } from 'react';
import type { ModelIdentity, SpeechFacts } from '@hearthscale/contract';
import { Chip } from './Chip.js';
import { sizeWords } from './chat/tool-words.js';
import { ModelAvatar } from './ModelAvatar.js';
import { CheckGlyph, MicrophoneGlyph, SearchGlyph, TranslateGlyph } from './shell-icons.js';
import { useFloatingTips } from './ShellMenu.js';

/** The languages most people speak, in that order, after the person's own. */
const COMMON_LANGUAGES = [
  'en',
  'zh',
  'hi',
  'es',
  'fr',
  'bn',
  'pt',
  'id',
  'ur',
  'ru',
  'de',
  'ja',
  'mr',
  'vi',
  'te',
  'sw',
  'ha',
  'tr',
  'tl',
  'ta',
  'ko',
  'am',
  'th',
  'it',
  'gu',
  'kn',
  'yo',
];

/** The length of the recording speeds are told for, in seconds. */
const SPOKEN_SECONDS = 30;
/** The wait that counts for nothing, in seconds, and how much each second
 *  past it weighs against a percent of errors. */
const FREE_WAIT = 3;
const WAIT_WEIGHT = 0.5;
/** The longest wait of a recommended model, a fast one on a processor and an
 *  accurate one, in seconds. */
const BEST_WAIT = 5;
const FAST_WAIT = 4;
const ACCURATE_WAIT = 10;
/** The errors above which a model is no use for a language, in percent. */
const USABLE_ERRORS = 20;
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

/** The person's languages first, then the most spoken, then the rest by name.
 *  @category Settings */
export function orderLanguages(codes: string[], own: readonly string[]): string[] {
  const order = [...new Set([...own, ...COMMON_LANGUAGES])];
  const rank = (code: string) => {
    const at = order.indexOf(code);
    return at === -1 ? order.length : at;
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

/** How long a model's publisher measured it to take over 30 s of speech, on a
 *  graphics device or on the processor, on the computer most like this one. */
export function secondsFor(facts: SpeechFacts, onProcessor = false, mac = false): number | null {
  const machine = mac ? 'm4_max' : 'ryzen_4750u';
  const speed = facts.speeds.find(
    (one) =>
      one.machine === machine && (onProcessor ? one.backend === 'cpu' : one.backend !== 'cpu'),
  );
  return speed ? SPOKEN_SECONDS / speed.factor : null;
}

/** The rows the data recommends for the languages: the best all round, the
 *  fastest with few errors on a processor, and the one with the fewest errors,
 *  by Handy's method (MIT, `LICENSE-Handy`). A row may carry several roles, and a
 *  row with no measurement of each language none. @category Settings */
export function speechPicks(
  rows: { key: string; facts: SpeechFacts | null }[],
  languages: string[],
  mac = false,
): Map<string, ('best' | 'fast' | 'accurate')[]> {
  const scored = rows.flatMap((row) => {
    const facts = row.facts;
    if (!facts || languages.length === 0) return [];
    const errors = languages.map((language) => facts.errors[language]);
    const wait = secondsFor(facts, false, mac);
    if (wait === null || errors.some((error) => error === undefined)) return [];
    const known = errors as number[];
    const error = Math.exp(known.reduce((sum, one) => sum + Math.log(one), 0) / known.length);
    return [
      {
        key: row.key,
        error,
        worst: Math.max(...known),
        wait,
        slow: secondsFor(facts, true, mac),
        score: error + WAIT_WEIGHT * Math.max(0, wait - FREE_WAIT),
      },
    ];
  });
  const usable = scored.filter((one) => one.worst < USABLE_ERRORS);
  const pool = usable.length > 0 ? usable : scored;
  const lowest = <T,>(items: T[], value: (item: T) => number) =>
    items.reduce<T | undefined>(
      (low, item) => (low === undefined || value(item) < value(low) ? item : low),
      undefined,
    );
  const quick = pool.filter((one) => one.wait <= BEST_WAIT);
  const best = lowest(quick.length > 0 ? quick : pool, (one) => one.score);
  const onProcessor = pool.filter((one) => one.slow !== null && one.slow <= FAST_WAIT);
  const fast = lowest(onProcessor, (one) => one.error) ?? best;
  const patient = pool.filter((one) => one.wait <= ACCURATE_WAIT);
  const accurate = lowest(patient.length > 0 ? patient : pool, (one) => one.error);
  const picks = new Map<string, ('best' | 'fast' | 'accurate')[]>();
  const mark = (one: { key: string } | undefined, role: 'best' | 'fast' | 'accurate') => {
    if (one) picks.set(one.key, [...(picks.get(one.key) ?? []), role]);
  };
  mark(best, 'best');
  mark(fast, 'fast');
  mark(accurate, 'accurate');
  return picks;
}

/** The file of a repository a press takes: the size its scores measure, where
 *  it has one, and the first whose bytes publish a checksum. @category Settings */
export function fileToTake<T extends { verifiable: boolean; quantization: string }>(
  candidates: T[],
): T | undefined {
  const usable = candidates.filter((candidate) => candidate.verifiable);
  return usable.find((candidate) => candidate.quantization.toLowerCase() === 'q8_0') ?? usable[0];
}

/** What a speech model's data states, on one line: its grade and its errors in
 *  each chosen language, its speed, its languages and its size. @category Settings */
export function SpeechFactsLine({
  facts,
  languages,
  sizeBytes,
  mac = false,
}: {
  facts: SpeechFacts | null;
  languages: string[];
  sizeBytes?: number;
  mac?: boolean;
}) {
  const tips = useFloatingTips();
  const measured = tips(
    'measured',
    'Errors on a public test set, and speed on a reference computer, as the publisher measured them.',
  );
  const wait = facts ? secondsFor(facts, false, mac) : null;
  const own = navigator.language.split('-')[0]!.toLowerCase();
  const scored = Object.keys(facts?.errors ?? {});
  const shown =
    languages.length > 0
      ? languages
      : scored.includes(own)
        ? [own]
        : (facts?.languages.filter((code) => scored.includes(code)) ?? []).slice(0, 1);
  const count = facts?.languages.length ?? 0;
  const anyScore = shown.some((code) => facts?.errors[code] !== undefined);
  return (
    <span className="hs-speech-facts" {...measured.hover}>
      {shown.map((code) => {
        const error = facts?.errors[code];
        return error === undefined ? (
          <span key={code}>{languageName(code)}: Not measured</span>
        ) : (
          <span key={code}>
            {languageName(code)} <strong>{errorGrade(error)}</strong> {error.toFixed(1)}% errors
          </span>
        );
      })}
      {wait !== null && (
        <span>
          <strong>{wait.toFixed(1)} s</strong> for {SPOKEN_SECONDS} s of speech
        </span>
      )}
      {count > 1 && <span>{count} languages</span>}
      {sizeBytes !== undefined && <span>{sizeWords(sizeBytes)}</span>}
      {anyScore && measured.tip}
    </span>
  );
}

/** One model of a speech list. @category Settings */
export function SpeechModelRow({
  name,
  identity,
  server,
  summary,
  facts,
  languages,
  sizeBytes,
  picks = [],
  mac = false,
  actions,
  children,
}: {
  name: string;
  identity?: ModelIdentity;
  server?: string;
  /** What the row's tip says of the model. */
  summary?: string;
  facts: SpeechFacts | null;
  languages: string[];
  sizeBytes?: number;
  picks?: ('best' | 'fast' | 'accurate')[];
  mac?: boolean;
  actions: ReactNode;
  /** What shows under the row, such as a test of the model. */
  children?: ReactNode;
}) {
  const tips = useFloatingTips();
  const about = tips('about', summary);
  return (
    <div className="hs-setrow hs-speech-row">
      <div className="hs-speech-row-line">
        {identity && (
          <span className="hs-row-mark">
            <ModelAvatar identity={identity} {...(server && { server })} size={24} />
          </span>
        )}
        <span className="hs-setting-label">
          <span className="hs-speech-name">
            <span className="hs-setting-title" {...about.hover}>
              {name}
              {about.tip}
            </span>
            {picks.includes('best') && <Chip>Recommended</Chip>}
            {picks.includes('fast') && !picks.includes('best') && <Chip>Fastest</Chip>}
            {picks.includes('accurate') && !picks.includes('best') && <Chip>Most accurate</Chip>}
            {facts?.streams === true && (
              <Chip
                icon={<MicrophoneGlyph size={11} />}
                title="Shows words while you speak, before the recording ends."
              >
                Live words
              </Chip>
            )}
            {facts?.translates === true && (
              <Chip
                icon={<TranslateGlyph size={11} />}
                title="Writes English from speech in another language."
              >
                Translates
              </Chip>
            )}
          </span>
          <SpeechFactsLine
            facts={facts}
            languages={languages}
            {...(sizeBytes !== undefined && { sizeBytes })}
            mac={mac}
          />
        </span>
        <span className="hs-list-row-actions">{actions}</span>
      </div>
      {children}
    </div>
  );
}

/** The two panes of a speech list: the languages with their search, which pick
 *  what the rows must hear, and the rows under their heading. @category Settings */
export function SpeechModelBrowser({
  languages,
  picked,
  onPick,
  languageSearch,
  onLanguageSearch,
  heading,
  headingEnd,
  search,
  onSearch,
  children,
}: {
  /** The languages to offer, in their order. */
  languages: string[];
  picked: string[];
  onPick: (picked: string[]) => void;
  languageSearch: string;
  onLanguageSearch: (words: string) => void;
  heading: string;
  /** Controls at the end of the heading, such as the Server the list reads. */
  headingEnd?: ReactNode;
  search: string;
  onSearch: (words: string) => void;
  children: ReactNode;
}) {
  const needle = languageSearch.trim().toLowerCase();
  const shown = languages.filter(
    (code) => !needle || code.includes(needle) || languageName(code).toLowerCase().includes(needle),
  );
  const row = (code: string | null, label: string) => {
    const on = code === null ? picked.length === 0 : picked.includes(code);
    return (
      <button
        key={code ?? 'all'}
        type="button"
        className="hs-mitem hs-hovbox-ink hs-inkmut hs-speech-language"
        aria-pressed={on}
        data-on={on}
        onClick={() =>
          onPick(code === null ? [] : on ? picked.filter((one) => one !== code) : [...picked, code])
        }
      >
        <span>{label}</span>
        {on && <CheckGlyph size={12} />}
      </button>
    );
  };
  return (
    <div className="hs-speech-browser">
      <div className="hs-speech-languages">
        <label className="hs-speech-search">
          <SearchGlyph size={12} />
          <input
            className="hs-in"
            placeholder="Search languages"
            aria-label="Search languages"
            value={languageSearch}
            onChange={(e) => onLanguageSearch(e.target.value)}
          />
        </label>
        <div className="hs-scroll hs-speech-language-list" role="group" aria-label="Languages">
          {!needle && row(null, 'All languages')}
          {shown.map((code) => row(code, languageName(code)))}
        </div>
      </div>
      <div className="hs-speech-models">
        <div className="hs-speech-head">
          <span className="hs-setting-title">{heading}</span>
          <span className="hs-speech-head-end">
            <label className="hs-speech-search">
              <SearchGlyph size={12} />
              <input
                className="hs-in"
                placeholder="Search Hugging Face"
                aria-label="Search Hugging Face"
                value={search}
                onChange={(e) => onSearch(e.target.value)}
              />
            </label>
            {headingEnd}
          </span>
        </div>
        <div className="hs-scroll hs-speech-list">{children}</div>
      </div>
    </div>
  );
}
