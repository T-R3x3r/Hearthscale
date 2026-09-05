# Marketplace research: publishing, private repositories and the licence gate

Research digest for the Hearthscale launch plan. Topic: **how an app gets into
the marketplace**. It extends
[`ext-marketplace.md`](ext-marketplace.md), which covers the registry file, the
install state machine, artifact hosting, signing and the browse surface, and it
does not repeat any of it. Read that one first.

It exists because three things were decided on **2026-09-05**:

1. **The marketplace is open to everyone from day one**, and **no review
   turnaround is promised** — because nothing is reviewed.
2. **Publishing works like Raycast extensions**: an author publishes to GitHub,
   the app is pulled into the marketplace automatically once it is published
   under the Hearthscale thing, and installing it in Hearthscale is one click.
3. **Private repositories must work.** An author must not have to open-source an
   app to publish it.

Everything marked *verified* was read from the live source (URL or API call
given, on 2026-09-05) or from the working tree. Everything marked *inferred* is
my reading, not a quotation.

---

## 0. What the three answers change in the plan as written

`07-plugins-connectors-marketplace.md` is built on a human-reviewed pull
request. Each of the three answers deletes a piece of it, and the deletions are
worth naming before the research, because most of what follows is the
replacement.

| In the plan today | What 2026-09-05 does to it |
| --- | --- |
| D4: "Submission, copied from Zed verbatim: one entry per pull request, at most three open pull requests per author, a three-week response window, and an accepted-licence allow-list." | **Deleted.** Answer 1 removes the queue those rules govern; answer 3 removes the public repository they assume. |
| D4 fact 3: "a human read the source at `reviewedVersion`" | **Deleted.** Nothing is read. `reviewed`, `reviewedVersion` and the "Reviewed at 1.2.0" badge go with it (§11 below). |
| D4 fact 2: "the entry was merged into the public registry repository by a Hearthscale maintainer" | **Replaced** by a provenance fact a machine can establish (§11). |
| D1: artifact entries carry the author's own release URL; D3's installer fetches it | **Replaced.** A private repository's release asset is not anonymously fetchable (§5.2), so the `url` field survives but points somewhere else (§7.3). |
| Slice 8: "The registry repository, the Action and the hosted schema" whose verification is "paste the printed entry into a pull request" | **Rewritten.** No pull request exists to paste into. |
| Slice 13: "Submission policy and the review copy", and Open questions 11 and 12 | **Answered** by 1 and by the licence decision (§10). |
| Open question 2's staging — "open third-party app submissions when the check clears" | **Unchanged and now load-bearing**: open publishing on day one means the trademark check and the SDK publication are the only gate left before strangers can publish. |

What survives untouched, and is the reason this is a small change and not a new
plan: the registry file shape, `bundled/registry.json`, the conditional GET, the
install state machine, the staging directory, `market.mismatch`, the
installer-re-derives-`facts` rule, `found` → enable, and the whole client. The
client never learns that publishing changed.

---

## 1. Raycast Store publishing, end to end

### 1.1 The monorepo is the registry *and* the source

`raycast/extensions` holds every store extension, one directory each; the README
(verified) says the repository "contains all extensions that are available in the
Raycast Store". There is no registry file, no artifact URL and no author-side
hosting: the author's code physically lands in Raycast's repository, and Raycast
builds and hosts what the user installs.

### 1.2 `npm run publish`

Verified, https://developers.raycast.com/basics/publish-an-extension:

- `npm run build` "validates your extension for distribution without publishing
  it to the store".
- `npm run publish` (`npx ray publish`) asks the author to authenticate with
  GitHub and then "automatically open a pull request in our `raycast/extensions`
  repository".
- Re-running pushes to the same pull request: "you can continue pushing more
  commits to it by running `npm run publish` again", and "the command will squash
  commits and their commit messages".
- "We'll review your extension and request changes when required. Once accepted,
  the pull request is merged and your extension will be automatically published
  to the Raycast Store."

So the ergonomic Simon is pointing at — *one command, and the GitHub side happens
for me* — is real, and it is one command wrapping `git` plus the pull-request
API. **The queue behind it is the part that does not transfer.**

### 1.3 The queue, measured

Verified 2026-09-05 through the GitHub API against `raycast/extensions`:

- **289 open pull requests.**
- **450 merged in the preceding 30 days** (`is:pr is:merged merged:>=2026-08-06`).
- The bot's first comment on a new extension pull request
  (`raycast/extensions#30802`, verbatim): *"Congratulations on your new Raycast
  extension! 🚀 We're currently experiencing a high volume of incoming requests.
  As a result, the initial review may take up to 15 business days. Once the PR is
  approved and merged, the extension will be available on our Store."*
- Two more bots run on the same pull request: `socket-security[bot]` (a
  supply-chain diff over the added npm dependencies, scoring supply chain,
  vulnerability, quality, maintenance and licence) and `greptile-apps[bot]` (an
  LLM review posting a summary and a confidence score).

For comparison, `zed-industries/extensions` has **394 open pull requests**
(verified, same method).

**This is the whole argument for answer 1.** A company with a paid product and a
review team has a three-week stated wait and a 289-deep queue. A solo launch
cannot open that queue at all, and the honest move is not to have one.

### 1.4 The licence: Raycast requires MIT

Verified, https://developers.raycast.com/basics/prepare-an-extension-for-store —
the store requirements on `package.json`: *"Ensure you use `MIT` in the `license`
field"*, and *"Ensure you use your Raycast account username"* in `author`. The
repository's own `LICENSE` is MIT, "Copyright (c) 2021 Raycast" (verified).

The rest of the store requirements, for reference, because they are the cheapest
existing checklist of "what a store row needs": an icon at 512×512 PNG working in
both themes; at most six screenshots, three recommended, at 2000×1250 PNG (16:10);
at least one category from a fixed list of fifteen; a `CHANGELOG.md`; a
`README.md` when setup is needed; media in a `media/` folder.

**Raycast's public store is therefore the hardest licence gate of the three
products studied, and it is flatly incompatible with answer 3**: MIT plus the
source in a public monorepo is the opposite of "an author need not open-source an
app".

### 1.5 Raycast's own answer to closed source: Teams

Verified, https://developers.raycast.com/teams/publish-a-private-extension. To
publish a private extension the author sets `owner` in `package.json` to the
organisation handle, logs in with `npx ray login`, and runs the *same*
`npm run publish`. Then: *"The extension is only available to members of this
organization. A link to your extension is copied to your clipboard to share it
with your teammates."*

**No pull request. No public repository. No review. No licence requirement.** The
artifact goes straight to Raycast's own store backend, and distribution is a
link.

Read that against answer 3 and it says something precise: **Raycast solves closed
source by hosting the artifact itself and skipping the repository entirely.** It
does not solve it by reaching into a private repository. That is the single most
useful finding in this digest, and §8 turns it into a recommendation.

---

## 2. Obsidian's submission, as it actually stands

`ext-marketplace.md` §1 recorded that the flow "has changed". It has changed
further, and the current shape is verifiable.

### 2.1 The registry repository is now a bot mirror, and pull requests are off

Verified 2026-09-05 through the GitHub API:

- The five most recent commits touching `community-plugins.json` are all authored
  by **"Obsidian Bot"**, roughly two hours apart, with messages of the form
  `chore: Mirror community plugins and themes (-0/+10 plugins, -0/+0 themes)`,
  `(-2/+5 plugins, …)`, `(-4/+4 plugins, -0/+1 themes)`.
- `GET /repos/obsidianmd/obsidian-releases/pulls` returns **404 Not Found**, while
  the identical call against `zed-industries/extensions` and `raycast/extensions`
  returns pull requests normally with the same token. Pull requests on the
  registry repository are off.
- `has_issues: false` on the same repository, matching its README: *"This repo
  does not accept issues"*.

So `community-plugins.json` is no longer a submission surface at all. It is a
**published mirror of a server-side directory**, regenerated on a timer. The git
file that every third-party tool reads (BRAT included) is downstream of a
database nobody outside Obsidian can see.

The throughput visible in those commit messages — five to ten plugins added per
two-hour batch, with removals in the same batch — is what an open directory looks
like when it is running.

### 2.2 What the author does

Verified, https://docs.obsidian.md/Plugins/Releasing/Submit+your+plugin:

1. The repository must contain **`README.md`** ("describes the purpose of the
   plugin, and how to use it"), **`LICENSE`** ("determines how others are allowed
   to use the plugin and its source code") and **`manifest.json`**.
2. Publish to GitHub: *"To review your plugin, we need to access to the source
   code on GitHub."*
3. Create a release. *"The 'Tag version' of the release must match the version in
   your `manifest.json`"*, following semver. Attach `main.js`, `manifest.json`,
   and `styles.css` if there is one.
4. *"Go to community.obsidian.md and sign in with your Obsidian account"*, *"Link
   your GitHub account to your profile"*, and add the plugin. The `id` "must be
   unique across all published plugins and can't contain `obsidian`".
5. *"Your plugin is reviewed automatically and the directory shows guidance for
   anything that needs to be corrected."*

### 2.3 The checks

The automated checks that used to run as a bot on the pull request now run in the
directory. What they check is unchanged and is worth copying wholesale, because
every one of them is cheap (*inferred* from the current documentation plus the
historical bot behaviour; the checks are no longer readable in public pull
requests, so this list is not quotable from a live run):

- the GitHub release exists and carries at least `main.js` and `manifest.json`;
- the manifest on the default branch and the release agree, including the
  description;
- the id is unique across the directory, and is not a reserved or forbidden
  shape;
- style-level scans of the plugin code, reported as warnings.

Errors block; warnings do not. The historical bot re-scanned within six hours of
a push and accepted a `/skip` comment from the submitter to override a check.

### 2.4 The licence policy, quoted

Verified from the developer policies (the canonical page 404s on direct fetch; the
text below is from a mirror of the same document):

- **Licence**: all community plugins and themes must include a `LICENSE` file and
  clearly indicate the licence. Developers must *"comply with the original
  licenses of any code your plugin or theme makes use of"* and provide attribution
  in the README where required.
- **Obfuscation**: a plugin must not *"obfuscate code to hide its purpose"*.
- **Telemetry**: *"include client-side telemetry"* is prohibited outright;
  server-side telemetry must be disclosed with a link to a privacy policy.
- **Ads**: no *"dynamic ads that are loaded over the internet"*, and no *"static
  ads outside a plugin's own interface"*.
- **Monetisation**: a payment or account requirement must be *"clearly indicated
  in your README"* — so paid plugins are allowed and only disclosure is enforced.
- **Removal**: immediate removal for plugins that appear malicious, whose
  developers are uncooperative, that repeat violations, or that are unmaintained
  or severely broken; otherwise contact first with a *"reasonable timeframe"*.

**No licence is mandated and no specific licence is on an allow-list.** The rule
is *have one and say which*. But the source must be public, because a human or a
scanner reads it.

---

## 3. VS Code and Open VSX: publisher identity without a repository

Both matter here for one question only — **how do you prove who an author is when
you never see their source?** — because answer 3 puts Hearthscale in exactly that
position.

### 3.1 Visual Studio Marketplace

Verified,
https://code.visualstudio.com/api/working-with-extensions/publishing-extension:

- A **publisher** is created from an **Azure DevOps organisation** plus a personal
  access token whose scope is set by scrolling *"to Marketplace and select Manage
  scope"*, then registering the publisher id on the Marketplace management page.
- `vsce publish` uploads the `.vsix`, optionally bumping `package.json`'s version
  first.
- **Verified publisher** requires a domain: the publisher enters *"an eligible
  domain"* and adds *"the TXT record to your domain's DNS configuration"*. The
  eligibility bar is time-based — *"one or more extensions on the VS Marketplace
  for a minimum of 6 months, and the registration of the domain must also be at
  least 6 months old"* — and the domain must use HTTPS, answer 200, and not be a
  subdomain.
- **No public source repository is required to publish.** The documentation's
  requirements are about metadata, packaging and security, not source hosting.

### 3.2 Open VSX

`ext-marketplace.md` §4 covers the stack. The identity mechanism is the only part
that matters here: publishing is **namespace-based** — claim a namespace, get a
token, `ovsx publish` — and a namespace is either **verified** (an owner assigned
by the Eclipse Foundation) or unverified, in which case the listing shows a
warning. (The `open-vsx.org` wiki page on namespace access failed to render on
fetch; this is the same summary as §4 and is not re-verified in this pass.)

### 3.3 The lesson

Every product that lets an author keep the source closed proves identity with
something *other than* the source:

| Product | The proof | What it costs the author |
| --- | --- | --- |
| VS Marketplace | an Azure DevOps organisation; optionally a DNS TXT record | an account, and for the badge a domain plus twelve months of waiting |
| Open VSX | a namespace, verified by a foundation | an account and a human request |
| Raycast Teams | membership of the paying organisation | a subscription |
| Obsidian | a linked GitHub account that controls the repository | a GitHub account |

Obsidian's is the cheapest and it is already a GitHub fact. **Hearthscale should
use the strongest GitHub fact available: not "this account says it owns that
repository", but "this account performed an act on that repository only an admin
can perform".** Installing a GitHub App is exactly such an act (§5.3).

---

## 4. HACS: the crawler that already does this, and where it breaks

The Home Assistant Community Store is the closest live system to what answer 2
describes — publish to GitHub, get crawled, install in-app — so its two failures
are the two traps.

Verified, https://hacs.xyz/docs/publish/start/:

- *"Only public repositories on GitHub will work with HACS."*
- Topics are required on the repository, but *"Topics are not displayed in HACS,
  they can be used for searchability"* — they are metadata, not the crawl key.
- *"If the repository uses GitHub releases, the tag name from the latest release
  is used to set the remote version. Just publishing tags is not enough, you need
  to publish releases."* Without releases it falls back to the first seven
  characters of the last commit.

Verified, https://www.hacs.xyz/docs/faq/github_account/ — why every HACS user must
connect a GitHub account: *"Unauthenticated requests on this API are rate limited
to 60 requests every hour. Because this is not enough, HACS needs to make
authenticated requests."* The token is *"an OAuth token with no scopes"*, giving
read-only access to public information.

**Two traps, both fatal if copied:**

1. **A client that talks to the GitHub API needs a GitHub account per user.**
   HACS makes every single user sign in to GitHub before installing anything.
   That is option (c) of §8, in production, and it is the strongest argument
   against it. `ext-marketplace.md` §9.3 already removed this problem for
   Hearthscale by putting the version and URL *in* the registry; nothing here may
   put it back.
2. **A crawler that reads only public repositories cannot serve answer 3.** HACS
   states the limit outright rather than working around it.

---

## 5. The GitHub mechanics that decide the design

### 5.1 Rate limits, restated with the numbers that matter for a crawler

Verified,
https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api
(the first three are already in `ext-marketplace.md` §8.2 and are repeated only
because §9 does arithmetic with them):

- unauthenticated: **60 per hour**, per IP;
- personal access token: **5,000 per hour**;
- `GITHUB_TOKEN` in Actions: **1,000 per hour per repository**;
- **GitHub App installation access token: "the installation's minimum rate limit
  of 5,000 requests per hour"**, plus *"another 50 requests per hour for each
  repository"* above twenty and the same per user above twenty users, capped at
  **12,500 per hour**.

The decisive word is *"the installation's"*. **The limit is per installation, not
per app.** A crawler driven by a GitHub App does not consume one shared budget as
it walks a thousand repositories; each repository's owner brings their own 5,000
per hour. This is the single fact that makes a crawling registry practical.

The app-level limit for requests authenticated with the app's JWT (listing
installations, minting tokens) is **not stated** on either the REST rate-limit
page or the GitHub Apps rate-limit page as read on 2026-09-05. §9 sizes the design
so the answer does not matter.

Search, verified https://docs.github.com/en/rest/search/search: *"up to 30 requests
per minute for all search endpoints except for the Search code endpoint"* when
authenticated, 10 per minute unauthenticated, and — the hard one — *"up to 1,000
results for each search"*, 100 per page.

Live counts on 2026-09-05, to show a topic crawl is not hypothetical and to show
where it ends: `topic:obsidian-plugin` returns **3,708** repositories,
`topic:raycast-extension` returns **439**. The first number is already beyond
Search's 1,000-result cap.

### 5.2 A private repository's release asset is not a URL

Verified, https://docs.github.com/en/rest/releases/assets: an asset is fetched at
`GET /repos/{owner}/{repo}/releases/assets/{asset_id}` with
`Accept: application/octet-stream`; *"The API will either redirect the client to
the location, or stream it directly if possible. API clients should handle both a
200 or 302 response."*

The consequence for answer 3 is absolute: **`browser_download_url` on a private
repository is not anonymously fetchable.** Reaching an asset in a private
repository requires an authenticated API call with an id, not a URL. So one of two
things must be true — either every Hearthscale user carries a GitHub credential
(HACS's mistake), or **the bytes are moved somewhere public before the client
asks for them**.

### 5.3 What a GitHub App can read, and what that costs the author

Verified, https://docs.github.com/en/rest/authentication/permissions-required-for-github-apps
— the **Contents** repository permission at **read** level covers every release
endpoint a crawler needs, for both user and installation tokens:

```
GET /repos/{owner}/{repo}/releases                      Contents: read
GET /repos/{owner}/{repo}/releases/latest               Contents: read
GET /repos/{owner}/{repo}/releases/tags/{tag}           Contents: read
GET /repos/{owner}/{repo}/releases/{release_id}         Contents: read
GET /repos/{owner}/{repo}/releases/{release_id}/assets  Contents: read
GET /repos/{owner}/{repo}/releases/assets/{asset_id}    Contents: read
```

Verified,
https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/authenticating-as-a-github-app-installation:
an installation access token is minted by `POST /app/installations/{id}/access_tokens`
with the app's JWT, *"will expire after 1 hour"*, and by default *"will have
access to all repositories that the installation was granted access to"*, narrowable
with `repositories` or `repository_ids` (up to 500).

**The honest cost, and it must be stated to authors in plain words: there is no
"releases only" permission.** `Contents: read` is the minimum that reads a release
asset, and the same permission reads the repository's source. An author who keeps
their source private and installs the Hearthscale App is granting read access to
that source to whoever holds the App's private key. Every product in §3 that
supports closed source avoids this by having the author *push* the artifact
instead. That asymmetry is the whole of §8.

### 5.4 There is no webhook receiver, so the crawl is a cron

A GitHub App can subscribe to the `release` event, but a webhook needs an HTTP
endpoint that is listening. Hearthscale hosts the site, the api and — as
`07`'s D2 already amends — the catalogue. A webhook receiver would be a fourth
hosted thing on the publishing path, and it would be the only one that must be up
for publishing to work at all. **A scheduled workflow in the registry repository
is strictly simpler and fails safe**: a missed run delays a listing, it does not
lose it.

### 5.5 The two hosting ceilings

- **GitHub Pages** (verified, https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits):
  *"Published GitHub Pages sites may be no larger than 1 GB"*, a *soft* bandwidth
  limit of *"100 GB per month"*, and a *soft* limit of *"10 builds per hour"*.
  The last one sets the crawl cadence: every commit to the registry rebuilds the
  site, so a cycle faster than every six minutes fights the limit.
- **GitHub releases** (verified,
  https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases):
  *"Up to 1000 release assets may be associated with a single release"*, *"Each
  file included in a release must be under 2 GiB"*, and — decisively — *"there is
  no limit on the total size of a release, nor bandwidth usage"*.

**Artifacts belong on releases; the catalogue belongs on Pages.** The catalogue is
one small JSON file per fetch and will not approach 100 GB a month for years; the
artifacts have no stated bandwidth limit at all.

---

## 6. The publish signal: four candidates, one pick

| | What the author does | Who acts for Hearthscale | Private repositories | Ownership proof | The real cost |
| --- | --- | --- | --- | --- | --- |
| **A. Pull request to the registry** (the plan today) | forks, writes `registry/<id>.json`, opens a PR, and repeats it **on every version** | a maintainer, per submission and per bump | impossible — the entry's URL must be public | the maintainer's eye | a queue. Raycast's is 289 deep with a 15-business-day wait, and it has staff |
| **B. Issue form parsed by an Action** | files an issue from a template | an Action, once, then a maintainer for problems | same as A | none beyond the GitHub login | a queue again, only with cheaper paperwork; and a form is a second schema beside the entry |
| **C. A GitHub topic crawled by an Action** | adds topic `hearthscale-app`, publishes a release | an Action, on a timer | **impossible** — Search never sees a private repository | none; whoever adds the topic first claims the id | Search is 30 requests/minute and caps at **1,000 results** (§5.1). `topic:obsidian-plugin` already returns 3,708. The ceiling arrives before the ecosystem does |
| **D. A release in a repository where the Hearthscale GitHub App is installed** | installs the App once, then publishes a release per version | an Action, on a timer | **works, unchanged** | installing an App requires **admin** on the repository | one registered GitHub App, one private key in a repository secret, and the `Contents: read` grant of §5.3 |

**Pick D.** It is the only candidate that satisfies all three answers at once, and
it is not a compromise between them:

- *Answer 1, open to everyone:* the App's installation page is public. There is no
  queue, no maintainer and nothing to promise a turnaround for.
- *Answer 2, "publish it under some thing":* **the App is the thing.** The author
  publishes to GitHub exactly as they already do; installing the App once is what
  turns their releases into listings, and it is the same one-click gesture as
  adding a topic.
- *Answer 3, private repositories:* an App installation is blind to the
  repository's visibility. Nothing in the flow differs.

And it collects the ownership proof for free — a topic can be added by anyone with
push access, whereas installing a GitHub App requires repository admin. The
registration `07` needs is the installation itself, so there is no registration
file, no issue form and no list to keep in step with anything.

**Refused, with the reason recorded:** an Action that *builds* the app from source,
the way Zed's CI does. Building means running the author's `package.json` scripts
and installing the author's dependencies inside a workflow holding the registry's
write token and the App's private key. `hearthscale pack` runs on the author's
machine, where that code already runs. The registry never executes an author's
code.

---

## 7. The flow

### 7.1 What the author does — three steps, twice

Once, ever:

1. Install the Hearthscale GitHub App on the repository
   (`https://github.com/apps/hearthscale/installations/new`). Public or private,
   one repository or several.

Per version:

2. `hearthscale pack` — which after `07`'s slice 6 writes one
   `<id>-<version>.zip` with the folder contents at the archive root
   (`apps/hearthp/src/cli.ts:212` today writes a `<name>-dist/` folder and a
   per-file `sha256.json` at `:229`; slice 6 already deletes both).
3. Publish a GitHub release whose tag is the manifest's `version`, with that one
   zip attached.

There is no fourth step. No pull request, no form, no account with Hearthscale,
and no waiting for a person.

**`hearthscale publish` is not built at launch.** It would be a fourth CLI
subcommand shelling out to `gh` — a binary the project does not depend on and the
author does not necessarily have — to save one drag-and-drop. Raycast's `ray
publish` earns its keep by writing a git commit, a fork and a pull request; here
there is nothing to write. The trigger for adding it: the first time an author
reports that attaching the zip by hand was the step they got wrong.

### 7.2 The Action

One scheduled workflow in the registry repository. Every 30 minutes (§5.5's ten
builds an hour is the ceiling; 30 minutes leaves headroom for manual runs):

1. Mint the app JWT from the private key in the repository secret;
   `GET /app/installations`, paged at 100.
2. Per installation: `POST /app/installations/{id}/access_tokens`, then
   `GET /installation/repositories`.
3. Per repository: `GET /repos/{owner}/{repo}/releases/latest`. If the tag equals
   the stored `version`, stop here — this is the whole of update detection, and
   it is one request per repository per cycle.
4. Otherwise, take the single `.zip` asset and download it with
   `Accept: application/octet-stream`. A release with no zip, or more than one, is
   skipped with a reason.
5. Read `app.json` at the **archive root**. Refuse a wrapper directory, any entry
   containing `..`, and any absolute path — the same three rules D3 already gives
   the installer, applied here so a hostile archive never reaches a machine.
6. Check what can be checked without the parser, which is D1's list unchanged:
   `id` matches `/^[a-z0-9][a-z0-9-]*$/` and is not reserved (`chat`, `browser`,
   `schedules`); `version` equals the release tag; `api` is an integer; `license`
   is present and non-empty (§10); and **the id is not already claimed by another
   repository**.
7. Compute `sha256` and `bytes` from the downloaded bytes — not from anything the
   author asserts — and derive `facts` from `consentedFacts`
   (`packages/contract/src/app.ts:306`) and `kind` from `isPlugin`, the two rules
   D1 already accepts as duplicated in the Action.
8. **Upload the zip as an asset on a release of the registry repository**, tagged
   `<id>-<version>` (§8).
9. Write `registry/<id>.json`, commit, and let the existing compile step publish
   `registry.json` to Pages.

**How an author learns something failed.** There is no pull request to comment on.
The Action writes one line per repository per cycle into a public
`status.json` beside `registry.json` — `{ repo, checkedAt, version, state,
reason }` — and the publishing documentation points at it. This is one extra file
and no extra permission. It stays cheap because the common failures never get
here: `hearthscale pack` parses the manifest with the real parser
(`apps/hearthp/src/cli.ts:73` already does, "Parsed for its errors only: a broken
manifest stops the build here") before an artifact exists at all.

**Id collisions under open publishing.** First claim wins, and the claim is
`registry/<id>.json`'s `source.repo`, auditable in git history. A second
repository publishing a taken id is skipped with that reason in `status.json`.
Ids are global and free, so squatting `notion` costs a squatter nothing —
mitigated only by the card showing the publisher (§11), because every real
mitigation is a review, and answer 1 removes reviews. Whether ids should instead
be namespaced by publisher login is open (§ Open questions), because it changes
`AppManifest.id`, whose regex forbids both `/` and `.`.

### 7.3 The entry, as a diff against D1

Added:

```jsonc
"source": {
  "repo": "jane/hearthscale-notes",   // omitted entirely when the repo is private
  "visibility": "public",             // "public" | "private"
  "publisher": "jane",                // the login of the account that installed the App
  "firstPublished": "2026-08-20T10:00:00Z"
}
```

Changed:

- **`url`** points at the registry's own release asset —
  `https://github.com/hearthscale/registry/releases/download/notes-1.2.0/notes-1.2.0.zip`
  — not the author's. The field, its meaning to the client and the whole install
  state machine are untouched.
- **`homepage`** comes from `app.json`, not from the repository URL, because a
  private repository has no public URL. It stays optional.

Deleted:

- **`reviewed`** and **`reviewedVersion`**. There is no review, and a field that is
  never set is a stub.

Unchanged, and still the point of the whole registry: `kind`, `id`, `name`,
`version`, `api`, `description`, `author`, `license`, `sha256`, `bytes`, and
`facts` — the array `settings/Facts.tsx` renders on the browse card before a byte
is downloaded.

### 7.4 What the client does

Nothing new. It fetches one `registry.json` with a conditional GET (D2), reads a
public URL, hashes what it downloads, refuses `market.mismatch` when the manifest
disagrees with the entry, stages, renames, and hands over to the enable card. It
holds no GitHub credential, makes no GitHub API call, and cannot tell a private
publisher from a public one except by reading `source.visibility` and saying so.

That is the test this design has to pass and does: **the whole of "private
repositories work" lives in the registry, and none of it reaches the product.**

---

## 8. Private repositories: the three options

| | Mechanism | Who holds what | The cost |
| --- | --- | --- | --- |
| **(a)** The author uploads the packed artifact to the registry's own releases | the author pushes bytes to us | the author needs write access to the registry repository, or an upload endpoint we host | **write access cannot be given to everyone** under answer 1, and an upload endpoint is a fourth hosted thing sitting on the publishing path. As a *destination* it is right; as a *submission gesture* it is unbuildable |
| **(b)** A Hearthscale GitHub App installed on the author's repository lets the registry Action read its releases | we pull bytes from the author | we hold an App private key; the author grants `Contents: read`, which also reads their source (§5.3) | one App registration, one repository secret, and a disclosure the author must read. Revocable by the author in one click. Doubles as the ownership proof |
| **(c)** An install-time token the user pastes | every *user* holds a GitHub credential | each machine stores a GitHub token in the keychain | the HACS design (§4). Every user needs a GitHub account before installing anything; the client gains an API client, a token store and a 60-per-hour cliff for anyone who declines; and `ext-marketplace.md` §9.3's one-conditional-GET update check is undone. It also breaks the shape of the product: an app the user installed would be reachable only while a third-party credential of theirs stays valid |

**Recommendation: (b) for reading, (a) for delivering, and (c) refused outright.**

They are not alternatives; they are the two halves of one path. (b) is how the
registry *sees* a release in a private repository — the only mechanism that does,
short of a credential per user. (a) is how a user *gets* it — because §5.2 says a
private asset is not a URL, so the bytes must be moved somewhere anonymous before
the client asks. The Action performs (a) on the author's behalf, which is exactly
the part of (a) the author cannot do themselves.

**And the mirror is applied to public repositories too, not only private ones.**
Two hosting paths would be two client behaviours, two failure modes and two things
to explain; one is simpler, and it buys four things:

- the client's download URL has one shape and needs no credential, ever;
- `sha256` is computed by the registry from the bytes it serves, so integrity stops
  depending on the author's honesty about their own artifact;
- an author who deletes a release, renames a repository or goes private does not
  break every existing install — a failure Obsidian users meet regularly;
- **de-listing actually works.** With no review (answer 1), removal is the only
  lever, and deleting a mirrored asset stops new installs immediately, whereas a
  de-listed entry pointing at the author's own release only stops appearing in
  browse.

The costs, stated rather than hidden: Hearthscale distributes bytes it did not
build and did not read; storage and bandwidth sit on GitHub releases, where the
documented answer is *"no limit on the total size of a release, nor bandwidth
usage"* (§5.5); the Action downloads every new release once; and redistribution
needs a right the author has not yet granted (§10).

---

## 9. Rate limits for a registry that crawls

The arithmetic, using §5.1's verified numbers. Let *N* be installations and *R*
repositories, on a 30-minute cycle (48 cycles a day):

| Call | Charged to | Per cycle | At R = 1,000 |
| --- | --- | --- | --- |
| `GET /app/installations` | the app JWT | ⌈N/100⌉ | 10 |
| `POST /app/installations/{id}/access_tokens` | the app JWT | N | 1,000 |
| `GET /installation/repositories` | that installation (5,000/hr each) | 1 per installation | 1 each |
| `GET /repos/{o}/{r}/releases/latest` | that installation | 1 per repository | 1 each |
| asset download | that installation | 1 per **changed** repository | ~10s |
| registry commits, Pages build | `GITHUB_TOKEN`, 1,000/hr per repository | ~2 | ~2 |

**The per-repository work never shares a budget.** Each installation brings its own
5,000 per hour and spends two of them per cycle — 96 a day against 120,000
available. A crawler over a hundred thousand repositories would still spend under
one per cent of any single owner's limit.

**The only shared number is the app-JWT column**, and it is the one GitHub does
not publish (§5.1). Two mitigations make the question moot, and both are one line
each:

- **cache installation tokens for their full hour** (verified expiry, §5.3), which
  halves the mints on a 30-minute cycle;
- **list installations once an hour, not once a cycle**, since a new installation
  waiting up to an hour for its first listing is invisible to an author who has
  not yet published a release.

With both, a 1,000-repository catalogue costs about 500 app-JWT calls an hour —
inside 5,000 with an order of magnitude to spare, whatever the true limit turns
out to be.

**By contrast, the topic crawl of candidate C dies at 1,000 repositories** on
Search's verified result cap, and it spends 30 requests a minute getting there.
That is a ceiling on the size of the ecosystem, written into the design. The App
crawl has no ceiling at all.

**And the client's cost is unchanged and unchanged deliberately**: one conditional
GET against GitHub Pages per six hours (D2), never against the GitHub API, so the
60-per-hour anonymous limit and the May 2025 extension of it to
`raw.githubusercontent.com` never touch a user's machine.

---

## 10. Licence policy

What the four products actually require:

| Product | Licence gate | Must the source be public? |
| --- | --- | --- |
| **Raycast**, public store | **`"license": "MIT"` in `package.json`**, verbatim | **yes** — the source is a directory in `raycast/extensions` |
| **Raycast**, Teams | none stated | no |
| **Obsidian** | a `LICENSE` file, licence "clearly indicated", third-party licences complied with — **any licence** | **yes** — *"we need to access to the source code on GitHub"* |
| **Zed** | an accepted-licence allow-list | **yes** — a git submodule |
| **VS Marketplace** | none | no |
| **Open VSX** | a publisher agreement with the Eclipse Foundation | no |

The pattern is exact: **every registry with a licence requirement is one that
reads the source, and every registry that allows closed source has no licence
requirement.** Answer 3 puts Hearthscale in the second group, so `07`'s
accepted-licence allow-list — inherited from Zed, which reads every line —
contradicts the decision it would sit beside. Open question 12 is answered by
answer 3 before anyone consults a lawyer.

**The minimum, and the recommendation:** `license` in `app.json` must be
**present and a non-empty string**, and the Action refuses an entry without one.
It is displayed verbatim on the browse card next to the source line, and it is
never interpreted, matched, ranked or checked against a list. `AppManifest.license`
already exists and is optional (`packages/contract/src/app.ts:140`); the manifest
schema does not change, because a dev-linked app never passes through the
registry and only the registry demands the field.

That is one line in the Action and it buys the one thing a licence gate is for:
the user can read what they are agreeing to before installing, and "Proprietary"
is a perfectly good answer that the card will print as readily as "MIT".

**What is not settled, and must not be invented here.** Mirroring (§8) means
Hearthscale copies and redistributes an artifact whose licence may permit no such
thing — "all rights reserved" is exactly what a private-source author will write.
Raycast avoids this by requiring MIT; Open VSX by a signed publisher agreement;
Obsidian by hosting nothing at all. Hearthscale hosts, allows any licence, and
therefore needs a grant of its own: one sentence the author accepts when they
install the App. Writing that sentence is legal, which no plan in `docs/launch/`
assumes. It is an open question below, and it blocks the mirror, not the crawl.

---

## 11. What "verified" survives as

`ext-marketplace.md` §9.4 and `07`'s D4 assert three facts. Under answers 1 and 3:

1. **"the artifact's sha256 matches the registry entry" — survives, and gets
   stronger.** The registry now computes the hash from the bytes it will serve
   (§7.2 step 7), rather than recording a number an author typed. The client's
   check is unchanged.
2. **"merged into the registry by a Hearthscale maintainer" — replaced.** No
   maintainer touches an entry. The replacement is a fact a machine establishes
   and a human can audit: *this artifact came from a GitHub release in a
   repository whose administrator installed the Hearthscale GitHub App, and the
   Action's commit history records when and from where.* It is a **stronger**
   ownership claim than Obsidian's linked account, because installing an App
   requires admin rather than push, and — the point of this section — **it does
   not weaken by one degree when the repository is private.** Visibility is
   irrelevant to it.
3. **"a human read the source at `reviewedVersion`" — deleted.** Nobody reads
   anything. It is impossible in principle for a private repository and it is
   untrue in practice for a public one.

So **the badge goes.** Not greyed, not conditional — deleted, with
`reviewed`/`reviewedVersion` and `VerifiedGlyph = shield-check-fill` from slice
7's icon list, which leaves that slice adding one glyph rather than two. A badge
that survives the loss of fact 3 would be asserting the two facts a user cannot
distinguish from safety, which is the failure D4 was written to avoid.

**What the card shows instead is a provenance line, and it is entirely checkable
from the entry:**

```
Published by jane · github.com/jane/hearthscale-notes · MIT · 1.2.0 · since 2026-08-20
Published by jane · source not public · Proprietary · 1.2.0 · since 2026-08-20
```

First-party rows read `Published by hearthscale`, and that is the only distinction
the store draws. It cannot over-promise, because it claims nothing beyond what it
prints.

**Safety is now carried entirely by three things that already exist**, and this
must be said in the developer policies rather than implied: the `facts` array
shown before download and re-derived by the installer from the parsed manifest
(so a lying entry is refused with `market.mismatch`, not obeyed); the enable card
and its review-on-change diff; and the sandbox. With no review at all, the
installer's re-derivation stops being a belt-and-braces check and becomes the
guard. It is already built.

---

## Recommendation for Hearthscale

- **The publish signal is a GitHub release in a repository where the Hearthscale
  GitHub App is installed.** Installing the App is the registration, the release
  is the version, and there is no pull request, no issue form, no topic and no
  registry file an author ever edits. It is the only one of the four candidates
  that serves open publishing, automatic pickup and private repositories at once
  — and it is the only one whose ownership proof (repository admin) is stronger
  than the one it replaces.
- **Refuse the topic crawl**, however close it looks to the ask. Search caps at
  1,000 results and `topic:obsidian-plugin` already returns 3,708 — the ceiling
  is inside the design, and Search cannot see a private repository at all.
- **The registry mirrors every artifact onto its own GitHub releases, public and
  private alike**, and the entry's `url` points there. A private release asset is
  not a URL (§5.2), so the bytes must move; and one hosting path is simpler than
  two, makes `sha256` a fact the registry establishes rather than accepts, keeps
  installs working when an author deletes a release, and makes de-listing
  effective — which matters far more when nothing is reviewed. GitHub's own
  answer on the cost is *"no limit on the total size of a release, nor bandwidth
  usage"*.
- **Answer private repositories with (b) for reading and (a) for delivering, and
  refuse (c).** They are two halves of one path, not three options. Tell authors
  plainly that `Contents: read` is the minimum permission that reads a release
  asset and that it also reads their source — there is no narrower grant, and an
  author who cannot accept that should publish from a repository that holds only
  the built artifact.
- **A scheduled Action every 30 minutes, never a webhook.** A webhook receiver
  would be a fourth hosted thing on the publishing path and the only one whose
  downtime loses a publication. Thirty minutes also sits inside Pages' ten builds
  an hour.
- **Update detection is one `releases/latest` call per repository per cycle,
  comparing the tag with the stored `version` for equality only** — no semver
  ordering anywhere, exactly as D1 requires and §7.2 of the platform plan says.
  Each call is charged to that repository's own installation limit, so the crawl
  has no shared ceiling.
- **The entry gains `source { repo, visibility, publisher, firstPublished }` and
  loses `reviewed` and `reviewedVersion`.** Everything else in D1 stands.
- **Licence policy: `license` must be present and non-empty, is shown verbatim,
  and there is no allow-list.** Every registry with a licence gate reads the
  source; Hearthscale will not. This answers `07`'s Open question 12 outright.
- **Delete the "Reviewed at" badge and show a provenance line instead.** Three
  printed facts — publisher, source (or "source not public"), licence — and no
  claim about safety, which the facts array, the enable card and the sandbox
  carry.
- **The registry keeps a `removed` list and a public `status.json`.** With no
  review, removal is the only lever and transparency is the only substitute for
  it: `status.json` is how an author learns a release was skipped, and the
  Action's commit history is how anyone audits what the registry did.
- **`hearthscale pack` stays the producer and `hearthscale publish` is not built
  at launch.** Raycast's command earns its place by writing a fork and a pull
  request; with no pull request there is nothing left for it to do but attach a
  file, and it would make `gh` a requirement the project does not otherwise have.

## Open questions for Simon

- **Is the redistribution grant acceptable, and who writes it?** Mirroring means
  Hearthscale copies and serves an artifact under whatever licence the author
  chose, including none. Raycast solves this by mandating MIT, Open VSX by a
  signed publisher agreement, Obsidian by hosting nothing. The mirror needs one
  sentence the author accepts at install time of the App, and that sentence is
  legal text, which no plan here writes. **This blocks the mirror — and therefore
  private repositories — not the crawl.**
- **Whose GitHub account owns the registry App, and is it the same one as the
  GitHub *connector* App?** `07`'s Open question 9 already asks whose identity
  registers the connector App. These are different audiences — the connector App
  is user-to-server OAuth for end users, the registry App is server-to-server for
  authors — and the recommendation is two Apps under one identity, but the
  identity is the same open decision and its private key is now on the publishing
  path as well as the credential path.
- **Are app ids global, or namespaced by publisher?** First-come on a global
  namespace means someone can take `notion`, `slack` or `mail` in the first hour
  and no review exists to stop it; the card showing `Published by jane` is the
  only defence. Namespacing changes `AppManifest.id`, whose regex
  (`/^[a-z0-9][a-z0-9-]*$/`) forbids both `/` and `.`, and whose value is the
  folder name under `<data>/apps/`, so it is a contract change and a filesystem
  change, not a registry field.
- **Does the App's installation page carry any conditions at all before the first
  stranger publishes?** Answer 1 says open to everyone; it does not say whether
  the developer policies (no telemetry, no obfuscation, disclosed network use,
  removal on violation) are agreed to, merely published, or dropped. Obsidian's
  wording is the shortest usable model, and removal is the only enforcement
  either way.
- **What does an author see when the source must be private but the marketplace
  shows `facts` from their manifest?** Every disclosure, tool name, tool
  description and network host in `app.json` becomes public on the browse card
  the moment the App crawls the release. That is correct and it is the point —
  but an author who believes "private repository" means "private app" will be
  surprised, and the publishing documentation has to say so in the first
  paragraph rather than the last.
- **Does the trademark check still gate third-party publishing?** `07`'s Open
  question 2 staged strangers behind the SDK publication and the check against
  Blizzard's *Hearthstone*. Open-on-day-one makes that the last remaining gate
  before an unknown author can publish, and its lead time is the longest in the
  plan.
