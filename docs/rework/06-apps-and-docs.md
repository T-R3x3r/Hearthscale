# 06 First-party apps and the documentation

Owner items: S23, S27, S30, C3. Issues: #26, #30-#32, #59-#65, #74, #85, #98.

## 1 Where the first-party apps live

The rewritten Ash (5.1.0), Browser (1.0.0) and Schedules (1.0.0) exist only as
scratch folders on this PC (`C:\Users\Bebob\hs-verify\plans\rewrite\build\{ash,browser,schedules}`),
listed by the local test catalogue. Their sources move to repositories under
the owner's account, as every Marketplace listing needs a public source for
the verified build: `T-R3x3r/ash` (exists; its history holds the api 1 app),
and new `T-R3x3r/hearthscale-browser` and `T-R3x3r/hearthscale-schedules`.
The owner approved creating the two repositories, updating `ash`, and
publishing their releases (decision D33). Each slice that changes one of
the apps pushes its source there and publishes a release when its check
passes.

`hearthscale-artifacts` (an api 1 plugin) stays delisted; its preview
renderers come back in the Files panel (`03-shell.md` §4.2).

## 2 Browser

- `show` works: either the plugin declares `show` as `outbound`, or the
  platform lets `surface.command('show')` run from any tool, because showing
  a tab reaches no network. The second is simpler for app authors and is the
  plan's choice (#31).
- `browser_find_text` answers the matched passage with its surrounding text
  and the element numbers near it, not the element list from the top of the
  page (#30).
- The handoff also fires on a sign-in page: a visible `input[type=password]`
  or `autocomplete="current-password"` in the page state, beside the
  bot-check title rule. Its card then says "The page needs you to sign in"
  (S30). The "signed in" origin card is gone with the gate
  (`04-platform.md` §1.3); the plugin stops returning `origins`.
- Google is the default search engine (`app.json`, `search.engine`).
- Answers are shorter: the element list is cut to the visible part of the
  page with a count of the rest, so two calls do not fill a small model's
  window (#32).
- Tool titles are words people read ("Go to a page", "Click on the page"),
  and every tool declares `icon: "globe"`, so the transcript gives it the
  web mark without a table in the platform (`02-chat.md` §4).

## 3 Schedules

### 3.1 The old look

The owner wants the old layout and design (S27). The old UI
(`old/bundled/schedules/ui/src`: `index.tsx`, `List.tsx`, `Detail.tsx`,
`rhythm.ts`, `ui.css`, `client.ts`; React on `@hearthscale/ui`, built with
Vite) is ported **(report: panel-realm-schedules §10a)**:

- Main view: the list page. "Scheduled tasks" with its sub-line, a Create
  button, filters All / Active / Paused / Completed, a search field, rows
  with the target app's icon on a plate, a state dot, the title, one sub-line
  (the rhythm in words and the next run as two spans), and a hover menu (Run
  now, Pause or Resume, Delete with a confirmation). Suggestions as their own
  section with Add and, in the row menu, Dismiss. The empty state "No
  schedules yet. Create one here, or ask an app for one in a conversation."
- A `schedule` panel (many instances, keyed by schedule id) with the detail
  and the "New schedule" form: title, prompt, Details (App, Project when the
  app has projects, Model "Default (Qwen3 4B)"), Frequency (Daily,
  Weekdays, Weekly, Monthly, Once, and Custom, whose cron field sits behind
  an "Advanced" disclosure with the schedule in words above it),
  Notifications (All runs, Failures only, None), Save shown when changed,
  the runs of that schedule, "This schedule is gone." when deleted.
- Narrow layout with a width media query (no `beside` flag).
- The port uses the primitives of `01-design-system.md` §2: `Chip` for the
  old `ModeChip` filters, `Button` for `SettingsButton`, `TextInput` for
  `SettingsInput`, the row family for the hand-built rows.
- The build: the app's own Vite config bundles React and `@hearthscale/ui`
  into `ui.js`, as the old app did. While its source is outside the
  monorepo (§1), its `package.json` names `@hearthscale/ui` as a `link:`
  dependency on the monorepo's `packages/ui`.
- API changes of the port: `client.invoke` for calls, the new record fields
  (`lastRunAt`), outcome words from the new run record, icon URLs under
  `/apps/<id>/ui/`, no " · ".
- Not ported (the new backend has none of them): "Runs in: one chat,
  continued", Stop for a running fire, declared schedules (decision D23).
  Suggestions made by Schedules itself take the place of declared
  schedules (§3.2).
- New glyph roles in `shell-icons.tsx`: `PauseGlyph` (`pause-fill`),
  `PlayGlyph` (`play-fill`), `RunGlyph` (`flashlight-fill`).

### 3.2 It works, for any app

Generic fixes; no app id in code (S27):

- The backend's `set` accepts `notify`, `model`, `project` and `once` (today
  only title, prompt, spec, timezone and enabled); `invoke.choices` answers
  the model the app would use, from `models.complete`'s resolved card
  (`04-platform.md` §8), for "Default (Qwen3 4B)".
- Every optional string of Schedules' own tool schemas (`app`, `project`,
  `model`) is the last property: the PrismML build breaks tool-call JSON
  when an optional string comes before another property
  (`05-server-and-providers.md` §5). This is Schedules' own schema, not a
  platform workaround (D22).
- **Suggestions of its own** (decision D23). When the set of apps changes
  and once a day, the backend reads `ctx.apps.list()` (each app's name,
  description and whether it has an agent) and the schedules it holds, and
  asks the model through `models.complete` with a JSON schema for up to
  three useful recurring tasks for the apps with an agent. Each answer is a
  suggestion like one an agent makes: it waits in the Suggestions section
  with Add and Dismiss, and a dismissed one is not suggested again. No app
  declares anything, and the only core change is `description` in
  `apps.list` (`04-platform.md` §14).
- `resolveApp(run, named)` for `create`, `suggest`, `invoke.create` and
  `update`: the candidates are the enabled apps with an agent, from
  `ctx.apps.list()`, not Schedules itself. No name: the first app on the
  call chain that is a candidate; none, a refusal "Name the app the
  conversation starts in". A name: match an id, else a display name ignoring
  case. No match: a refusal with the choices in words, so the model retries.
- The tool schema: `app` is "the id of an installed app with an agent; leave
  it out to run in your own app" (decision D24).
- The description gives the every-minute and every-hour examples again; the
  answer states the schedule in words with its next local run ("Scheduled
  "Drink water" every hour at minute 0, in Ash. Next run today at 15:00."),
  so a wrong spec shows (#61). The list rows use the same words ("Every hour,
  in Ash"), never cron text or an agent key (#62); an app name that no app
  has is refused at create time (#63). `rhythm.ts`'s `words()` moves into the backend
  for this and for the list.
- A schedule whose app is gone or disabled at fire time: the run is recorded
  as failed, one notification says so, and the schedule is switched off with
  the reason on its row. It does not fail every hour.
- Run titles use the local time of the schedule's zone ("Plant check, 25
  Sept 2026, 14:04"; #64).
- The form's notification choice is sent; a notification's body says what
  the run answered or why it failed; a click opens the run's conversation
  (`04-platform.md` §14; #65).

## 4 Ash

- `contributes.corePanels: ["browser", "files", "diff", "terminal"]`, in
  R10 with the opt-in rule (`03-shell.md` §4.7).
- `roots` keeps `memory`; the `memory` tool replaces file writes for notes.
- The system prompt names the memory tool. It says nothing about Windows
  paths: `bash`'s description says it on Windows only (`04-platform.md`
  §10 item 9).
- `recommends: ["browser"]` stays; the Marketplace's install dialog offers it.
- A version bump per contract change, published with the owner's go-ahead.

## 5 Test apps

The local catalogue's test packages (Notebook, Scratch Post, Scratch Note,
Picture, Scratch Echo) follow the contract changes. Each change lands in the
slice whose check uses it:

- R2: the Scratch Post view sends the button's label with the activation.
- R5: the Scratch Post view loses its "display mode" debug note, shows its
  "Open in the sidebar" button only when inline, and declares `fullscreen`
  for a second view that opens over the inner window.
- R12: what is left (version bumps, the manifests' icons).

## 6 Developer docs

- `developers/apps/manifest.md`: no `markdown` main kind (S23, C3);
  `corePanels` as an opt-in list; the panel `icon`.
- `developers/apps/agent.md`: the `/` skill menu is real again (#98); the
  `memory` tool.
- `developers/apps/ui.md`: realm pages are `<webview>` guests; a narrow
  layout by media query; `RealmSlot.session` and `chat.open`.
- `developers/apps/views.md`: how a view gets the theme (the design-system
  classes, or the SDK's standard variables); declared display modes; the
  title.
- `developers/apps/permissions.md`: the level of the conversation's app;
  what asks at each level; the view button label.
- `developers/reference/surface.md`: `show` from any tool; no origin card.
- `developers/apps/models.md`: the effective choice.
- `developers/apps/jobs.md`: job progress with the call.
- `developers/extensions/connectors.md`: the connector's display name.
- The Help map (`shell/docs/map.json`) for every changed settings page.
- A dev build can read the docs from a local site: `HEARTHSCALE_DOCS_ORIGIN`
  (like `HEARTHSCALE_MARKET_URL`), so Help can be checked before a deploy
  (#74).
- The link check (backlog B44): `apps/landing/scripts/prerender.mjs`, after
  it writes the pages, reads every link and image of the Markdown twins and
  `llms.txt`, and every target of the client's `shell/docs/map.json`, and
  fails the build with the list of targets that resolve to no page, anchor
  or file.

## 7 User docs

Pages under `apps/landing/docs/app/` for: the composer (level, model, ring,
attachments, `/` and `@`), approvals in the composer, pictures and the
lightbox, updates (background download, install at quit, restart now), the
sidebar's projects and dragging, Providers with LM Studio and Ollama, memory, the
Files panel's previews. New figures are captured from the real client after
the slices land.

## 8 Licences

`THIRD-PARTY-NOTICES.md` already carries T3 Code's full MIT notice (lines
95-124). The sentence that names what was taken is extended: the transcript's
work-log derivation and grouping, the turn fold, the activity rows, the
composer surface and its drawers, the approval and question panels, the
command menu, the context ring, the model picker layout, and the image
lightbox with zoom. The stale `@assistant-ui/react` line goes.
