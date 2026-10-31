/**
 * Syntax colour for the documentation's code blocks, from Shiki with the
 * two GitHub themes: every token carries both colours, and the theme on
 * the page picks one. The highlighter loads once, on the first block that
 * needs it; a language it does not know is left plain.
 */
import type { HighlighterCore } from 'shiki/core';

const LANGUAGES: Record<string, () => Promise<{ default: unknown }>> = {
  bash: () => import('shiki/dist/langs/bash.mjs'),
  sh: () => import('shiki/dist/langs/bash.mjs'),
  shell: () => import('shiki/dist/langs/bash.mjs'),
  powershell: () => import('shiki/dist/langs/powershell.mjs'),
  ts: () => import('shiki/dist/langs/typescript.mjs'),
  typescript: () => import('shiki/dist/langs/typescript.mjs'),
  tsx: () => import('shiki/dist/langs/tsx.mjs'),
  js: () => import('shiki/dist/langs/javascript.mjs'),
  javascript: () => import('shiki/dist/langs/javascript.mjs'),
  jsx: () => import('shiki/dist/langs/jsx.mjs'),
  json: () => import('shiki/dist/langs/json.mjs'),
  yaml: () => import('shiki/dist/langs/yaml.mjs'),
  yml: () => import('shiki/dist/langs/yaml.mjs'),
  toml: () => import('shiki/dist/langs/toml.mjs'),
  ini: () => import('shiki/dist/langs/ini.mjs'),
  md: () => import('shiki/dist/langs/markdown.mjs'),
  markdown: () => import('shiki/dist/langs/markdown.mjs'),
  css: () => import('shiki/dist/langs/css.mjs'),
  html: () => import('shiki/dist/langs/html.mjs'),
  python: () => import('shiki/dist/langs/python.mjs'),
  py: () => import('shiki/dist/langs/python.mjs'),
  rust: () => import('shiki/dist/langs/rust.mjs'),
  rs: () => import('shiki/dist/langs/rust.mjs'),
  sql: () => import('shiki/dist/langs/sql.mjs'),
  diff: () => import('shiki/dist/langs/diff.mjs'),
};

let core: Promise<HighlighterCore> | null = null;
const loaded = new Set<string>();

/** The tokens of `code` as HTML, or null for a language with no grammar. */
export async function highlight(code: string, language: string): Promise<string | null> {
  const load = LANGUAGES[language];
  if (!load) return null;
  core ??= Promise.all([import('shiki/core'), import('shiki/engine/javascript')]).then(
    ([{ createHighlighterCore }, { createJavaScriptRegexEngine }]) =>
      createHighlighterCore({
        themes: [
          import('shiki/dist/themes/github-light.mjs'),
          import('shiki/dist/themes/github-dark.mjs'),
        ],
        langs: [],
        engine: createJavaScriptRegexEngine(),
      }),
  );
  const highlighter = await core;
  if (!loaded.has(language)) {
    await highlighter.loadLanguage((await load()) as never);
    loaded.add(language);
  }
  return highlighter.codeToHtml(code, {
    lang: language,
    themes: { light: 'github-light', dark: 'github-dark' },
    defaultColor: false,
  });
}
