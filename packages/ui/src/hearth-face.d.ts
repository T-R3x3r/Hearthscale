/**
 * `hearth-face.js` is vendored verbatim and is a classic script on purpose —
 * its upstream and the re-copy procedure are recorded in
 * `.design-sync/NOTES.md`, and the copy must stay byte-for-byte so a re-copy
 * is always safe. This shim gives the side-effect import a module to resolve
 * to without pulling the script through the TypeScript program; the globals it
 * publishes are declared in `HearthAvatar.tsx`, and the build copies the
 * script itself into `dist/`.
 */
export {};
