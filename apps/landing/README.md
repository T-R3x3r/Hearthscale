# Hearthscale website and documentation

Vite and React build the site and prerender each public page. Documentation
sources live in docs/: meta.json orders the roots and sidebar groups; each
Markdown page requires a title and description in front matter. The site and
desktop help view share @hearthscale/ui’s DocsMarkdown renderer.

Run pnpm --filter @hearthscale/landing dev for the local site on port 5175.
Run pnpm --filter @hearthscale/landing build for HTML, Markdown twins, the help
manifest, search content, sitemap and llms files. The build dates pages from
git history before rendering; a checkout needs its history.

## Authoring

Group sidebar pages in folders with `meta.json`. Do not use separator headings
such as `---Apps---`. Icons belong to documentation roots and linked-page
indicators; ordinary pages and folders have no decorative icons. Keep prose
task-focused: short introductions, descriptive headings and one action or idea
per paragraph. Use the same numbered-step layout as the desktop guides.

Use the supported directives listed in packages/ui/src/docs/DocsMarkdown.tsx.
Nested containers need more colons than their children. A generated
reference is never copied into a page: a line
`::include{file="packages/ui/TOKENS.md" section="Every token"}` takes that
`##` section of a repository file when the docs are read, and the page's
date follows the file's commits too. A figure wraps an
ordinary Markdown image and requires a caption; images open at full size.
Use absolute site paths for links and images so Markdown twins also work in
the desktop help view. Keep desktop help paths and anchors in sync with
apps/desktop/src/renderer/src/shell/docs/map.json.

Product screenshots live in public/docs/images and are captured from the real
Windows desktop and Server. A picture named `name-light.jpg` has a twin
`name-dark.jpg` of the same scene in dark mode: a page shows the one that
matches the reader's colour scheme, and the build's link check requires the
twin. Capture settled views, keep tokens and account details hidden, and pair
images with descriptive alternative text. Do not manufacture product states or
substitute design mockups.

## Verification

Build the site, run workspace typechecking and lint, then inspect the pages in
a browser. Check desktop and narrow layouts, both colour schemes, navigation,
search, code tabs, figures and full-size images. Follow Help links from the
desktop as well. Developer examples should be reviewed against the source SDK
and tried through the real product; there is no documentation test runner.

The server/models documentation folder is explicitly unignored: the generic
models/ rule otherwise hides its sources from git. Never place model weights
in that folder. The CLI root covers availability; development and packaging
commands are documented with their workflows under Developers.

## Accounts

`/account` uses email codes for both signup and login. The optional email link
lands in a URL fragment, clears it and asks for confirmation before signing
in. `returnTo` accepts only a pending `/api/link/<id>` device approval.
Six code slots share one native input for typing, paste and autofill. After
verification, accounts without a name must add one before continuing. The
device return path stays in the URL until that step completes.
Account deletion asks for a fresh email code when the session is too old.
Serve the built site from the API origin for a full authentication check; the
Origin must match `PUBLIC_URL`.
Shared JSON requests live in `src/api.ts`; page components do not import the
page router for networking. Invalid JSON fails the request visibly.
