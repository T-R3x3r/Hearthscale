# Someday

Ideas the product should eventually have, and decisions deferred on purpose.
**Nothing in this file is a commitment or a roadmap.** An entry means "do not
lose this"; it never means "build this next". Each entry records what the
thing is and why it fits this product. Where a trigger is known it is named;
an entry with no trigger waits on a decision, not on an event. When an entry
graduates it becomes a dated decision in a plan under [`launch/`](launch/)
and is struck here with a pointer. References to `PLATFORM.md` are to the
archived plan, [`archive/PLATFORM.md`](archive/PLATFORM.md).

## Platform

**A shared secrets vault, and filling a password the model never sees.**
Secrets are app-private today (`PLATFORM.md` §7.3): every app that needs the
same key holds its own copy. The vault is one store of the user's keys,
entered once, read by an app through a one-time permission that becomes a
standing, revocable grant — expressed the way account-wide memory is, as a
first-party app that publishes a connector, so the grant path already exists.
Its companion is a browser tool `fill(field, secretRef)` that resolves the
reference on the client and types it, returning only "filled", so a login
never enters the model's context or the transcript; a 1Password connector is
then ordinary connector work. _Trigger:_ the second app that asks the user for
a key another app already holds.

**An automatic approval classifier.** Approvals are two-state with one skip
(`PLATFORM.md` §4.4), because people who are asked too often approve
everything. A classifier model that decides on the user's behalf — with the
skip's authority and a record of every decision — is the way to make the
middle ground safe. _Trigger:_ a local model small enough to run beside the
chat model and good enough to be trusted with it.

**Cookie import from other browsers.** The in-app browser keeps one persistent
profile; the user signs in there once. Importing cookies from Chrome or Edge is
blocked by their app-bound encryption and breaks on updates; Firefox is
technically readable, and reading it is the same act `PLATFORM.md` §1 rules
out for other products' on-disk tokens. _Trigger:_ a supported, documented
export from the user's main browser.

**Deep-link routes beyond the prompt and the install.** The client registers
`hearthscale://` and answers two routes: `prompt?text=…`, which the
documentation's "Open in Hearthscale" uses, and `install`, which the store's
"Open in Hearthscale" uses (2026-09-19, launch plan 13). A link that opens the client at a session, a settings
section or an app view, and routes an app registers for its own views, are
not built. The notification click of `PLATFORM.md` Slice 7 opens a session
through the client directly and needs no scheme. _Trigger:_ an emitter that
needs one of those routes — the website's feedback button, or an app that
registers a route.

**File watchers and webhooks as trigger types.** The scheduler fires on time
today; a watched folder or an inbound webhook are the same trigger shape with
a different source. _Trigger:_ an app that needs one.

**Deferred tool loading.** A runtime-provided `find_tools` tool with
`alwaysLoad` per tool, so a large connector fits a small context. _Trigger:_ a
curated local model that searches for tools well; a 7–14B model does not
today.

**Storage reclamation.** Abandoned branches and old logs are never reclaimed
(`PLATFORM.md` §5.7); logs grow. The measured floor from the deleted
whole-file store was 98 GB a year at agentic use, which the log removes; the
remaining growth is unmeasured. _Trigger:_ a measured corpus of one year.

**Backup, export and delete-everything.** `hearthp` holds every pairing key,
connector token, grant and transcript, and the data root may not live in a
synced folder. An export and import of a data root plus a printed pairing
recovery is the answer; history sync between the user's own machines is a
stated limit (one writer, no replication), not an open question. _Trigger:_
the first install by someone outside the project.

**Sandbox memory and CPU limits.** Job Objects on Windows, cgroups on Linux,
`ulimit` on macOS, behind the same provider seam; the `SandboxPolicy.limits`
field gains `memoryMb` and `cpuPercent` when this graduates. _Trigger:_ an app
that misbehaves.

**Office document readers** (`.docx`, `.xlsx`, `.pptx`) behind `read`, a later
reader with no contract change. **OCR** for scanned PDFs: tesseract.js, one
WASM path on all three platforms, behind an explicit user action, never
automatic inside `read`. **A script runtime for writing documents** (Python
with openpyxl, python-docx, python-pptx through the shell) and **programmatic
tool calling**: both measured out of the earlier plans and both still
unbuilt.

**The inward MCP tier.** An app whose backend is an MCP server instead of a
TypeScript module. MCP cannot carry sessions, memory, skills or a UI
contract, so it cannot be the app contract; it can be a second, tools-only
tier. _Trigger:_ the first app whose author cannot write TypeScript.

**Apps callable over MCP — the inbound server.** Any MCP-capable agent — an
external coding CLI, another app's agent — operates the platform through
tools: call an app's tools, spawn an app session, browse and install apps
behind consent. It is the symmetric half of the connector client. An external
agent is one more principal with one more pairing; every mutating call still
raises a card. _Constraint carried now:_ every inbound call names a session,
so a tool's `run` context is always complete; an app tool may assume a session
and may not assume the internal loop is its only caller. _Trigger:_ the store,
and a stability decision, because an exposed tool name becomes public API the
moment an outside agent depends on it.

**Feedback through the agent.** The product's own feedback channel is the chat:
a first-party MCP server on the website with _submit feedback_, _add a roadmap
wish_, _report a bug_; a public roadmap and bug list; the website's button is a
deep link that opens a new chat with a prefilled prompt. The channel is the
gate: feedback arrives only from inside a running agent. _Needs:_ the server,
the public list, the deep link, a default connector entry that ships
**disabled** in the editable defaults file, and a moderation answer.

**WebMCP in the in-app browser.** A web page registers typed tools through
`navigator.modelContext` and the agent calls them locally, from the user's own
IP and session. Page-declared tools are third-party tools under ordinary
consent; a page's self-description never sets its own trust. Two blockers: the
hook belongs to the host-drawn browser surface, not the browser app; and the
connector rule that a new tool name waits on a card would raise one per
navigation. _Trigger:_ the standard leaving the flag stage in stable Chromium.

**Theme snippets and declared theme settings.** Folder themes, independent
colourways/fonts/icons, cascade layers, documented component hooks, hot reload,
and app-realm appearance propagation are built under launch plan 09 (updated
2026-09-10). The remaining ideas are a snippets folder and theme settings declared
in the manifest and rendered by the shell. _Trigger:_ theme authors encounter
recurring customisation needs that cannot be expressed by the existing axes.
Themes list, install, update and remove through the Marketplace since
2026-09-19 (launch plan 13).

**Avatar presets and colorways** as theme content, spec JSON only; the rig is
vendored and never patched.

## Product

**Compute sharing across people.** A friend's GPU, a household member's, any
marketplace. The unsolved part is disclosure, not permissions: the inference
host sees every file the agent reads. Three candidate answers, none chosen:
route file-touching turns to local inference only; redact or summarise before
the remote call; require the provider to be same-owner for any turn that reads
local state. _Constraint carried now:_ no copy describes it as a capability.

**Enterprise and a multi-user edition.** Roles, SSO, shared billing, policy
administration for local integrations. The platform is single-user by
construction — one person, one data root, one writer — so this is a redesign,
not a feature.

**Further first-party apps.** Writing assist anywhere you type (the first
second app, proving the contract); tab autocomplete everywhere (the largest
per-OS effort); a music-studio UI over a local song model; persona documents (a
`soul.md` per hearth avatar) as prompt layers. Examples, not commitments.

**A first-party cloud model offering** inside the bundle for tasks local
models cannot do: strictly opt-in and visibly separate if it ever exists,
because it strays from the core promise. User-configured cloud access through
app-declared providers already exists; this would be ours.

**Importing non-credential data from other AI apps** — chat exports, memory
files, MCP configs — is legal and unplanned. Credentials are never imported.

**The store.** Built as the Marketplace of launch plan 13 (2026-09-19): the
public catalogue, submission by a publisher's own GitHub release, the scan,
verified builds through GitHub's runners, and the developer policies. What
stays here: an OSV check on `npx` packages, human review, an in-app community
tab, governance decided against real submissions. North star, not roadmap:
revenue share on paid apps and a "Hearthscale One" bundle subscription.

**Paid apps on a store that hosts nothing.** Every artefact is a public file on
the developer's own GitHub release, so a purchase can never gate the download.
It gates the run instead: the listing carries a payment kind (free, optional
payment, paid) as a disclosure; a paid app's manifest names it; the daemon asks
the account service whether the signed-in account holds the app and keeps the
signed answer locally, so the check works offline; the platform refuses to
enable a paid app with no entitlement, and the app may verify the same signed
answer itself against the platform's public key. The developer's own key or
account inside the app is the other path and needs nothing from us, which is
Obsidian's model. The share, payment processing and the legal terms are the
open area and decide which path exists; a listing discloses its payment kind
and shows no price until then. _Trigger:_ the share and the processing decided.

**A native phone client.** A remote surface for the platform over iroh, with
the same authority as any paired surface. Native Swift is the preferred
direction, React Native the fallback. A native client cannot run app UI bundles
until a declarative UI tier exists. _Trigger:_ the platform having something
worth controlling from a phone.

## Inference

Owned by the inference project when it resumes; recorded here so the options
and their triggers are not lost.

**vLLM** on Linux and **MLX** on Apple silicon are runtime packages in plan
01's build order (2026-09-21), no longer deferred; MLX becomes the Apple
silicon default only if it measurably beats llama.cpp's Metal backend, prefill
included, on a Mac in the reference set. **SGLang** waits for a user on a GPU
server who asks for it. A **1–4B thin-laptop tier** if demand shows up.
Detecting Ollama and LM Studio is built (launch plan 02, slice 4); tunneling
them is not, and waits on a user who asks.

## Release engineering

The build and packaging workflows and the payload hosting exist (`release.yml`
to `T-R3x3r/hearthscale-releases`, v0.1.0 published 2026-09-14). What waits:
the signing purchases, in [`launch/NOT-BUILT.md`](launch/NOT-BUILT.md), "The
register against the tree", and the family installer's design pass.

## Record

Voice and image generation were once a second person's workstream (2026-08).
The build has been solo since 2026-08-16.

The 2026-07-23 domain survey — about 550 candidates checked against Verisign
RDAP, sixteen unregistered, `.io`, `.co` and `.sh` free for the chosen name at
about $11 a year — is in git history at `docs/NAMING.md`. Availability needs
re-checking before any rename, and a rename would now also touch an npm scope,
a CLI on a user's PATH, two service names, a lock file, a log path, an ALPN
string and a URL scheme.
