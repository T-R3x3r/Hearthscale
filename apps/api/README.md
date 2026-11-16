# Hearthscale account and directory API

Express serves the site, Better Auth, device linking and the marketplace.
`pnpm --filter @hearthscale/api dev` loads the root `.env`. Authentication
requires `DATABASE_URL` and `BETTER_AUTH_SECRET`; email sign-in also requires
`RESEND_API_KEY` and a verified `MAIL_FROM`. `PUBLIC_URL` must be the browser
origin. Set `FRONTEND_DIST` to the built landing site to serve the site,
`/account`, `/link/<id>`, `/openapi.json`, `/.well-known/api-catalog` and
the Marketplace's pages, which are filled from the live catalogue on every
request. The site's pages and their addresses, in every locale, come from
the build's `pages.json`. Every page is also Markdown at its address with
`.md` appended, and at its own address for a request that ranks
`text/markdown` first; a missing page answers 404 in either form, and in
HTML in the words of the locale whose folder the address is under.

Every page of the site and the Marketplace's pages carry the Content
Security Policy of `src/csp.ts`: the site's own scripts and its inline
scripts by hash, inline styles, pictures from `data:` and any `https:` host,
and requests to the api and to `POSTHOG_HOST` (with its assets host for
PostHog Cloud EU), where the site's analytics send.

`src/market/` is the Marketplace's registry: a five-minute poll of each
publisher's GitHub releases (`GITHUB_TOKEN`), an hourly count of how many
times GitHub served each entry's zips over every release, the scan that
withholds a failing version, and build verification in `GITHUB_VERIFY_REPO` through
the GitHub App (`GITHUB_APP_SLUG`, `GITHUB_VERIFY_TOKEN`). `/api/reports`
stores the Servers' daily performance reports, one row per model, and
`/api/install-reports` the report the Windows installer sends of a failed
installation when the person presses Send report, one row per report,
answering 201.
`/api/market` answers each entry with that count as `downloads` and the
mean and count of the accounts' ratings as `rating`, at the newest release
the Hearthscale named in `?hearthscale=` runs: the listed one, or one it
replaced, kept in `market_release`. A read without a version is a client
before 0.4.0 and gets only releases with no lowest version; the store's
pages and `/api/market/<id>` show the listed release. A signed-in account
gives an entry one to five stars through `/api/market/<id>/rating`, and
the entry's publisher rates none of their own. The three public reads,
`/api/market`, `/api/market/<id>` and `/api/market/<id>/versions`, take
300 calls a minute from one IP address and name that limit and what is
left of it in the `RateLimit-Policy` and `RateLimit` fields.

`/api/telemetry` takes batches of usage events from the desktop clients
and the Servers, checks each against `@hearthscale/contract`'s
`telemetry.ts`, refuses the ones that do not fit by id, and forwards the
rest to PostHog's batch capture (`POSTHOG_HOST`, `POSTHOG_PROJECT_TOKEN`)
with the event's id as PostHog's `uuid`, the country from Cloudflare's
`CF-IPCountry` and no address. It answers 503 when PostHog is not
configured, cannot be reached, fails or takes more than 10 seconds, and the
sender keeps its batch. The api's own events (`account_created`,
`signed_in`, `device_linked`) wait in `telemetry_outbox` until PostHog
takes them, across an outage and a restart. An account's events, and the
`account.id` the directory answers its devices, carry the account's usage
id (`usage_id`, made at its first read by `src/telemetry/usage-id.ts`),
never the account's own id. Deleting the account deletes its usage id and
its events still in the outbox, so nothing links the sent events to the
account. For a local run,
`node tools/mock-posthog.mjs` stands in for PostHog.
`/api/enterprise/request` mails an organisation's request to `MAIL_TO`, and
`/api/docs/feedback` keeps a reader's vote on a page. The `/api/admin`
routes list accounts and roles for `ADMIN_EMAILS`. Social sign-in reads the
`GOOGLE_*`, `GITHUB_*` and `HUGGINGFACE_*` client ids and secrets.

The specimen of the typeface Hearthscale Rebellion is every request for
`font.` + `PUBLIC_URL`'s host (`font.hearthscale.com`): the built site's
`font.html` at `/`, its assets, the download under `/downloads/` and the
icons, under a Content Security Policy of the page's own inline scripts
(`src/routes/font.ts`). Every other path on that host is missing.

The usage dashboard is every request for `admin.` + `PUBLIC_URL`'s host
(`admin.hearthscale.com`), and that host gets nothing else but the
stylesheet under `/ui`: eleven pages the api draws from
`@hearthscale/ui/server` (`src/routes/dashboard.tsx`, one module per page
in `src/dashboard/`), for admins only. Each page reads PostHog's query API
with HogQL (`POSTHOG_APP_HOST`, `POSTHOG_PROJECT_ID`,
`POSTHOG_PERSONAL_API_KEY`, which no response carries), the Accounts page
also the accounts from Postgres, and keeps each answer five minutes. The
pages count devices, not installations or Servers: each installation and
Server takes the `device_id` it sent last (`src/dashboard/scope.ts`), one
that never sent one is in no figure, and the figures leave out the devices
in `hearthscale.excluded_device` and every device that sent an admin's usage
id. The Devices page lists every device, each whole at `/devices/<id>`,
with forms that post to `/devices/<id>/exclude` and `/devices/<id>/include`.
The Model performance page reads the daily performance reports of the
last 30 days from Postgres. A report names no device, so a row is left out
when its processor, memory and largest graphics device match those an
excluded device's Server started with last.
On a world map by country, the Usage page shows the devices by
the country Cloudflare names, and the Website page the site's visitors by
the country of their browser's time zone; a count of visitors over more
than a day adds up each day's visitors, since PostHog gives a visitor a
new id each day. A setting unset, the pages answer 503 in words; PostHog
unreachable or refusing, 502 with its reason. The Marketplace page lists
every listing from Postgres with its state, downloads, rating and last
scan, and the installs and removals PostHog counted where it can read
them; its buttons are forms that post to `/marketplace/<id>/<verb>`
(feature, unfeature, scan, remove after a page that asks, restore), which
refuse a post whose `Origin` is not the dashboard's (`src/market/admin.ts`).
The Install reports page groups the install reports by stage and sentence,
the most frequent failure first, then lists the newest 100, each whole at
`/install-reports/<id>`. Each report is also one jsonb value in
`hearthscale.install_report.report`, so a question the page does not ask is
one query, for example the reports where a runtime library on the path is
32-bit, or those of one antivirus product:

```sql
select received_at, stage, message from hearthscale.install_report
where report @> '{"libraries": [{"path": [{"state": "32-bit"}]}]}';
select received_at, stage, message from hearthscale.install_report
where report->'system'->'antivirus' ? 'Avast Antivirus';
```

A visitor with no session goes to the site's `/account`, which
returns to the dashboard after the sign-in: the session cookie reaches the
dashboard only through `SITE_DOMAIN`, so without it the dashboard says so
instead of sending the visitor round. Browsers keep no cookie for
`Domain=localhost`; locally, run the site as `hearthscale.localhost` with
that `SITE_DOMAIN` (`.env.example`). The stand-in `tools/mock-posthog.mjs`
answers the dashboard's queries over the events it keeps.

The public email routes are `/api/sign-in/code`, `/api/sign-in/verify` and
`/api/sign-in/link` (link inspection only). Better Auth's raw email OTP and
password routes are not public. Codes expire in ten minutes, allow three
wrong attempts, and share consumption with the confirmed email link. A
database advisory lock serializes replacement and verification across API
processes. Its one-connection pool is separate from the auth adapter pool;
sharing the pool can deadlock while waiting for an adapter connection.

Passkeys come from Better Auth's passkey plugin and only sign in to an
account that exists: the account page adds and removes them, and adding one
needs a sign-in from the last ten minutes (`freshAge`). Each is a resident
key, so the sign-in page offers one before it knows the account, and is
named after its password manager when its AAGUID says which. A passkey
signs in only when its device verified the person (a fingerprint, a face or
a PIN), since the plugin itself accepts an assertion without it. A passkey
is bound to `PUBLIC_URL`'s host: a change of host strands every passkey.

Email signup creates a verified account with an empty name. The account page
collects a name through the authenticated `/api/sign-in/name` route, which
accepts 1–80 trimmed characters. Device approval requires a nonempty name.
OAuth-provided names already satisfy this step.

Mail is durably queued with encrypted contents and Resend idempotency keys.
New messages wake the local worker immediately. Ready deliveries are spaced
by at least 500 ms; an idle worker polls every five seconds. The worker deletes
delivered or expired payloads and retries every 30 seconds.
Limits persist through restarts: 60-second email cooldown, 5/hour and 10/day
per email, 10 send requests and 30 verification attempts per IP per 15 minutes,
10 auth emails per IP per day, 90 auth emails per UTC day and 2,700 per UTC month. Reservations are conservative:
a failed delivery still uses its allowance. Other Resend senders share the
provider's free-plan allowance; this service does not change the Resend plan.
Limited requests return 429 for new and existing email addresses alike. A
refused resend preserves the current code and displays the limit message.

Web sessions last 90 days, renew daily with activity and need ten-minute
freshness for account deletion. A linked device's token reads the directory
for a year from the link, or until the device is unlinked or revoked; it
stays in the OS keychain until the daemon reads a 401 with it. Re-linking
starts the year again, and web sign-out does not unlink the device.

The API trusts only loopback proxies. Caddy trusts the local Cloudflare Tunnel
for `CF-Connecting-IP` and replaces the upstream `X-Forwarded-For` with the
resolved client address; without this, tunnel users share the proxy's IP limit.

A device links itself with `POST /api/link/start`, opens
`/account?returnTo=/api/link/<id>` in the browser and polls
`POST /api/link/complete` with its code verifier and signature. A link lives
ten minutes from its start in the api's memory; once completed, it stays
`linked` for the rest of that time and can be neither approved nor completed
again. `GET /api/link/<id>` leads to the site's approval page, `/link/<id>`,
which reads the link from `GET /api/link/<id>/state` and approves it with
`POST /api/link/<id>/approve`. Both answer a `state`: `pending`, `approved`,
`linked`, `expired`, `signed-out` or `refused`. Only an account with a name
reads or approves a link. The approval checks the browser origin, disables
caching, and refuses to overwrite an existing approval.

The two programs of one computer are **partners**. A program whose partner
is linked starts its link with `partner`, the partner's endpoint id, and the
partner approves it with no browser, for its own account:
`POST /api/link/<id>/approve-device` with its device token and
`{ "signature" }`, its ed25519 signature over
`hearthscale-approve:<id>:<the link's endpoint id>`.
It answers the same `state` words, and `403 refused` unless the link names
the caller as partner, the kinds differ, the signature verifies and any
live partner of the caller is the link's endpoint or of the link's kind.
It is throttled per device, and per address for unknown tokens. Completing
such a link makes each row's `partner_id` name the other, revokes the
approver's old partner of the link's kind on another endpoint (a Server set
up again with a new key replaces its old row), and burns the link (410)
when the approving row is no longer live on the approving account; a link
the page approves clears the row's. The page reads and
approves no link that names a partner, and a link another account approved:
both are `403 refused`.

`GET /api/directory/devices` writes nothing and keeps no record of when a
device is used or online; the programs learn that from each other over
iroh. Every listed device carries `partner`: the partner's endpoint id while
both rows are live and each names the other, else null.
`DELETE /api/directory/device` revokes the row and clears its `partner_id`.

The account page lists and removes the person's computers under the session:
`GET /api/account/devices` answers
`{ computers: [{ devices: [{ endpointId, kind, name }] }] }`, the
live devices oldest first, a device and its partner as one computer, and
`DELETE /api/account/devices/<endpointId>` revokes that device and its
partner (`{ ok: true }`, 404 for no live device of the account, 401 with no
session, 403 for an Origin that is not the site's).

Verify through the real `/account` UI and a real mailbox. Never print codes,
encrypted links, queue payloads, session cookies or provider credentials in
logs.

## Recommended models

`POST /api/models/recommend` answers a Server with the models that suit the Server's
device, from `model_offer` and `model_setting`. The question needs no account,
and nothing of it is stored. `models/rank.ts` offers a row at the variant the graphics
card holds whole by `modelFit` of `@hearthscale/contract`, the rule the Server's
window shows beside every model, and a text model only at the speed floor. A row
the card holds no variant of whole is offered as the same device with no graphics
card would be: at the processor's rate, within half of system
memory, a text model at its best variant there and any other at its smallest, and
only where its admin floor of graphics memory asks for none. A graphics card so
never takes away a row. It then orders by an admin's pin, the quality score and the release.
The answer's `estimatedSpeeds` holds the writing speed the ranking estimates for each text
model it offers, which the site's `/what-can-i-run` shows where no measured speed stands.
`models/refresh.ts` runs once the migration succeeds and once a day. It puts in each
piece of `models/first-data.json` whose `version` is newer than the one the database
took in: a row by its id, a part by its file and the ranking by its key, each version
recorded under `seeded`. Raise a piece's `version` with every change to it, or a
database that took the piece keeps the old one. A piece an admin changed on the
dashboard is marked `edited` and stays as the admin left it, and the dashboard offers
Take first data where the first data holds a newer version of it; a piece an admin
deleted stays out. A row the first data replaces keeps what the refresh read of it
until the refresh reads it again. The refresh then reads the files of the rows a
person or the first data added, then reads `canirun.ai`, finds each text model's
GGUF on Hugging Face and reads the files of those rows. The route answers 503 until a refresh has read the
first rows' files, and a Server asks again 5 minutes after a failure. Every answer
states the ranking's `contextTokens`, the context a chat model must hold: the first
turn of the shell's default app as measured on a real run. Each Server checks its
chat rows at that context with its own fit tool and offers only those it holds.
The dashboard's Recommended models page changes the data, this figure included. A pin, a hidden row, a floor and a licence survive a
refresh. canirun.ai limits how fast it is read, so a run of refreshes soon answers
429; a refresh that reads nothing from it leaves its rows as they are.

The same answer holds `usualParts`, from `model_part`: for each model family and
companion role, the files that family usually loads, ranked, each pinned to a
revision and a sha256, with the licence the repository states. `models/license.ts`
reads that licence's name and judges it, for the refresh job and for a part alike;
where a licence's text limits commercial use and its name does not say so, the data
marks it, and the dashboard's Licence button turns the mark over. No refresh touches
the parts. A gated repository is refused when
a part is added, because a person with no token could not download the file. The
first data comes from stable-diffusion.cpp's docs, and `family` is the Server's own
name of the family (`hearthd/src/diffusion_families.rs`).

`GET /api/models/measured` publishes the writing speeds of the daily performance reports
for `/what-can-i-run`, as `MeasuredSpeedsAnswer` of `@hearthscale/contract`: for each
model and quantization, the median over the computers of one group, no graphics card of
their own, a band of graphics memory or one graphics card, and only a group that at least
five computers stand on in the last 30 days. A report names no device, so a computer is
its processor, memory and largest graphics device, and the reports of the devices the
dashboard leaves out stay out by the same match. `models/measured.ts` reads them once the
migration succeeds and once an hour, so a request never waits on PostHog; the route takes
300 calls a minute from one address, answers 503 until the first read succeeds, and may
be kept 10 minutes.
