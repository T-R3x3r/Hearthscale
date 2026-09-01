/** Copies the vendored mono fonts beside the built stylesheet, whose
 *  relative url() references expect them. */
import { cpSync, mkdirSync } from 'node:fs';
mkdirSync('dist/fonts', { recursive: true });
cpSync('src/fonts', 'dist/fonts', { recursive: true });
