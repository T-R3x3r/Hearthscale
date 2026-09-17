/**
 * Stands in for the `@xterm/*` packages in the build-time render. The ui
 * package's barrel imports them for its Terminal, which this page never
 * draws, and their CommonJS bundles cannot load outside a browser.
 */
export class Terminal {}
export class FitAddon {}
export class WebLinksAddon {}
