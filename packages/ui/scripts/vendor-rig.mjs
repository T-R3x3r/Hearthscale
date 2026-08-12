/**
 * `src/hearth-face.js` is a vendored classic script that must reach `dist/`
 * byte-for-byte, so it bypasses tsc: this copies it after the compile, plus a
 * declaration shim so the emitted `import './hearth-face.js'` resolves for
 * consumers that type-check `dist/`.
 */
import { copyFileSync, writeFileSync } from 'node:fs';

copyFileSync('src/hearth-face.js', 'dist/hearth-face.js');
writeFileSync('dist/hearth-face.d.ts', 'export {};\n');
