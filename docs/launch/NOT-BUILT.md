# What the launch plan did not build (2026-09-09)

## Passwordless email sign-in — verification (2026-09-19)

Simon verified the centered text and digits, pasting a code into the six-slot
input, saving a name, and a subsequent login skipping the name prompt in the
local browser. Individual-digit keyboard editing, autofill, and resuming device
approval after name collection still need manual verification.

The preview database has no `account.password` column or credential accounts.
The five-per-hour email limit was reached during manual checks; database
records confirmed the refused requests and an empty mail queue. Limited sends
now return a visible 429 instead of success, equally for new and existing email
addresses. The updated message still needs browser verification.

The source review fixed proxy IP handling for persistent limits, added trusted-
origin checks and non-replaceable device approvals, and disabled approval-page
caching. The mail worker wakes on enqueue and spaces ready deliveries by 500 ms;
the resend timer stops when it expires or the code screen closes. Shared JSON
requests no longer create a page-router import cycle or hide invalid responses.
Email validation uses the same Zod rule as Better Auth. Caddy configuration
validation, workspace typecheck/lint and API/site builds passed. The production
tunnel's resolved client IP and the reviewed device approval path still need
real deployment/device verification; neither was exercised by an HTTP script.

Plan 03's email-code replacement is implemented, including the optional link,
mail queue and persistent limits, `/account` device returns, rolling browser
sessions and fresh authentication for deletion. The local preview uses a
separate `hearthscale_auth_preview` database. Its migration succeeded; a real
sign-in request was accepted by Resend and removed from the delivery queue,
without creating an account before verification. Simon confirmed delivery and
completed sign-in through the email link in the local browser. The database
then held one verified account, a 90-day session and no remaining code.
Typecheck, lint, API/UI/site/desktop builds and the Rust workspace check passed.
Formatting passed for edited files; the full repository check reports unrelated
formatting issues. Dropbox locked build output during the first build attempts;
the individual builds succeeded after retry. The preview serves
a separate copy of the site, because rebuilding the served output can
temporarily remove the account page.

Further user-flow verification is still pending: the computer-use
tool stopped because it cannot enforce browser URL policy in the available
Firefox session. In particular, verify resend invalidation, expiry and attempts,
deletion reauthentication, and app /
onboarding device linking through the real UI. Rendering in Gmail, Outlook and
Apple Mail varies by client; the supplied mailbox screenshot confirmed the
basic email layout. Fonts and gradients are not supported by every client.
No production deployment has been performed.

This is the register of everything across the thirteen build phases that was
not built, was not built as its plan wrote it, or was built and not verified on
this machine. It is kept beside the plan, one row per item, and a row is deleted
when the thing it names is fixed.

Every row cites the plan and the slice that owns it — `10 · slice 12` is
[`10-distribution-updates-performance.md`](10-distribution-updates-performance.md),
slice 12 — where the dated note carrying the whole finding is written. The
build phases are the ones in [`README.md`](README.md).

## Required SDK capability: direct model operations

**2026-09-15 — required, not built.** Plan 02,
[Direct model operations for apps](02-cloud-subscriptions-model-picker.md#direct-model-operations-for-apps),
requires model operations outside an agent/chat session, including non-chat
and media applications. The SDK operation contract, platform routing and
authorization, non-session records, and long-running job/live-stream semantics
need implementation and real-host verification. Current agent turns and the
`create_image` tool do not provide this capability.

## Required connection capability: offline LAN discovery

**2026-09-15 — incomplete.** Plan 03, **Offline discovery of nearby Servers**:
the Server and Rust client enable mDNS, but the desktop's platform dialer does
not, waits on `endpoint.online()`, and exposes no nearby-Server discovery list.
Implement and verify discovery, approval and inference between two LAN machines
with internet disconnected before advertising this in onboarding.

## Documentation release verification

**2026-09-18 — built, visual verification incomplete.** Plan 11,
**Task-led desktop, Server and developer guides**: the public tree contains
43 pages across Desktop, Server, Developers, CLI and Marketplace. Sixteen
light-mode screenshots captured from the real Windows desktop and Server
illustrate the guides, alongside the existing introductory image. Figures have
captions, alternative text and links to the full-size capture.

The shared UI build, site client and SSR builds, and prerender completed.
The client build used `--emptyOutDir false` because Dropbox held the existing
output folder. Typechecking and lint passed. Generated documentation links,
image paths and the desktop Help map resolve. The root formatting check
reports existing issues outside this documentation change.

Browser visual review, narrow layouts, dark-mode reading, interactive search,
full-size image opening and the final desktop Help rendering still need a
manual pass. Computer Use stopped because URL policy enforcement was
unsupported for the connected Windows browser. App, plugin, custom-view and
MCP examples were checked against source contracts; their complete enablement
and conversation flows still need real-UI verification. No deployment was
performed.

## The site and the web app, cleared for a redesign

**2026-09-17.** `apps/landing` — the marketing page, the nineteen documentation
pages of plan 11 and the site manifest — is deleted, and nothing of it is
reused (the favicons moved to `web/brand/`, where the icon script writes
them): the site and the web app are redesigned from a clean sheet
(`OPEN-QUESTIONS.md`, **The site and the web app are redesigned from a clean
sheet**). The redesign's front page is built (2026-09-18: rendered to HTML at
build time, with its Markdown mirror, sitemap, robots and llms files, served by
the api from `FRONTEND_DIST` with a real 404); the api's link page
(`apps/api/src/routes/link.tsx`) stays until its own redesign. Consequences
this register carries: the documentation is built again at `/docs` in the
Fumadocs shape (2026-09-18: five roots with a picker, folders, the sidebar
search, the contents line, Copy Markdown, Open menu, last-updated dates,
feedback into the `docs_feedback` table, Markdown twins, `manifest.json`),
and the Help button and the `?` links of 11-5 and 11-6 produce the slashless
`https://hearthscale.com/docs/…` URLs it answers, inside the client's own
documentation mode, which reads the site's manifest and Markdown live; the
dates need the deploy's `fetch-depth: 0` checkout and the dating step before
the image builds, neither yet run; the `docs_feedback` migration has run on
the local database only; the client answers
`hearthscale://prompt?text=…` for the Open menu, registered by packaged
builds and checked in a dev run only, never yet from an installed build;
`app.schema.json` is not served; the manifest guide names it in the source
checkout at `packages/app-sdk/app.schema.json`; `/legal/privacy` and `/legal/terms`,
which 03-7 waits on, are built (2026-09-18) and ship with the deploy. The
design-system components only the site rendered
(`ChatBubble`, `HearthAvatar` and its rig, `StatusDot`, `MenuGlyph`,
`ChevronUpGlyph`) went with it; the remote design project still shows their
cards until the next `.design-sync` upload, which needs an interactive
`/design-login`.

## Desktop onboarding verification

**2026-09-17.** Plan 12's **The pages as designed with Simon** was checked in
the Windows development UI with models present, the account linked and the
sandbox enforced; the unlinked and unfenced states were checked with the
condition forced. The conditional download page with unfinished models, its
progress through completion, a real sign-in and a real sandbox set-up through
this sequence still need a fresh-profile walkthrough. Existing platform and
packaged-build gaps below remain.

## The Marketplace, plan 13 - 2026-09-19

**2026-09-19.** Slices 13-1 to 13-7 and 13-9 to 13-13 are built and verified on
this machine against the local api and a scratch daemon: the contract's shape,
install-means-enabled and self-applying updates (a scratch app at three
versions on real GitHub releases), the catalogue and its `ETag` from Postgres,
the submission with the ownership check against GitHub, the scan (an
undisclosed host and `eval` withheld with the file and line, a minified build
listed, a replaced asset refused until GitHub's download host serves it), the
dashboard, the store components, the site's live pages with hydration and no
console error, the desktop mode with the `hearthscale://install` handoff
through a second instance, a theme installed, updated and removed, and the
documentation with its link check: the store's page under the `marketplace`
root, the publisher's pages as the `publish` folder under the Developers
root (Ash 0.3.1 and Artifacts 0.1.1 are released with listing fields and the
seed is generated from them).

**2026-09-20.** Every secret the deploy reads exists in the repository:
`GH_API_TOKEN`, `GH_VERIFY_TOKEN`, the GitHub, Google and Hugging Face OAuth
pairs, `RESEND_API_KEY` and `MAIL_TO`; the local api runs with the GitHub and
Google pairs, the mail key and the inbox. Built and verified on this machine
since: an entry's page
under its kind, `/marketplace/apps/<id>`, `/plugins/`, `/connectors/` and
`/themes/`, in the banner of its own picture's colours, with the fact strip,
the screenshots (ten per release; Ash 0.3.2 carries ten), the install dialog
with its switches, the glass "Installed" press into the entry's settings, and
a 404 page for an address that names no entry; the version history from the
passed scans (`GET /api/market/:id/versions`); `hearthscale publish`, which
released the scratch app's 0.1.4; the About and Contact pages; a Markdown twin
for every store page and for the site's pages, given at the address itself to
a reader that ranks Markdown first, with the `Link` header, JSON-LD, the
store's lines in `llms.txt` and the two public routes in `/openapi.json`; and
the mail on a withheld release, which Resend reports sent for the scratch
app's refused 0.1.5. What this section carries:

| What                                               | Slice         | Why                                                                                                                                                                                                                                                    | What resolves it                                        |
| -------------------------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------- |
| The live api's environment                         | 13 · slice 6  | `GH_API_TOKEN` and `GH_VERIFY_TOKEN` are in the production secrets; the deploy that carries migrations `0014_market` to `0017_email_codes` has not been dispatched, so the live site is the one before the redesign and the live catalogue is the seed | Simon dispatches the deploy                             |
| A replaced release asset lists late                | 13 · slice 6  | GitHub's download host serves the old bytes for minutes after an asset is replaced; the scan refuses the mismatch and the listing keeps the bytes a machine would get                                                                                  | Nothing; the next poll lists it once the host serves it |
| The theme check at start and every six hours       | 13 · slice 12 | Neither run was watched installing; the call it makes is the one the store's Update exercised, and the catalogue matched the folder when the client last started                                                                                       | A restart with a theme behind the catalogue             |
| The `hearthscale://` handoff on an installed build | 13 · slice 11 | Verified through a second dev instance; the registered scheme on an installed build was not exercised                                                                                                                                                  | Simon on an installed build                             |

## 1. Blocked slices, never built

| Item                                                            | Plan / slice                                                  | Why                                                                                                                                                                                                                                                                                                                                        | What fixing it takes                                                                                                                                                                                                                                 |
| --------------------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Windows signing                                                 | 10 · slice 7                                                  | There is no Azure Trusted Signing account, so nothing signs the two installer binaries, the client's package or the Server bundle; the Windows leg publishes them unsigned, and SmartScreen warns on every one                                                                                                                             | Simon buys the account ($9.99/month); then `win.azureSignOptions`, `win.publisherName`, the `afterPack` pass over `resources\bin\` and `resources\inference\engines\`, Tauri's signing of both bundles, and the TrustedSigning step in `release.yml` |
| The elevated Windows sandbox step, and the quiet tier with it   | 10 · slice 7 (README, "What is blocked on the outside world") | An unsigned installer cannot elevate, so the quiet permission tier is struck from launch in writing                                                                                                                                                                                                                                        | Slice 7                                                                                                                                                                                                                                              |
| The macOS leg of the release                                    | 10 · slice 11                                                 | The leg is out of `release.yml` (its last form is at commit c9ee158): the Server bundle signed and notarised on a runner, and the client's `afterPack` pass, which did not find the identity in a keychain, now signs through electron-builder's; the download page names macOS as not released, and the download button leads a Mac there | The leg returns to the matrix and the release assembly from that commit, and one run goes green                                                                                                                                                      |
| The one-line installs the download page shows                   | none (the download page, 2026-09-18)                          | `/download` prints `curl -fsSL https://hearthscale.com/install-hearthp.sh \| sh`, `install-hearthd.sh`, and the two `irm … \| iex` lines for Windows, greyed as coming soon, so the page states the shape before the scripts exist; the api serves none of the four addresses, and no headless install of hearthp or hearthd is designed   | The four scripts, written and served by the api under those addresses, over a headless install the plans have yet to decide                                                                                                                          |
| The device authorization grant                                  | 07 · slice 5                                                  | No connector GitHub App exists, so `startLogin` stops with "the device authorization grant is not built"                                                                                                                                                                                                                                   | Simon registers the App with the device flow enabled and the repository, issue and pull-request permissions; then `startDeviceLogin`, the poller, `POST /connector/:id/login/device`, the code card and the CLI's copy                               |
| GitHub as the first registry connector                          | 07 · slice 12                                                 | It needs slice 5's App; the seed's GitHub row carries `"<the Hearthscale GitHub App client id>"` as its `clientId`                                                                                                                                                                                                                         | Slice 5, then the real client id and scope in `bundled/registry.json` and the Marketplace's connector install                                                                                                                                        |
| The registry repository, the crawler and the compiled catalogue | 07 · slice 8                                                  | Superseded 2026-09-19: plan 13 serves the catalogue from the api and builds no repository, crawler or Pages host                                                                                                                                                                                                                           | Nothing                                                                                                                                                                                                                                              |
| The publishing page and the developer policies                  | 07 · slice 13                                                 | Superseded 2026-09-19: plan 13 built `/account/publishing` on the site and the policies under `/docs/developers/publish/`                                                                                                                                                                                                                  | Nothing                                                                                                                                                                                                                                              |

## 2. Built differently from the plan

| Item                                                                                                                   | Plan / slice                              | Why                                                                                                                                                                                                                    | What fixing it takes                                                                           |
| ---------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `nodeLinker: hoisted` is in `pnpm-workspace.yaml`, not a root `.npmrc`                                                 | 10 · slice 4                              | pnpm 11 reads the setting from the workspace file and ignores a root `.npmrc`                                                                                                                                          | Nothing; the plan's file would have changed nothing                                            |
| The macOS signing pass runs on `afterPack`, not `afterSign`                                                            | 10 · slice 11                             | electron-builder 26 notarises inside its signing step, so a binary signed from `afterSign` lands after the ticket is issued and breaks the bundle's seal                                                               | Nothing                                                                                        |
| The signing hook is `apps/desktop/scripts/after-pack.mjs`                                                              | 10 · slice 11                             | electron-builder refuses a hook path outside the root it resolves, which is `apps/desktop`, so it cannot sit beside the release tools                                                                                  | Nothing                                                                                        |
| Hearthscale Server installs to `%LOCALAPPDATA%\Hearthscale Server\`                                                    | 10 · slice 13                             | Tauri's NSIS `installMode: currentUser` writes `$LOCALAPPDATA\<productName>`, not the `%LOCALAPPDATA%\Programs\…` electron-builder uses; the executable keeps the crate name `hearthscale-server.exe`                  | Nothing, unless one install root for both downloads is wanted                                  |
| The Linux data root is `~/.local/share/hearthscale`, lowercase                                                         | 01 · slice 14                             | `paths.ts` and the desktop's Linux platform already wrote the lowercase name, and one root per platform beats the capital                                                                                              | Nothing                                                                                        |
| `/docs/install` carries no `ln -s` line for Linux                                                                      | 10 · slice 12                             | An AppImage mounts at a fresh `/tmp/.mount_Hearth<random>` per run, readable only by the user who started it, so a link into it dies with the process                                                                  | A decision on what puts `hearthscale` on a Linux PATH, and the wrapper or package that does it |
| `secret-store-unavailable` is written and unreachable on Linux                                                         | 03 · slice 3, 10 · slice 12               | `@napi-rs/keyring` falls back to the kernel keyutils store when no Secret Service answers, so stopping that daemon produces no such answer                                                                             | Simon's by-hand pass on a desktop that runs gnome-keyring, where stopping it is a real state   |
| `electron` is pinned to `43.4.0`, not `^43.4.0`                                                                        | 10 · slice 12                             | electron-builder reads the version from `apps/desktop/node_modules/electron`, which the hoisted linker does not create, and stops on a range; no matrix leg builds without the pin                                     | Nothing                                                                                        |
| A connector on Windows runs unfenced, as an ordinary child process                                                     | 05 · slice 6, 07 (`canFenceConnectors`)   | The sandbox account cannot execute a command binary outside its working tree, so `canFenceConnectors()` is false on Windows and true on macOS and Linux                                                                | A Windows fence that can execute an arbitrary command binary                                   |
| The shared onboarding cards are extractions                                                                            | 12 · slice 2 (note Four)                  | `SandboxCard` and `EnableCard` are lifted out of the Permissions page and the app page, and `Marketplace.tsx` exports `OFFLINE_LINE`, rather than the flow drawing copies                                              | Nothing                                                                                        |
| `catalog.json` carries `tiers`, a map, in place of `tier`                                                              | 01 · slice 13                             | The tier is a fact about the machine, surveyed at every start; a constant in the release file would be a second answer                                                                                                 | Nothing                                                                                        |
| `GET` joined `PUT` on `/local/models/{publisher}/{model}/defaults`, and a refused setting answers `invalid_config` 400 | 01 · slice 6                              | D7's table names neither, and a gear cannot start from what is set without reading it                                                                                                                                  | Nothing                                                                                        |
| `instance` gained `gpuOffload`, and `flashAttention` became optional beside it                                         | 01 · slice 6                              | The constant `false` the row used to print was an invented default                                                                                                                                                     | Nothing                                                                                        |
| The dashboard needed five things no table names                                                                        | 01 · slice 7                              | A pin route, `GET /local/host`'s `modelsDir`, `instance.idleSeconds`, `/local/settings.jit` alone, and the shell's first Tauri capability file, `capabilities/dashboard.json`; `packages/ui` also gained `ShellToggle` | Nothing                                                                                        |
| The Subscriptions row carries a **Context window** field                                                               | 02 · slice 7                              | The page design left it out, and without it every Codex card states no window and is never offered                                                                                                                     | Nothing                                                                                        |
| A Codex card states `vision: false` outright                                                                           | 02 · slice 7                              | The adapter maps a model view onto text input items only, so a card claiming to read images would be handed parts it cannot send                                                                                       | Nothing                                                                                        |
| The Codex system prompt is the thread's `baseInstructions`                                                             | 02 · slice 8                              | As `developerInstructions` it sat under the vendor's own coding-agent prompt and the model answered out of that prompt instead of using its tools; this corrects the note beside slice 7                               | Nothing                                                                                        |
| `POST /provider` mints the id, and the body carries none                                                               | 02 · slice 5                              | The id names the keychain account and every card the record serves, so a client cannot choose it                                                                                                                       | Nothing                                                                                        |
| The approval page renders through a new `@hearthscale/ui/server` entry                                                 | 03 · slice 2b                             | The barrel reaches `Terminal`, whose `@xterm/*` bundles publish no ESM named exports, and the render must use the design system's own React                                                                            | Nothing                                                                                        |
| The account menu is a desktop file, not a `packages/ui` component                                                      | 03 · slice 5                              | Its vocabulary is already the design system's, so canon rule 13 is kept by composition                                                                                                                                 | Nothing                                                                                        |
| The quiet tier denies only the working tree and the other apps' data                                                   | 05 · slice 2                              | On Windows a per-exec write deny stamps an inheritable ACE over every file beneath an approved folder's parent, which pushed every quiet run past the 10 s wall                                                        | Nothing; the widening is what the Deferred sandbox-approval entry describes                    |
| `withheld` reached `GET /session/:id/harness` in 04-8, not 04-6                                                        | 04 · slice 6                              | Nothing declared `minParams` until slice 8, and an always-empty list is a stub                                                                                                                                         | Nothing                                                                                        |
| The seed catalogue shipped two rows, then three                                                                        | 07 · slice 3, 07 · slice 11, 04 · slice 9 | Ash's artifacts plugin had no release when the catalogue landed                                                                                                                                                        | Nothing                                                                                        |
| `THIRD-PARTY-NOTICES.md` moved to the repository root                                                                  | 06 · slice 1, 10 · slice 4                | Slice 4 wrote the table under `apps/desktop/resources`; slice 1 moved it and added the verbatim notices, with `extraResources.from` pointing at `../../`                                                               | Nothing                                                                                        |
| The AppImage carries its own `artifactName`, against slice 10's note                                                   | 10 · slice 12                             | The AppImage target's default name holds no architecture                                                                                                                                                               | Nothing                                                                                        |
| The Server bundle's resources are staged inside the crate                                                              | 10 · slice 13                             | Tauri resolves `bundle.resources` against the folder holding `tauri.conf.json`, and the Cargo target directory is outside the checkout; `apps/inference/shell/bundle/` is 207 MB, gitignored and Dropbox-ignored       | Nothing                                                                                        |
| Cupertino could not be ported through the `hs-*` API alone                                                             | 09 · slice 10                             | Six things the API could not supply; `hs-mask` was added, and the toggle and the confirm box are pinned by `hs.guard` and out of a theme's reach                                                                       | A decision on how far a theme may reach into the approval surfaces                             |
| 04-6's 6,000- and 1,000-token windows were not produced as written                                                     | 04 · slice 6                              | 01-6 exposes the per-model window and is a later phase, so the same three cases ran on the cards this machine carries                                                                                                  | Nothing                                                                                        |
| `TurnMark`'s colour fix is visible only in `.design-sync`                                                              | 09 · slice 3                              | Nothing in the desktop renders the component; the transcript's rail draws its own marks                                                                                                                                | Nothing until a surface adopts it                                                              |
| The download glyph is the line icon                                                                                    | 07 · slice 7                              | `DownloadGlyph` is Remix Icon's `download-2-line`, not `download-fill`, everywhere the ui is used: the Marketplace, Settings, and the site's download rows                                                             | Simon chose the line glyph for every download in Hearthscale on 2026-09-18                     |

## 3. Built but not verified on this machine

**Paper Shaders, 2026-09-15:** Plan 09, **Paper Shaders for imagery and
backgrounds**. The onboarding animation and Next/Back navigation were verified
in Electron. The live OS reduced-motion setting still needs a manual check;
website shader rendering needs verification when its first placement is added.

| Item                                                                                                                                                                                              | Plan / slice                         | Why                                                                                                                                                                                                                                                                           | What fixing it takes                                                                           |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Ollama                                                                                                                                                                                            | 02 · slice 4                         | Ollama is not installed; `/api/version`, `/api/tags`, `/api/ps` and `/api/show` never ran against it, so the kind is built from the plan and the research alone                                                                                                               | Simon installs Ollama with a model                                                             |
| A real cloud key                                                                                                                                                                                  | 02 · slice 6                         | No cloud account exists here; this machine's own engine behind a bearer token stood in, so one vendor's dialect of error body is all that is untested                                                                                                                         | Needs an account: one working API key                                                          |
| LM Studio's Require Authentication                                                                                                                                                                | 02 · slice 4                         | 0.4.21 exposes the switch in neither `lms server start` nor its config file, so a scratch proxy demanding a bearer stood in                                                                                                                                                   | Simon turns the switch on in LM Studio's window                                                |
| The composer ring's measured-window rule                                                                                                                                                          | 02 · slice 2, slice 4's note         | The rule is unbuilt: the ring draws from `ModelCard.contextTokens` alone and no turn's `usage.promptTokens` is written back onto the card                                                                                                                                     | Build the rule and the card correction in plan 02                                              |
| The Linux chat turn and the survey's `compatible` verdict                                                                                                                                         | 01 · slice 14                        | WSL2 offers no Vulkan device, so the router refuses `engine_failed` and the table cannot be read                                                                                                                                                                              | Simon on a real Linux box with a GPU that answers Vulkan                                       |
| The AppArmor trap                                                                                                                                                                                 | 10 · slice 12, 05 · slice 4          | The WSL2 kernel enables no AppArmor and carries no `kernel.apparmor_restrict_unprivileged_userns` sysctl; `apparmor_parser -Q` accepting the profile stood in                                                                                                                 | Simon on a real Linux box                                                                      |
| The gated Hugging Face pull                                                                                                                                                                       | 01 · slice 5                         | No gated repository was pulled; the token rides every request either way                                                                                                                                                                                                      | Simon pulls a gated model with a token                                                         |
| The DesignSync upload                                                                                                                                                                             | 09 · slice 13                        | The tool needs `/design-login` from an interactive session, so the bundle stands at `C:/Users/Bebob/hearthscale-ds-bundle` and the design project still shows the previous sync                                                                                               | An interactive session that can sign in                                                        |
| The WebView2-absent installer path                                                                                                                                                                | 10 · slice 6                         | WebView2 is installed here, so Microsoft's `/silent /install` of the bootstrapper is built and unexercised                                                                                                                                                                    | A Windows 10 image without WebView2                                                            |
| A Windows machine without the VC++ redistributable                                                                                                                                                | 10 · slice 6                         | The `+crt-static` proof is the bootstrapper's import table, not a machine                                                                                                                                                                                                     | A second Windows machine                                                                       |
| The fenced `bash` call and the terminal, in an installed build                                                                                                                                    | 10 · slices 4 and 12                 | An installed build has no chat app: a dev link is ignored by a non-dev daemon, so there is no session and no panel column                                                                                                                                                     | An app installed from the Marketplace on an installed build                                    |
| The Marketplace's offline line on screen                                                                                                                                                          | 12 · slice 2 (C6)                    | No elevated shell was available to cut the network; since 2026-09-19 `HEARTHSCALE_MARKET_URL` points a daemon at any catalogue                                                                                                                                                | An elevated shell, or an unreachable address in `HEARTHSCALE_MARKET_URL`                       |
| The decline-sandbox-in-installer case                                                                                                                                                             | 12 · slice 2                         | The sandbox account already exists on this machine                                                                                                                                                                                                                            | A machine with no sandbox account                                                              |
| Everything macOS at runtime                                                                                                                                                                       | 01 · slice 14, 10 · slices 10 and 11 | No Mac is in the room: Gatekeeper, Metal, the data root under `~/Library/Application Support`, the keychain token, `codesign`, `spctl`, the DMG's tree and `spawn-helper`'s mode are all unread                                                                               | Simon on the Mac, after the release run                                                        |
| Which engine copy the macOS daemon reads                                                                                                                                                          | 10 · slice 13, 01 · slice 14         | `bundle_root()`'s `Contents/Resources` branch decides whether the Server bundle's nested copy is 61 MB of duplication or the one that works, and it is unrun on either side                                                                                                   | Simon on the Mac                                                                               |
| The macOS leg's runner-side checks                                                                                                                                                                | 10 · slices 10, 11                   | The Windows and Linux legs ran green on `v0.1.0`; the macOS leg is out of the workflow, and its bundle, signature and DMG checks have never passed on a runner                                                                                                                | The leg's return, plan 10 slice 11                                                             |
| The iroh dialer's crash                                                                                                                                                                           | 02 · slice 2, 01 · slice 5           | The desktop died with an access violation twice when a remote engine went away — once on a refused dial, once on a killed engine — and a controlled redial did not reproduce it; the dialer hosts `@number0/iroh` in a worker thread, so a crash there is the whole process's | Move the dialer into a child process, or prove the native module survives a dropped connection |
| The Windows Firewall dialog                                                                                                                                                                       | 10 · slice 5                         | Every rebuilt `Hearthscale.exe` raises it; it runs elevated, so an unelevated session cannot answer it, and it blocks nothing                                                                                                                                                 | Simon answers it once on a signed build                                                        |
| `409 terminal.bound`                                                                                                                                                                              | 06 · slice 6                         | It needs a second surface attached to one terminal                                                                                                                                                                                                                            | A second paired surface                                                                        |
| A packaged build with `node-pty` unpacked, on macOS                                                                                                                                               | 06 · slice 6                         | The macOS prebuild was read, not run                                                                                                                                                                                                                                          | Simon on the Mac                                                                               |
| The `403 insufficient_scope` path                                                                                                                                                                 | 07 · slice 2                         | No server this slice can reach issues a token, so no call can be refused for scope                                                                                                                                                                                            | A connector that signs in                                                                      |
| Dynamic client registration against a real server                                                                                                                                                 | 07 · slice 2 and its Deferred table  | No public MCP server advertising `registration_endpoint` has been identified; the path ships unexercised and is not claimed to work                                                                                                                                           | A server that advertises one                                                                   |
| The device grant, a sign-in carrying an entry's scope, the `storage.full` and decompression-bomb arms, the EBUSY retry, a `session: 'new'` deferral, and "kept row installs first" for Ash itself | 07 · slices 4, 6, 10, 11             | Each needs an artefact or a state this machine did not reach during phase 8                                                                                                                                                                                                   | Slice 5's App for the first; the rest are one pass each                                        |
| The hosted-row and runtime-row arms of `minParams`                                                                                                                                                | 04 · slice 8                         | No card here carries `location: 'cloud'`, and the one local card with no `params` is the image model, refused for its kind before the harness sees it                                                                                                                         | A cloud card, or a runtime row with no count                                                   |
| The picker's search over more than twelve rows                                                                                                                                                    | 02 · slice 3                         | Two cards exist on this machine                                                                                                                                                                                                                                               | More cards                                                                                     |
| `app/disabled` pruning of a `new:<app>` panel record, and the empty "No repository here yet" state                                                                                                | 06 · slices 8 and 4                  | The user's own repository grant always offers a repository                                                                                                                                                                                                                    | One pass on a root with no repository grant                                                    |
| The 10 % update throttle over a real network                                                                                                                                                      | 10 · slice 5                         | A loopback feed delivers 173 MB in a second; a rate-capped copy stood in                                                                                                                                                                                                      | The first release, over the internet                                                           |
| The macOS and Linux token file paths                                                                                                                                                              | phase 2                              | Not read on either platform                                                                                                                                                                                                                                                   | Simon on the Mac and on a real Linux box                                                       |
| iroh peer administration refused by observation                                                                                                                                                   | phase 2                              | The iroh router simply carries no `/local/*` routes, so the refusal was read from the code                                                                                                                                                                                    | A second machine                                                                               |
| Cross-machine verification of the remote engine                                                                                                                                                   | 03 · slice 6 and its Deferred table  | Slice 6 verifies the whole path by dialling this machine's own `hearthd`; NAT traversal and relay behaviour are not exercised                                                                                                                                                 | A second machine or a GPU box (`hs-verify/slice6/DEFERRED.md`)                                 |
| The Tauri tray's own labels on screen                                                                                                                                                             | 10 · slice 4                         | The labels were read from the source, not from the tray                                                                                                                                                                                                                       | One pass on an installed build                                                                 |
| The Linux tier                                                                                                                                                                                    | 01 · slice 13                        | The tier a real Linux machine's memory earns was not measured                                                                                                                                                                                                                 | Simon on a real Linux box                                                                      |

## 4. Known defects left in the tree

| Item                                                                    | Plan / slice                             | Why                                                                                                                                                                                                                                | What fixing it takes                                                                            |
| ----------------------------------------------------------------------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| An empty update feed prints GitHub's whole 404 in the Updates row       | 10 · slice 5, noted beside 10 · slice 12 | `reason(e)` in `apps/desktop/src/main/updates.ts:151` returns the error's whole message — the body, every response header and the cookies — and the row draws it                                                                   | One classification of the 404 in `updates.ts`                                                   |
| The runner's death is not observed                                      | 01 · slice 11                            | `router.rs` calls `try_wait` only during startup, so a `llama-server` that exits later leaves every model recorded as loaded, the sweeper failing every 15 s and every turn erring until the Server app is restarted               | Supervision of the runner child: drop its models, spawn again on the next load, and say so once |
| The engine client's first request has no deadline                       | 10 · slice 4, owned by plan 02's client  | `EngineCatalogue.connect()` opens `/control/events` with an abort controller that carries no timeout, so a program holding 7283 without speaking HTTP hangs the platform's boot before the port probe is reached                   | A deadline on the first request                                                                 |
| No per-turn cap on tool rounds                                          | 04 · slice 8                             | `packages/agent/src/loop.ts:106` is `for (;;)`; on a depth-refused `delegate` the 4B card repeated the same refused call about 430 times until the turn erred                                                                      | A round cap, and the words the turn ends with                                                   |
| `hearthd`'s `unlink` swallows a failed revoke                           | 03 · slice 4                             | `link.rs:164` discards the result of the `DELETE` and forgets the token anyway, which is not rule F for the platform's own unlink                                                                                                  | The failure reported on the dashboard's Account card                                            |
| The app page's two destructive buttons act with no confirm              | 08 (build-order preamble)                | "Delete every session of this app" and "Revoke every permission of this app" call straight through in `settings/pages/App.tsx:287,548`; one press once deleted 65 sessions                                                         | The confirm the preamble asks the page's reshaping slice for                                    |
| The Artifact panel does not know which window it draws in               | 04 · slice 9                             | The plugin holds one record per providing app, so a panel placed into two windows shows the same last artifact in both                                                                                                             | A per-window record, or a panel that names its host                                             |
| A downloading model resolves as an app's pick                           | 08 · slice 8, owned by plan 02           | A row the engine reports as `downloading` is in neither the registry's `absent` nor its `unusable` set, so the offer row leaves the page before the bytes are on disk                                                              | One set in `inference.ts`'s `take`                                                              |
| The first turn after a platform start can be refused                    | phase 8, owned by plan 02's resolver     | The turn is refused "Nothing on this machine does" before the `hearthd` provider probe finishes; the retry works                                                                                                                   | The resolver waits for the first probe                                                          |
| The Panels section's switch is a bare `Toggle`                          | 06 · slice 9                             | The Connectors rows use `ToggleRow`, and the two look different when off                                                                                                                                                           | One component                                                                                   |
| A Linux machine with no Vulkan device has no text engine at all         | 01 · slice 14                            | The Linux engine table carries no CPU row                                                                                                                                                                                          | A CPU row in the table, or a stated requirement                                                 |
| On Linux without a Secret Service the token is session-scoped           | 03 · slice 3, 10 · slice 12              | The keyutils store lives in the login session, so an account linked in one login is unlinked at the next and no second shell can read the token — `hearthscale doctor` from another terminal answers "no running daemon was found" | A desktop that runs gnome-keyring, or a store that outlives the session                         |
| A packaged Linux client run from an extracted tree cannot update itself | 10 · slice 12                            | `AppImageUpdater.isUpdaterActive()` answers false and `checkForUpdates()` resolves to null; the null is now named on screen, and the copy still cannot update                                                                      | Nothing; the sentence is the answer                                                             |
| The registry the product reads is `hearthscale.com/api/market`          | 13 · slice 3                             | `REGISTRY_URL` in `market.ts` names the live api, which lists the seed's rows only after the deploy that carries plan 13; the seed's GitHub row still carries a placeholder `clientId`                                             | The deploy, and slice 07-5 for the client id                                                    |
| `cargo tauri build` rewrites `apps/inference/shell/Cargo.toml`          | 10 · slice 13                            | The bundler pins the `tauri-build` line in place, so the file must be reverted before a commit                                                                                                                                     | Nothing in the tree; it is a step in the release run                                            |
| A packaged 0.1.1 client over a newer data root drew an error box        | 10 · slice 6                             | "The Hearthscale platform could not start. this.created is not iterable", from the 2026-09-07 package against a data root this branch has written since; the cause was not traced                                                  | One reproduction on a current package                                                           |

## 5. Deliberately deferred

These are not defects. Each plan's `## Deferred` table holds its own rows with
their triggers, and [`../SOMEDAY.md`](../SOMEDAY.md) holds the rest; both are the
source, and this section is the index into them.

| Plan                           | What it defers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Where the trigger is                                                                             |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| 01 inference engine            | Voice dictation and its engine; MLX on Apple silicon; macOS x64 and Linux arm64; speculative decoding and RoPE overrides; video generation; speech output and hands-free conversation; several loaded instances of one model; embeddings and `POST /v1/embeddings`; a Hearthscale cloud row on the enable card; a datacenter engine; `model.yaml` adoption; per-app load settings; Parakeet; a global voice keyboard; serving the engine on the local network (never)                                                                                                                                | [`01-inference-engine.md`](01-inference-engine.md) `## Deferred`                                 |
| 02 cloud and the picker        | The Claude subscription as a provider; a first-party cloud endpoint; per-model options; refreshing the model table from a URL; several accounts per subscription provider; non-chat model kinds beyond image; Anthropic as a plain API key; load settings for another vendor's runtime; the router as an app                                                                                                                                                                                                                                                                                         | [`02-cloud-subscriptions-model-picker.md`](02-cloud-subscriptions-model-picker.md) `## Deferred` |
| 03 account and pairing         | Apple sign-in; paid plans and billing; signed directory reads; linked-device expiry and pruning; `hearthd`'s secrets in the OS keychain; our own iroh relays and DNS origin; pairing a second desktop as a remote surface; the directory offering a ticket; `GET /surface/pair` and the surface list; an operator console; cross-machine verification of the remote engine; persisting a link in flight across a restart; an account avatar or page                                                                                                                                                  | [`03-account-and-pairing.md`](03-account-and-pairing.md) `## Deferred`                           |
| 04 Ash and the harness         | An artifact calling the model; `render_chart` as a validated tool; a named harness-level enum; a smaller tool set for a cloud model; `@` outside the workspace and on folders; built-in slash commands; permanent nesting of child sessions; a control over the artifact budget; `ctx.files.read`; removing the `packages/harness` and `packages/protocol` leftovers                                                                                                                                                                                                                                 | [`04-ash-agent-harness.md`](04-ash-agent-harness.md) `## Deferred`                               |
| 05 permissions                 | A per-session permission level; durable grants for sandbox path approvals; a wider judge rule table; a per-tool "always allow"; a better browser-profile measurement than `httpOnly`; thumbnails in a listing; a level shown per turn                                                                                                                                                                                                                                                                                                                                                                | [`05-permissions-and-approvals.md`](05-permissions-and-approvals.md) `## Deferred`               |
| 06 workspace surfaces          | Syntax highlighting in the diff; split view and word-level highlighting; a code editor in the panel; diffing outside git and inline per-call diffs; any pull-request surface; terminal splits and labels; a terminal surviving a platform restart; a workspace file index; an app feeding the core diff panel; `contributes.settings`; sandboxing the terminal; two surfaces on one terminal; a surface listing running terminals                                                                                                                                                                    | [`06-coding-and-workspace-surfaces.md`](06-coding-and-workspace-surfaces.md) `## Deferred`       |
| 07 plugins and the marketplace | Slack as a shipped default; a hosted model row on the enable card; the Client ID Metadata Document; a bundled stdio MCP server; extra registry URLs; signing the registry file; download counts; ratings; paid apps; a remote kill switch; `find_tools` deferred loading; a connector directory from the MCP registry; non-time triggers; authoring a schedule in settings (never); a progress bar in `packages/ui`; dynamic client registration verified; a code scan and an OSV check; a review queue; namespacing an app id; a crawler over a GitHub topic (never)                                | [`07-plugins-connectors-marketplace.md`](07-plugins-connectors-marketplace.md) `## Deferred`     |
| 08 settings and polish         | Chip metrics in `em`; `@file` tagging inside the prompt text; dragging a file onto the composer; pasting a picture; a draft surviving a restart; the duplicated sidebar widths; lifting the 2 s connector poll; the General page's two `comingSoon` rows; group labels in the collapsed rail; a picture for an attachment on Linux; splitting the `plugin` and `app` role marks; an account surface in the client; offering a hosted model where the machine can run none                                                                                                                            | [`08-settings-and-ui-polish.md`](08-settings-and-ui-polish.md) `## Deferred`                     |
| 09 design system and themes    | Theme-declared settings; a snippets folder and its layer; a theme gallery; a theme's CSS reaching an app realm; an app supplying a transcript mark as a drawing; `preview.png` gallery images; merging the `.hs-app` and `.hs-shell` vocabularies; icon size and stroke tokens; contrast and density controls; interface size as a token scale; an in-app theme editor (never); restyling the landing through a theme                                                                                                                                                                                | [`09-design-system-themes-appearance.md`](09-design-system-themes-appearance.md) `## Deferred`   |
| 10 distribution and updates    | A Nightly channel; the headless install and `hearthscale update`; splitting `hearthp` into its own process; the iroh accept listener and paired remote surfaces; macOS x64 and Linux arm64; `deb`, `rpm`, `flatpak` and `snap`; evicting an idle app-host fork; an in-app updater for Hearthscale Server; release notes in the app; staged rollouts; the installer as a repair path; a resource panel; React Compiler, transcript virtualisation and `content-visibility`; realms at `sandbox: true`; the browser panel on `WebContentsView`; discarding idle browser tabs; a crash reporter (never) | [`10-distribution-updates-performance.md`](10-distribution-updates-performance.md) `## Deferred` |
| 11 documentation               | The site's copy pass; a help popover and `help.open`; an offline copy; an in-app markdown viewer; a `?` on `connectors`/`install`; a `?` on a section heading; documentation versioning; a second language; a public documentation repository; recordings; a "Report a problem" route; a roadmap page; analytics (never)                                                                                                                                                                                                                                                                             | [`11-documentation.md`](11-documentation.md) `## Deferred`                                       |
| 12 onboarding                  | A product tour; a downloader `.app` on macOS; importing non-credential data from another AI app; restoring a profile from another machine; any measurement of the flow (never); a per-app first-run flow                                                                                                                                                                                                                                                                                                                                                                                             | [`12-onboarding.md`](12-onboarding.md) `## Deferred`                                             |

Built ahead of their triggers, so no longer deferred: plan 07's
`hearthscale publish` and per-entry version history (2026-09-19), and plan
11's documentation search, "Copy Markdown" button, Markdown twins outside
`/docs/` and legal copy under `/legal/` (2026-09-18 and 2026-09-19). Each
plan's own table still names them with the trigger it set.

And the ideas kept in [`../SOMEDAY.md`](../SOMEDAY.md), one line each:

| Item                                                                                     | Trigger                                                                          |
| ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| A shared secrets vault, and `fill(field, secretRef)` in the browser                      | The second app that asks for a key another app already holds                     |
| An automatic approval classifier                                                         | A local model small enough to run beside the chat model and good enough to trust |
| Cookie import from other browsers                                                        | A supported, documented export from the user's main browser                      |
| Deep links (`hearthscale://`)                                                            | A second emitter outside the client                                              |
| File watchers and webhooks as trigger types                                              | An app that needs one                                                            |
| Deferred tool loading (`find_tools`)                                                     | A curated local model that searches tools well                                   |
| Storage reclamation                                                                      | A measured corpus of one year                                                    |
| Backup, export and delete-everything                                                     | The first install by someone outside the project                                 |
| Sandbox memory and CPU limits                                                            | An app that misbehaves                                                           |
| Office document readers, OCR, a script runtime for documents, programmatic tool calling  | Measured out of earlier plans; no trigger named                                  |
| The inward MCP tier                                                                      | The first app whose author cannot write TypeScript                               |
| Apps callable over MCP — the inbound server                                              | The store, and a stability decision                                              |
| Feedback through the agent                                                               | The server, the public list, the deep link and a moderation answer               |
| WebMCP in the in-app browser                                                             | The standard leaving the flag stage in stable Chromium                           |
| Obsidian-level themes                                                                    | The app contract shipping; largely delivered by plan 09                          |
| Avatar presets and colourways as theme content                                           | No trigger named                                                                 |
| Compute sharing across people                                                            | A disclosure answer, which is not chosen                                         |
| Enterprise and a multi-user edition                                                      | A redesign, not a feature                                                        |
| Further first-party apps                                                                 | Examples, not commitments                                                        |
| A first-party cloud model offering                                                       | Pricing, and an account that can mint a key                                      |
| Importing non-credential data from other AI apps                                         | Legal and unplanned; credentials are never imported                              |
| The store                                                                                | The platform ambition leaving the internal list                                  |
| The landing site's outstanding work                                                      | The landing's design pass                                                        |
| A native phone client                                                                    | The platform having something worth controlling from a phone                     |
| Datacenter engines, MLX, a 1–4B thin-laptop tier, tunnelling existing runtimes           | The inference project resuming                                                   |
| CI for build, packaging and signing; the family installer's design pass; payload hosting | Release engineering, when the purchases land                                     |

## Cupertino verification and marketplace - 2026-09-10

| Item                           | Owning plan                                    | Remaining work                                                                                                                                                                                 |
| ------------------------------ | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cupertino beyond Windows       | 09, Installable Cupertino and complete styling | Inspect native macOS/Linux rendering, fonts and material behaviour                                                                                                                             |
| Extended theme UI verification | 09, Implementation and verification            | Exercise a long conversation with live tool cards and large sidebar/file-tree lists under multiple densities; the Windows pass covered core surfaces, live row resizing and the Artifact realm |

## PR 23 verification - 2026-09-10

| Item                                                                                          | Plan / slice                                                                      | Why                                                                                                                         | What fixing it takes                                                                                                                                                       |
| --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Settings cards, unified switch, vendor marks and Explore after integration with theme styling | 09 / Settings cards, unified switch and vendor marks; 01 / Explore request states | Native Windows dark-mode settings and Explore list/menu layout inspected on 2026-09-10; detailed checks are recorded below. | Check light mode and an installed theme; exercise Server sorting, searching, pasted repository links, cards, a completed download and a gated-repository token round trip. |

## Hidden Server ownership verification - 2026-09-10

Plan 10's **A hidden Server belongs to the desktop process that launched it**
was verified for tray Quit on the installed Windows build: Simon selected
Quit, the desktop logged a completed drain and engine stop, the inference log
recorded shutdown, and no desktop, Server or engine process remained.

Still unverified: ending the desktop through Task Manager and attaching to an
independently started Server. Confirm the owned Server and engines exit after
the desktop is killed and the independent Server survives a desktop Quit.
Repeat these flows on macOS and Linux. Windows Computer Use cannot connect to
its native pipe in this session.

## Settings card layout verification - 2026-09-10

Plan 08, **Settings card layout**: Windows Computer Use inspected the rebuilt
desktop's General, Providers, Permissions, Ash and Browser plugin pages in
dark mode. The settings column matches the chat composer; provider actions,
expanded and empty permission groups, Archive and panel descriptions use the
shared card insets. The rebuilt native Server's My models, Loaded and Runtime
pages were inspected in dark mode as well.
The inline Access and Keybindings searches, Appearance folder actions, and
installed Ash Marketplace detail without an Install summary were also checked
in the rebuilt desktop window on 2026-09-10.
The five Server section headings, compact Explore search/sort row without the
curated section, inward-opening and vertically flipped menus, selected-row
contrast, nested connector menu, and separate app/plugin/connector management
footers were inspected in rebuilt native Windows apps on the same date.

Appearance, provider cards and the utility dropdown were also inspected in
light mode, then the System colour preference was restored. The expanded Add
provider form was inspected in dark mode.

Still unverified: the remaining pages in light mode, installed themes, the
expanded Add a computer form, and narrow desktop window sizes.

### Settings headings and native grants verification - 2026-09-10

Verified in the Windows development client: matching first-heading position
and card edges on General, Providers, Permissions, Keybindings and Appearance;
visible glass slider rail; utility dropdown with model entries only; native
folder picker leading to the icon/name/toggle recipient list; native file
picker opening and cancelling; readable popup fill; Escape returning to
Permissions. No access grants were created or revoked during verification.
Grant submission, partial-failure retries, multiple file selection, light
scheme and narrow-window layouts remain manually unverified. The shared UI,
Desktop and Server frontend builds, workspace typecheck and lint passed.

The final Windows UI pass checked the single Grant access menu through the
native folder picker, recipient popup and cancellation. Editing and recipient
switches share the right edge, logos share the heading's left edge, and a
`--line` divider separates the two sections. The popup opens without a focus
outline on its editing switch and uses standard settings-button footer sizing.
Its viewport-constrained body keeps the footer outside the shrinking scroll
area. Overflow rules were reviewed; a catalogue large enough to require list
scrolling was not exercised. Grant submission was not exercised because the
Computer Use skill prohibits changing in-app security permissions.
Workspace typecheck and lint, UI/Desktop/Server frontend builds, and formatting
checks on changed code passed. No programmatic tests were run.

### Chat edges and search verification - 2026-09-10

The rebuilt Windows client showed the inset on an existing assistant reply,
and Permissions showed the centered `Filter access` hint moving left when the
search icon was clicked. Source inspection confirms sent bubbles and live and
settled replies share the same `.hs-turn` inset. A fresh streamed turn and the
file-panel search were not re-exercised. UI/Desktop/Server frontend builds,
Desktop typecheck, lint and changed-code formatting passed; no programmatic
tests were run.

### The account menu - 2026-09-11

Plan 03 D1's account menu under the profile mark is not built as written: it
was built in phase 11 and deleted on 2026-09-11 in favour of a mark that opens
the web login directly (`docs/launch/OPEN-QUESTIONS.md`, **The profile mark
opens the web login, with no menu**). The menu's states are gone with it: no
in-flight surface, no Cancel, no Unlink control in the desktop, and no
"api unreachable" line. Verified on the dev desktop against the local api:
a press with no account linked opened the sign-in page in Firefox and drew
nothing; a press with no account service named opened nothing.

### Schedules as the default app - 2026-09-12

Plan 07's slices 13 to 17 are built and verified on the dev desktop: the
page lists, filters and searches every app's schedules; one was made,
renamed, paused, resumed and removed through the panel; two stayed open in
two tabs across a restart; a suggestion from a dev-linked probe app was
added; a run opened its session; Ash made one through its tool and the list
showed it; the settings search finds no schedule; the header switch took the
app off and on, and with both holders of `scheduler.all` off no run landed
for two minutes. Not verified: the packaged Windows build carrying the
built `ui.js` and `ui.css` and leaving `ui/` out, which no package run has
exercised; the scaffolder's template built outside this repository, where
`@hearthscale/ui` and `@hearthscale/app` are not published; the project
picker, since no app here declares projects; and `catchUp: 'once'` on a
schedule the page made, which the page always writes as `skip`.

### Auto review parity - 2026-09-11

The judge table's examples pass at boot, and the dev desktop ran judged and
reviewed commands through Ash at Auto. Not verified: the packaged Windows
build loading the parser's and the grammar's wasm files from the unpacked
asar, which no package run has exercised; and the share of commands the judge
clears, which is not measured (`docs/launch/OPEN-QUESTIONS.md`, **Auto
review: the judge table, its examples, and the reviewer's card**).
