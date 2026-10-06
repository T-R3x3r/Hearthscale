// The self-contained page of the package, beside the library build: the
// sandbox proxy the desktop serves every view in, on an origin of its own.
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const src = fileURLToPath(new URL('../src/', import.meta.url));
const dist = fileURLToPath(new URL('../dist/', import.meta.url));

rmSync(`${dist}view-host`, { recursive: true, force: true });
mkdirSync(`${dist}view-host`, { recursive: true });
cpSync(`${src}view/sandbox.html`, `${dist}view-host/sandbox.html`);
