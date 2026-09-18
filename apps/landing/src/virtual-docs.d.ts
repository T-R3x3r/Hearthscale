/** The documentation module the Vite plugin in `vite-docs.ts` serves. */
declare module 'virtual:hearthscale-docs' {
  export const tree: import('./docs/model.ts').DocsNode[];
  export const pages: import('./docs/model.ts').DocsPage[];
}
