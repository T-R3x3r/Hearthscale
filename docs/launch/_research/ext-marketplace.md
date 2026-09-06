# Marketplace research: how open-source and indie products distribute plugins

Research digest for the Hearthscale launch plan. Topic: **marketplace** — a
registry, a submission path, artifact hosting, update checks and an in-app
browse/install flow for Hearthscale apps and plugins.

Everything marked *verified* was read from the live source (URL given) or from
the working tree. Everything marked *inferred* is my reading, not a quotation.

---

## 0. Hearthscale as it stands today (verified in the repo)

- The manifest file is **`app.json`**, not `manifest.json`.
  `packages/contract/src/app.ts` header: *"An app is a folder under
  `<data>/apps/<id>/` with fixed file names — `app.json` (this schema), an
  optional CommonJS `backend.js`, an optional ES-module `ui.js` with `ui.css`,
  `skills/`, `prompt/`, `assets/`, `icon.svg`. The presence of a file declares
  the half; there are no configurable entry points."*
- `AppManifest` fields: `id` (immutable, equals the folder name,
  `/^[a-z0-9][a-z0-9-]*$/`), `name`, `version` (*"Semver, shown and never
  interpreted"*), `api` (integer — *"The one session-API major the app was built
  against"*), `description?`, `author?`, `homepage?`, `icon?`, `license?`,
  `disclosures` (`network[]`, `pathsOutsideDataRoot[]`), `agent?`, `sessions?`,
  `projects?`, `tools?`, `contributes?`, `uses?`, `recommends?`, `formats?`,
  `publishes?`, `sandbox?`, `models?`, `providers?`, `dev?`.
- A **plugin** is already a manifest-level distinction:
  ```ts
  export function isPlugin(manifest: AppManifest): boolean {
    return Boolean(manifest.publishes) && !manifest.agent && !manifest.contributes?.main;
  }
  ```
- Install today = *put the folder there*. `packages/platform/src/apps.ts` header:
  *"A folder that appears is found, not installed: it needs an enable card. A
  changed manifest is a changed consent: additions to the consented facts park
  the app in `needs-review` until the user accepts the diff."* The supervisor
  `readdir`s `appsDir` and `watch()`es it recursively (`apps.ts:247`, `:350`).
- Paths: `packages/platform/src/paths.ts` — data root is
  `%LOCALAPPDATA%\Hearthscale\platform` (Windows),
  `~/Library/Application Support/Hearthscale/platform` (macOS),
  `$XDG_DATA_HOME/hearthscale/platform` (Linux); `HEARTHSCALE_DATA_ROOT`
  overrides. App folders live at `<data>/apps/<id>`
  (`apps/hearthp/src/cli.ts:539`). The per-app *workspace* is separate:
  `join(homedir(), 'Hearthscale', manifest.name)` (`apps.ts:191`).
- `AppCatalogEntry.state` is `'found' | 'enabled' | 'needs-review' | 'quarantined'`.
- `docs/archive/PLATFORM.md` §7.6 already decides the producer side: *"`hearthscale pack`
  produces the distributable folder plus a `sha256` manifest and the import
  list."* And §7.5: *"the shape that lets Obsidian be closed source, free and
  login-free with a large ecosystem, and it is why `packages/app-sdk` is the
  only package with a stability promise."* — Obsidian is already the named model.
- `docs/SOMEDAY.md` already sketches the store: *"**The store.** A public
  catalog, submission by pull request, automated checks (a code scan, an OSV
  check on `npx` packages) plus human review, an in-app community tab, developer
  policies (no telemetry, no obfuscation, disclosed network use, removal on
  violation), governance decided against real submissions. Publishing the SDK is
  a separate, deliberate act."*
- No archive dependency exists anywhere in the pnpm workspace (no `tar`,
  `adm-zip`, `yauzl`, `extract-zip`). Node is `>=22`. `packages/platform`
  dependencies are `@anthropic-ai/sandbox-runtime`, `@hono/node-server`,
  `@modelcontextprotocol/sdk`, `@napi-rs/keyring`, `@number0/iroh`, `croner`,
  `hono`.

**Consequence.** Hearthscale needs *no new install mechanism*. It needs a
**catalogue** (what exists), a **fetcher** (download, verify, unpack into
`<data>/apps/<id>/`) and an **update check**. Everything after the folder
appears — consent, review-on-change, quarantine, disable, uninstall — is built.

---

## 1. Obsidian — the reference for "a registry JSON in a GitHub repo"

### Registry (verified)

Repo **`obsidianmd/obsidian-releases`** (https://github.com/obsidianmd/obsidian-releases).
README: the repo *"DOES NOT contain the source code"* — it is purely registry
plus app releases. Files:

| File | Purpose |
| --- | --- |
| `community-plugins.json` | the plugin directory |
| `community-css-themes.json` | the theme directory |
| `community-plugin-stats.json` | per-plugin download counts |
| `community-plugins-removed.json` / `community-css-themes-removed.json` | de-listings |
| `community-plugin-deprecation.json` | deprecation notices |
| `community-snippets.json` | CSS snippets |
| `desktop-releases.json` | the Obsidian app's own releases |

`community-plugins.json` is a flat **array of five-field objects** — verified
verbatim from `raw.githubusercontent.com/obsidianmd/obsidian-releases/master/community-plugins.json`:

```json
[
  {
    "id": "hotkeysplus-obsidian",
    "name": "Hotkeys++",
    "author": "argenos",
    "description": "Additional hotkeys to do common things.",
    "repo": "argenos/hotkeysplus-obsidian"
  },
  {
    "id": "obsidian-git",
    "name": "Git",
    "author": "Vinzent",
    "description": "Integrate Git version control with automatic backup and other advanced features.",
    "repo": "vinzent03/obsidian-git"
  }
]
```

Note what is **absent**: no version, no download URL, no category, no rating, no
screenshot, no licence. `repo` is `owner/name` on GitHub and is the only
pointer. The registry is a *name → GitHub repo* map, so it never goes stale and
never needs a commit per release.

`community-plugin-stats.json` (verified) is an object keyed by plugin id:

```json
{
  "13th-age-statblocks": { "downloads": 4795, "updated": 1709754303000, "0.1.0": 24, "0.1.6": 2895 }
}
```

`downloads` total, `updated` an epoch-millis timestamp, then one key per version
with its own count. That is the entire social-proof system.

### Manifest (verified, docs.obsidian.md/Reference/Manifest)

```json
{
  "id": "example-plugin",
  "name": "Example Plugin",
  "version": "1.0.0",
  "minAppVersion": "1.0.0",
  "description": "A useful tool for note-taking",
  "author": "Jane Developer",
  "authorUrl": "https://example.com",
  "isDesktopOnly": false,
  "fundingUrl": { "Buy Me a Coffee": "https://buymeacoffee.com/example" }
}
```

Required: `id`, `name`, `version` (semver `x.y.z`), `minAppVersion`,
`description`, `author`, `isDesktopOnly`. Optional: `authorUrl`, `fundingUrl`
(string **or** object of label → URL). `id` is lowercase letters and hyphens,
must not contain "obsidian", must not end with "plugin", should equal the
folder name.

### Artifacts and resolution (verified)

- Artifacts are **GitHub release assets**: `main.js`, `manifest.json`, optional
  `styles.css`, attached as binary assets to a release whose **git tag equals
  the `version` in `manifest.json`** (no `v` prefix).
- *"The manifest.json in your repo will only be used to figure out the latest
  version, with actual files fetched from your GitHub releases. When the user
  chooses to install your plugin, Obsidian will look for your GitHub releases
  tagged identically to the version inside manifest.json."*
- Install path: `<vault>/.obsidian/plugins/<id>/{main.js,manifest.json,styles.css}`.

### `versions.json` and `minAppVersion` (verified)

`versions.json` sits at the repo root on the default branch and maps
**plugin version → minimum app version**:

```json
{ "1.0.0": "0.9.12", "1.1.0": "0.15.0", "2.0.0": "1.4.0" }
```

*"If your manifest.json requires a version of Obsidian that's higher than the
running app, your versions.json will be consulted to find the latest version of
your plugin that is compatible."* The resolver:

```
latest = manifest.version on default branch
if semver(app) >= semver(manifest.minAppVersion): install latest
else:
  candidates = { v : minApp in versions.json | semver(app) >= semver(minApp) }
  if candidates empty: refuse, "requires Obsidian >= " + manifest.minAppVersion
  else install max(candidates) by semver
```

The cheapest possible compatibility matrix: one flat object, hand-authored, no
server.

### Submission and review (verified, docs.obsidian.md/Plugins/Releasing/Submit+your+plugin)

The flow **has changed** — it is no longer a hand-edited PR against
`community-plugins.json`:

1. Repo must contain `README.md`, `LICENSE`, `manifest.json`.
2. Publish a GitHub release, tag == manifest version, with the assets attached.
3. Go to **community.obsidian.md**, sign in with an Obsidian account, **link the
   GitHub account** (this is the ownership proof), add the plugin.
4. *"The directory processes `manifest.json` from your repository's default
   branch."* Automated review runs; errors are fixed by pushing a new release
   with a bumped version.
5. Human review against the developer policies. The registry README: *"All
   submissions must conform with our developer policies"*, and the repo *"does
   not accept issues"*.

**Trust model:** ownership = the linked GitHub account. There is **no code
signing anywhere in the Obsidian pipeline**. Trust is "this GitHub user controls
this repo, and a human read the code once".

### In-app UX

Settings → Community plugins → Browse. Client-side search over
name/author/description; sort by downloads and by recently-updated; per-plugin
page renders the repo README; one **Install** button, then a separate **Enable**
toggle (the two-step Hearthscale already has as `found` → enable card). Updates
are polled, shown as a count badge, offered as "Update all", with an auto-update
toggle. **No ratings, no reviews** — deliberate.

---

## 2. Zed — `extensions.toml`, git submodules, WASM

Repo **`zed-industries/extensions`** — *"the central repository containing the
extensions available for Zed"*.

Registry format (verified, first lines of `extensions.toml`):

```toml
[0-protan-prism-theme]
submodule = "extensions/0-protan-prism-theme"
version = "0.1.0"

[0x96f]
submodule = "extensions/0x96f"
version = "1.3.6"
```

Optional third key `path = "packages/zed"` when the extension is a subdirectory
of its repo. The table name is the extension id.

Extension manifest `extension.toml` (verified, zed.dev/docs/extensions/developing-extensions):

```toml
id = "my-extension"
name = "My extension"
version = "0.0.1"
schema_version = 1
authors = ["Your Name <you@example.com>"]
description = "Example extension"
repository = "https://github.com/your-name/my-zed-extension"
```

`schema_version` is Zed's `minAppVersion` equivalent — one integer, exactly like
Hearthscale's `api`. Extensions provide languages, debuggers, themes, icon
themes, snippets and **MCP servers**; procedural parts are *"written in Rust and
compiled to WebAssembly"* with `crate-type = ["cdylib"]` and the
`zed_extension_api` crate; `zed_extension_api::current_platform()` replaces
`cfg` because WASM flattens the target.

Submission (verified, zed.dev/docs/extensions/publishing/publishing-guide):
fork **to a personal account, not an org**; `git submodule init && update`;
`git submodule add https://github.com/you/foobar-zed.git extensions/my-extension`
(HTTPS not SSH, public, tracked-branch commit, no detached HEAD); add the
`extensions.toml` entry with a version matching `extension.toml`; run
`pnpm sort-extensions`; open a PR. Rules: **one extension per PR, at most three
open PRs**, and *"Respond to maintainer feedback within 3 weeks, otherwise your
PR will be closed."* After merge, *"the extension will be packaged and published
to the Zed extension registry"* — CI builds the WASM and hosts it. An
**accepted licence** from a documented allow-list is required. The README warns:
*"submitting your extension is the first step, not a guarantee: every submission
is reviewed, and not all of them make the cut."*

| | Obsidian | Zed |
| --- | --- | --- |
| Registry | JSON array, name → repo | TOML table, name → submodule + version |
| Source pinned | no (default branch, latest release) | **yes** (submodule commit) |
| Artifact host | the author's GitHub releases | Zed's CI/CDN |
| Version in registry | absent | present; a PR per release |
| Cost per release to the vendor | zero | a review |

Zed buys reproducibility and a vendor-controlled build with a PR per version
bump. For a one-person launch that recurring cost is the whole objection.

---

## 3. Raycast Store

Extensions live in the **`raycast/extensions` monorepo** — there is no registry
file; the monorepo *is* the registry, one directory per extension. Publishing
(verified, developers.raycast.com/basics/publish-an-extension) is
`npm run publish` (`npx ray publish`), which authenticates via GitHub and
**opens the PR for you**; *"The command will squash commits and their commit
messages."* Re-running pushes to the same PR. `npm run build` *"validates your
extension for distribution without publishing it to the store."* After review,
*"the pull request is merged and your extension will be automatically published
to the Raycast Store"* — Raycast builds and hosts.

The manifest is `package.json` with a Raycast block: title, description, icon,
author, categories, license, `commands[]`, `preferences[]`. Preferences are
declarative and the host renders the form — the same shape as Hearthscale's
`contributes.settings.fields`.

Copyable at launch: **one CLI command that opens the PR**. Not copyable: the
monorepo, the build farm, the review team.

---

## 4. VS Code Marketplace and Open VSX

- **Visual Studio Marketplace** is closed and Microsoft-run; its terms restrict
  use to Microsoft products. Publishers get a namespace from an Azure DevOps
  organisation plus a PAT, and push `.vsix` with `vsce publish`. Extensions are
  **not human-reviewed** by default: malware scanning plus take-down after the
  fact. "Verified publisher" = a DNS TXT record proving domain ownership, shown
  as a check badge. *(Inferred from long-standing published behaviour; not
  re-verified in this pass.)*
- **Open VSX** (https://github.com/eclipse/openvsx) is the vendor-neutral
  alternative, run by the Eclipse Foundation, licensed **EPL-2.0** (verified).
  Three components: a **server** (Java/Spring + Postgres + Elasticsearch), a
  **WebUI** (React), and the **`ovsx` CLI** (the `vsce` analogue). Designed for
  self-hosting; the repo ships Docker Compose and GCP/Azure/S3 storage
  integrations. Publishing is namespace-based: claim a namespace, get a token,
  `ovsx publish`. A namespace can be **verified** (an owner assigned by the
  Eclipse Foundation); unverified namespaces show a warning.

EPL-2.0 is weak, file-level copyleft: linking and combining with proprietary
code is permitted; modified EPL files must be shared. Self-hosting Open VSX
would be legally fine for Hearthscale — but it is a Java + Postgres +
Elasticsearch stack, orders of magnitude past what a launch needs.

---

## 5. Sublime Text Package Control — the best "richer registry" schema

The most useful prior art for a registry that carries versions and URLs.
(Verified, https://docs.sublimetext.io/reference/package-control/repository.html
and .../channel.html.)

**`repository.json`** — top level `$schema`, `schema_version` ("3.0.0" for the
default repo; 4.0.0 exists), `packages[]`, `libraries[]`, `includes[]`:

```json
{
  "$schema": "sublime://packagecontrol.io/schemas/repository",
  "schema_version": "3.0.0",
  "packages": [
    {
      "name": "Solarized Color Scheme",
      "details": "https://github.com/braver/Solarized",
      "homepage": "https://ethanschoonover.com/solarized/",
      "donate": "https://paypal.me/koenlageveen",
      "labels": ["color scheme"],
      "releases": [{ "sublime_text": ">=3000", "tags": true }]
    }
  ],
  "includes": ["./repository/a.json", "https://packagecontrol.io/repository/b.json"]
}
```

Package fields: `name`, `details` (the repo URL), `description`, `author`
(string or array), `homepage`, `readme` (raw URL), `issues`, `donate`, `buy`
(commercial), `labels`, `previous_names` (rename migration), `releases`.
Release fields: `base`, `version`, `url` (direct zip), `date`
(`YYYY-MM-DD HH:MM:SS`), `sublime_text` (a constraint — `*`, `>=4000`,
`3000-3999`), `platforms` (`windows`, `osx`, `linux`, with optional
`-x32`/`-x64`), `python_versions`, `tags` (true or a semver tag prefix), and
`asset` (a filename pattern with `${version}`, `${st_build}`, `${platform}`
placeholders). A concrete release:

```json
{
  "version": "2.0.0",
  "url": "https://codeload.github.com/wbond/sublime_alignment/zip/v2.0.0",
  "date": "2011-09-18 20:12:41",
  "sublime_text": "*"
}
```

`includes` splits one logical registry across many files (the default channel
uses `repository/a.json` … `repository/z.json`) — this is how they keep a
single JSON from becoming a merge-conflict machine at scale.

**`channel.json`** is the layer above: `schema_version`, a `repositories` array
of `repository.json` URLs, plus an optional `packages_cache` that *"cache[s] and
deliver[s] package data from multiple repositories in a single HTTP request"*,
keyed by repository URL. The official channel is at
`https://packages.sublimetext.io/channel.json`, compiled by a **crawler** that
visits each registered repository and records the latest releases.

Two ideas worth stealing outright: the **crawler** (authors never touch the
registry after listing; a bot keeps versions current) and the **cache in one
file** (the whole catalogue, versions included, in one HTTP GET).

---

## 6. Homebrew taps — "the registry is a git repo"

Verified, https://docs.brew.sh/Taps. A tap is *"a third-party repository that
extends Homebrew's package catalog"*. `brew tap user/foobar` resolves to
`https://github.com/user/homebrew-foobar` and **clones it**; layout is
`Formula/*.rb`, `Casks/*.rb`. *"Homebrew updates the repository during `brew
update`"* — the update mechanism is a `git pull`, nothing more. Core formulae
win on name conflict; `brew install user/repo/vim` forces a tap; *"Dependencies
of `homebrew/core` formulae cannot be replaced with formulae from other taps."*
Security is explicit and blunt: *"Code in a tap can run with your user's
privileges."* Homebrew makes no trust claim about third-party taps at all.

The pattern: a **user-addable extra registry URL** turns a curated store into an
open ecosystem at zero server cost, provided the trust badge never crosses over.

---

## 7. T3 Code — no plugin story (verified)

`C:\Users\Bebob\AppData\Local\t3code-src` has workspaces
`apps/{desktop,marketing,mobile,server,web}` and
`packages/{client-runtime,contracts,effect-acp,effect-codex-app-server,shared,ssh,tailscale}`.
There is **no extension/plugin package, no registry file and no marketplace**.
`docs/internals/` covers CI, connection runtime, providers, remote, telemetry,
voice input and workspace layout — nothing on third-party extensibility. MCP
appears only as a *client* concern (`packages/contracts/src/{orchestration,
previewAutomation,providerRuntime,settings}.ts`): T3 Code consumes MCP servers
the user configures, it does not distribute them. `t3.json` is a per-project
config (icon path, worktree setup scripts), not a plugin manifest. Its only
transferable idea — user-configured MCP servers as the extensibility surface —
Hearthscale already has as connectors.

---

## 8. Cross-cutting mechanics the planners will need

### 8.1 Artifact hosting on GitHub

- Public release asset URL:
  `https://github.com/{owner}/{repo}/releases/download/{tag}/{asset}` —
  no auth, redirects to a CDN, no bandwidth cap published.
- API for the latest release: `GET https://api.github.com/repos/{owner}/{repo}/releases/latest`
  returns `{ tag_name, name, body, published_at, assets: [{ name, size, content_type, browser_download_url, download_count }] }`.
  BRAT (MIT, `TfTHacker/obsidian42-brat`) is the readable open-source
  implementation of exactly this flow; verified endpoints it builds:
  `https://api.github.com/repos/${repository}/releases?per_page=100`,
  `.../releases/tags/${version}`,
  `https://raw.githubusercontent.com/${repositoryPath}/HEAD/manifest.json`, and
  `https://raw.githubusercontent.com/obsidianmd/obsidian-releases/HEAD/community-plugins.json`.
  MIT means Hearthscale may copy or vendor its logic with attribution.

### 8.2 Rate limits — the sharp edge

Verified, https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api:

- unauthenticated: *"60 requests per hour"*, **per IP**;
- personal access token: *"5,000 requests per hour"*;
- `GITHUB_TOKEN` in Actions: *"1,000 requests per hour per repository"*;
- headers: `x-ratelimit-limit`, `-remaining`, `-used`, `-reset` (UTC epoch seconds).

Since May 2025 the same throttling covers **`raw.githubusercontent.com`** and
anonymous HTTPS clones (https://github.blog/changelog/2025-05-08-updated-rate-limits-for-unauthenticated-requests/).

**This kills the Obsidian design at scale for a desktop client.** Obsidian's
update check is one request per installed plugin against the author's repo; on a
shared IP (an office, a VPN, CGNAT) 60/hour is reached quickly. The fix is
structural: **put the current version and download URL in the registry file**,
so the update check is *one* conditional GET. This is the Package Control
channel-cache design, and it is both simpler on the client and immune to the
limit.

### 8.3 Signing and verification, from cheapest up

1. **sha256 in the registry.** The registry is the trust root; the artifact is
   only accepted if its hash matches. Integrity only — whoever can commit to the
   registry can change what is installed. Zero dependencies, zero key
   management. `hearthscale pack` already emits a sha256 manifest
   (`PLATFORM.md` §7.6).
2. **Ed25519 detached signature over the registry file.** Node 22 verifies
   natively with no dependency:
   ```js
   import { createPublicKey, verify } from 'node:crypto';
   const key = createPublicKey({ key: spkiDer, format: 'der', type: 'spki' });
   const ok = verify(null, registryBytes, key, signature); // null algorithm == Ed25519
   ```
   The public key ships in the client. This stops a compromised CDN or a hijacked
   GitHub Pages domain from serving a different catalogue.
3. **minisign** (https://jedisct1.github.io/minisign/, **ISC licence**) if a
   file format with tooling is wanted. Ed25519, Blake2b-512 pre-hash. A `.minisig`
   is four lines:
   ```
   untrusted comment: <text>
   base64(<sig_algorithm "ED"> || <key_id> || <signature>)
   trusted_comment: <text>
   base64(<global_signature>)
   ```
   The trusted comment *"cannot be modified without the secret key"* and exists
   to hold *"the intended file name, timestamps, resource identifiers, or version
   numbers to prevent downgrade attacks"*; the global signature is
   `ed25519(<signature> || <trusted_comment>)`. A JS implementation exists.
4. **GitHub Artifact Attestations / Sigstore.** `gh attestation verify FILE -R owner/repo`
   ties an artifact to a workflow run, commit and repository, signed with
   ephemeral certificates valid for ten minutes; public repos use the Sigstore
   public-good instance. Offline verification is possible with
   `gh attestation download` plus `gh attestation trusted-root > trusted_root.jsonl`
   and `--bundle` / `--custom-trusted-root`. Real supply-chain provenance, but it
   assumes every author builds in GitHub Actions and it adds a verification
   library to the client.

Note that **none of Obsidian, Zed, Raycast or Homebrew signs third-party
plugin code**. Signing is not the industry bar; a reviewed registry plus a hash
is.

### 8.4 Unpacking

No archive dependency exists in the workspace and Node 22 ships none. Options:
one `.zip` per release plus **`fflate`** (MIT, ~8 KB, sync `unzipSync`), or a
~120-line central-directory reader over `zlib.inflateRawSync` with no
dependency at all. A `.tar.gz` alternative is `zlib.gunzipSync` plus ~80 lines
of 512-byte-header parsing. `fflate` is the simplest honest answer.

---

## 9. A concrete design for Hearthscale

### 9.1 The registry file

One public repo, `hearthscale/apps`. One file per letter under `registry/`
(Package Control's `includes` trick, only if it ever needs it), compiled by a
GitHub Action into a single `registry.json` published to GitHub Pages at a
stable URL such as `https://apps.hearthscale.com/registry.json`. GitHub Pages,
not `raw.githubusercontent.com`, because Pages is not subject to the anonymous
throttle and honours `ETag`.

```json
{
  "schema": 1,
  "generated": "2026-09-05T09:00:00Z",
  "entries": [
    {
      "id": "notes",
      "kind": "app",
      "name": "Notes",
      "version": "1.2.0",
      "api": 1,
      "description": "Keeps a daily note and answers questions about it.",
      "author": "Jane Developer",
      "homepage": "https://github.com/jane/hearthscale-notes",
      "repo": "jane/hearthscale-notes",
      "license": "MIT",
      "categories": ["writing"],
      "url": "https://github.com/jane/hearthscale-notes/releases/download/1.2.0/notes-1.2.0.zip",
      "sha256": "8f3c…",
      "bytes": 184320,
      "icon": "https://apps.hearthscale.com/icons/notes.svg",
      "screenshots": ["https://apps.hearthscale.com/shots/notes-1.png"],
      "disclosures": { "network": ["api.example.com"], "pathsOutsideDataRoot": [] },
      "uses": ["sessions", "notifications"],
      "publishes": null,
      "reviewedVersion": "1.2.0",
      "published": "2026-08-20T10:00:00Z",
      "downloads": 412
    }
  ]
}
```

`kind` is `"app"` or `"plugin"`, derived by the build from `isPlugin()` so the
store's two tabs need no author input. `disclosures` and `uses` are copied from
`app.json` at review time so **the browse card can show the consent facts before
anything is downloaded** — that is Hearthscale's differentiator over every store
listed above, and it costs nothing because the fields already exist.

### 9.2 Install state machine

```
browse → chosen
  fetch(url)  → download (stream, hash while streaming)
  hash != entry.sha256                 → fail "artifact does not match the registry"
  unzip into <data>/apps/.staging/<id>-<version>/
  parseAppManifest(app.json)
    manifest.id   != entry.id          → fail "the package is not <id>"
    manifest.version != entry.version  → fail "version mismatch"
    manifest.api  >  HOST_API          → fail "needs a newer Hearthscale"
  if <data>/apps/<id> exists:          stop the app host first (Windows locks)
  rm -rf <data>/apps/<id>; rename staging → <data>/apps/<id>
  fs.watch fires → catalog entry appears as `found`
  → the existing enable card runs (unchanged)
```

Update is the same path with the old folder present; the existing
manifest-diff logic parks the app in `needs-review` when the new version widens
the consented facts. Failures always leave `.staging` and never a half-written
`<data>/apps/<id>`. Edge cases to design for: a running app on Windows holding
`backend.js` open (stop the host, retry once); a partial download (temp file,
rename on success); a zip with a wrapper directory (reject — require the folder
contents at the archive root); a zip with paths escaping the root (reject any
entry containing `..` or an absolute path); disk full (`storage.full` already
exists in the §7.7 error table).

### 9.3 Update check

One conditional GET per interval:

```
GET https://apps.hearthscale.com/registry.json
If-None-Match: "<last etag>"
→ 304, or 200 + body + ETag
for each installed app: if semver(entry.version) > semver(manifest.version) → offer
```

At start-up and every 6 hours. Never auto-install: a new version can widen
disclosures, and consent must be asked, not assumed.

### 9.4 What "verified" means

Exactly three checkable facts, and nothing implied beyond them:

1. the artifact's sha256 matches the registry entry (integrity);
2. the entry was merged into the public registry repo by a Hearthscale
   maintainer (provenance, auditable in git history);
3. a human read the source at `reviewedVersion` (review).

The badge should read **"Reviewed at 1.2.0"**, not "Safe". When
`entry.version !== entry.reviewedVersion` the badge greys out and the card says
"this update has not been reviewed". Safety is carried by the enable card, the
declared disclosures and the sandbox — never by the badge.

### 9.5 Ratings and search

Copy Obsidian: **no ratings, no reviews**. Ratings need identity, moderation and
abuse handling, i.e. a server and a person. Ship a **download counter**
(increment on install, one POST, or simply GitHub's own `download_count` from
the release API summed nightly by the registry Action), plus "recently updated"
and a hand-picked "featured" row. Search is client-side over a registry file
that will be well under a megabyte for years.

---

## Recommendation for Hearthscale

- **Ship the smallest thing that works: one `registry.json` in a public GitHub
  repo, served from GitHub Pages, listing id, version, sha256 and a GitHub
  release asset URL.** Put the version *in* the registry (Package Control),
  not behind a per-repo lookup (Obsidian) — one conditional GET then answers
  both "what exists" and "what is out of date", and the 60-requests-per-hour
  anonymous GitHub limit never applies.
- **Artifacts stay on the author's GitHub releases: one `notes-1.2.0.zip` per
  release, folder contents at the archive root.** Zed's and Raycast's
  vendor-hosted builds cost a review per version bump; Hearthscale cannot pay
  that at launch. Verify with the sha256 already produced by `hearthscale pack`;
  add `fflate` (MIT) for the unzip.
- **Install writes `<data>/apps/<id>` through a staging directory, and stops
  there.** The existing `fs.watch` and enable card do everything after. No new
  consent surface, no new state — `found` → enable is already the two-step UX
  Obsidian arrived at.
- **Submission is a PR that adds ~15 lines to `registry.json`, one app per PR,
  merged only after a human reads the source.** Copy Zed's rules verbatim: one
  extension per PR, at most three open PRs, a three-week response window, an
  accepted-licence allow-list. Copy Raycast's ergonomics later:
  `hearthscale publish` opening the PR for the author.
- **"Verified" means reviewed-at-a-version, and the badge drops when the
  installed version is newer than the reviewed one.** Show `disclosures` and
  `uses` on the browse card, before download — no other store can, and it is
  free here.
- **Add a "extra registry URLs" setting from day one** (Homebrew taps, Package
  Control channels). Entries from a non-default registry never carry the badge
  and get an extra line on the enable card. This makes the store curated without
  making the platform closed, and costs one settings field.
- **Sign the registry file with Ed25519 only if the catalogue is ever served
  from a domain Hearthscale does not fully control.** Node 22 verifies natively
  in five lines; no dependency, no key ceremony beyond one offline private key.
  Do not sign individual app artifacts — no comparable product does.

## Open questions

- **Curation: open or invite-only at launch?** Zed reviews and rejects
  (*"not all of them make the cut"*); Obsidian accepts nearly everything that
  passes policy. An invite-only launch with 5-10 first-party and hand-picked
  apps is far cheaper to run and makes "verified" mean something, but it kills
  the ecosystem story on day one.
- **Who reviews, and how long is the promised turnaround?** Review is the only
  part of this design that does not scale with a script. A stated SLA is a
  commitment to staffing.
- **Is `registry.json` the trust root, or is a signature required?** This is the
  difference between "a GitHub repo compromise changes what users install" and
  "a GitHub repo compromise plus a stolen offline key changes what users
  install". It is a risk decision, not an engineering one.
- **Do download counts get collected, and how?** Summing GitHub's
  `download_count` is passive and needs no telemetry; a client-side install ping
  is accurate but is telemetry, which the SOMEDAY.md developer policies
  explicitly forbid to *apps*. Decide whether the platform holds itself to that
  rule too.
- **Paid apps: reserve the fields now, or refuse the idea?** Package Control has
  `buy`; SOMEDAY.md names *"revenue share on paid apps"* as a north star. Adding
  a `price` field later is trivial; deciding the policy later is not.
- **What happens on removal for policy violation?** Obsidian keeps
  `community-plugins-removed.json` and a deprecation file, and installed copies
  keep working. Does Hearthscale disable an installed app it has de-listed, warn
  about it, or do nothing? A remote kill switch is a real capability with real
  trust cost.
- **Where does the registry live, under what name and domain?** `hearthscale/apps`
  plus `apps.hearthscale.com` is an assumption, and the domain and repo naming
  are the owner's call.
