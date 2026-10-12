import { z } from 'zod';

// The site's Content Security Policy allows no `eval`. Zod probes for it
// with `new Function` when it builds its first object schema, unless it is
// told not to compile its parsers; so this module runs before any module
// that builds a schema.
z.config({ jitless: true });
