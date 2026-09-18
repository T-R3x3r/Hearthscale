/** The documentation module the Vite plugin in `vite-docs.ts` serves. */
declare module 'virtual:hearthscale-docs' {
  export const roots: import('./docs/model.ts').DocsRoot[];
  /** Every page of every root, in sidebar order. */
  export const pages: import('./docs/model.ts').DocsPage[];
}
