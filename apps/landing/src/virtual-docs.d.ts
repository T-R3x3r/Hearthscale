/** The documentation module the Vite plugin in `vite-docs.ts` serves. */
declare module 'virtual:hearthscale-docs' {
  export const roots: import('./docs/model.ts').DocsRoot[];
  /** Every page of every root, in sidebar order. */
  export const pages: import('./docs/model.ts').DocsPage[];
}

declare module 'virtual:hearthscale-picture-sizes' {
  /** The width and height of every picture under `/docs/images`, by its
   *  address. */
  export const pictures: Record<string, [number, number]>;
}
