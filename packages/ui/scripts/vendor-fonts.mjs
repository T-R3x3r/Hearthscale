/** Copies the vendored interface and mono fonts, with the licence they ship
 *  under, beside the built stylesheet, whose relative url() references expect
 *  them. The whole folder travels, so a face added to `src/fonts` needs no
 *  edit here. The email mark is copied from the regenerable brand assets.
 *
 *  `InterVariable.woff2` and `OFL.txt` are `web/InterVariable.woff2` and
 *  `LICENSE.txt` from rsms/inter release v4.1 (Inter-4.1.zip, sha256
 *  9883fdd4a49d4fb66bd8177ba6625ef9a64aa45899767dde3d36aa425756b11e); the
 *  woff2 itself is sha256
 *  693b77d4f32ee9b8bfc995589b5fad5e99adf2832738661f5402f9978429a8e3. */
import { cpSync, mkdirSync } from 'node:fs';

mkdirSync('dist/fonts', { recursive: true });
cpSync('src/fonts', 'dist/fonts', { recursive: true });

mkdirSync('dist/email', { recursive: true });
cpSync('../../web/brand/mark-1024.png', 'dist/email/mark.png');
