import { createContext, useContext, type ReactNode } from 'react';
import { en } from './messages/en.ts';

type Widen<T> = T extends string ? string : { readonly [K in keyof T]: Widen<T[K]> };

/** A locale's words: the keys and the list lengths of the English ones. */
export type Messages = Widen<typeof en>;

/** The languages the site is written in, by the folder each one's pages
 *  live under, with the language tag a browser and a search engine read
 *  and the name the language gives itself. English lives at the root. */
export const LOCALES = {
  en: { lang: 'en', name: 'English' },
  de: { lang: 'de', name: 'Deutsch' },
  fr: { lang: 'fr', name: 'Français' },
  es: { lang: 'es', name: 'Español' },
  it: { lang: 'it', name: 'Italiano' },
  'pt-br': { lang: 'pt-BR', name: 'Português' },
  ja: { lang: 'ja', name: '日本語' },
  ko: { lang: 'ko', name: '한국어' },
  'zh-hans': { lang: 'zh-Hans', name: '简体中文' },
  'zh-hant': { lang: 'zh-Hant', name: '繁體中文' },
  hi: { lang: 'hi', name: 'हिन्दी' },
} as const;

export type Locale = keyof typeof LOCALES;

const LOADERS: Record<Exclude<Locale, 'en'>, () => Promise<{ default: Messages }>> = {
  de: () => import('./messages/de.ts'),
  fr: () => import('./messages/fr.ts'),
  es: () => import('./messages/es.ts'),
  it: () => import('./messages/it.ts'),
  'pt-br': () => import('./messages/pt-br.ts'),
  ja: () => import('./messages/ja.ts'),
  ko: () => import('./messages/ko.ts'),
  'zh-hans': () => import('./messages/zh-hans.ts'),
  'zh-hant': () => import('./messages/zh-hant.ts'),
  hi: () => import('./messages/hi.ts'),
};

/** A locale's words; only the English ones come with the page's script. */
export async function messages(locale: Locale): Promise<Messages> {
  return locale === 'en' ? en : (await LOADERS[locale]()).default;
}

/** The locale an address is in, and the address with no locale in front. */
export function localeAt(pathname: string): { locale: Locale; path: string } {
  const [, first = '', ...rest] = pathname.split('/');
  return first !== 'en' && first in LOCALES
    ? { locale: first as Locale, path: `/${rest.join('/')}` }
    : { locale: 'en', path: pathname };
}

/** What a page reads its words from: the locale, the words, and `to`, the
 *  address of a page of the site in that locale. */
export const LocaleContext = createContext<{
  locale: Locale;
  m: Messages;
  to: (path: string) => string;
}>({ locale: 'en', m: en, to: (path) => path });

export const useLocale = () => useContext(LocaleContext);

/** A message with its numbered places filled, `{0}` by the first part. A
 *  part that is an element carries a key of its own. */
export function fill(message: string, ...parts: ReactNode[]): ReactNode[] {
  return message.split(/\{(\d)\}/).map((piece, i) => (i % 2 ? parts[Number(piece)] : piece));
}
