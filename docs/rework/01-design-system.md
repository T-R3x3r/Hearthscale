# 01 The design system

Owner items: S6, S9, S17, S20, S34, S35, S36, S40, S46.

The design system has complete colour, radius, type, depth and motion
tokens (`packages/ui/src/theme.css`). It has no spacing tokens, no row
geometry, no line heights beyond the chat's, and no scrollbar size. Pages
typed the same inset by hand in eleven places, and the rewrite re-typed some
rows without it (#7, #42, #66). About 500 inline presentation values sit on
`hs-*` elements, where no theme can reach them. The old client was not
cleaner in code: it looked consistent because the same inline values were
copied everywhere **(report: design-system-audit §0)**. Going back to old
code alone would bring the drift back. This file makes the rules checkable.

## 1 Tokens

Add to `theme.css`, beside the radius set, and document each in
`.design-sync/conventions.md`. Names are by role, never by value.

| Token                                                                               | Value today (literal)                                    | Role                                                            |
| ----------------------------------------------------------------------------------- | -------------------------------------------------------- | --------------------------------------------------------------- |
| `--pad-row-y`, `--pad-row-x`                                                        | 13px, 18px                                               | inset of every settings and list row                            |
| `--gap-row`                                                                         | 14px                                                     | label to control in a row                                       |
| `--gap-label`                                                                       | 2px                                                      | title to sub-line                                               |
| `--pad-card`                                                                        | 13px 15px                                                | inset of a card in the transcript, a drawer, a notice           |
| `--pad-ctl`                                                                         | 5px 12px                                                 | text button inset                                               |
| `--pad-chip`                                                                        | 1px 6px                                                  | chip inset                                                      |
| `--gap-stack`                                                                       | 8px                                                      | vertical rhythm inside a card                                   |
| `--gap-inline`                                                                      | 6px                                                      | glyph to text                                                   |
| `--lh-body`                                                                         | 1.5                                                      | interface prose (the chat keeps `--chat-lh`)                    |
| `--scroll-size`, `--r-scroll`                                                       | 11px, 9px                                                | scrollbar                                                       |
| `--r-composer`                                                                      | 16px (a design value to set)                             | the composer box                                                |
| `--r-drawer`                                                                        | 14px (a design value to set)                             | a drawer on the composer's top edge                             |
| `--accent-conic`                                                                    | a conic form of `--accent-grad`'s five stops             | the update restart mark (S36)                                   |
| `--focus-ink`                                                                       | a neutral white alpha, in no colourway                   | the focus ring: `--focus` becomes `0 0 0 2px var(--focus-ink)`  |
| `--chip-file`, `--chip-folder`, `--chip-skill`, `--chip-comment`, `--chip-terminal` | soft `color-mix` tints of the status hues into the glass | the chips of the composer (`02-chat.md` §6.6, §8; decision D34) |
| `--sidebar-inset`                                                                   | 14px                                                     | the inset of project members and child sessions                 |
| `--sidebar-rowact-w`                                                                | the width of a row's actions                             | where a sidebar row's hover fade ends (`03-shell.md` §2.6)      |

`--accent-conic` is written wherever `--accent-grad` is written today:
`theme.css`, the bundled colourways
(`apps/desktop/resources/themes/{ember,moss,ocean}/{dark,light}.css`) and the
colourway generator (`apps/desktop/src/shared/colourway.ts`), so a colourway
recolours it.

Clean-up in the same slice:

- `--font-sans` is read in `.hs-menu-section-sub` (`shell.css:2112`); only
  Tailwind's default theme declares it, as the system sans font. Use
  `--font-app`.
- The six bundled colourways write `--mark-hi` and `--mark-lo`; `theme.css`
  and the colourway generator (`colourway.ts`) do not, and nothing reads
  them. `Logo.tsx:41` and `HearthPulse.tsx:390, 400-401` hard-code the gold
  stops. `theme.css` and the generator declare the two tokens, the mark
  reads them, and the literals go.
- `--focus` today is `0 0 0 2px var(--btnhov)` (`theme.css:258`), and every
  colourway tints `--btnhov` with its accent, so the focus ring takes the
  accent. It moves to `--focus-ink`, which no colourway sets (decision
  D15).
- Radius roles are fixed once: buttons and chips `--r-ctl`, rows and
  bubbles `--r-row`, cards, drawers' inner parts and popups `--r-card`, the
  composer `--r-composer`. `.hs-glassbtn` moves from `--r-row` to `--r-ctl`
  so every button has one radius (decision D14). Sidebar session and
  project rows move to `--r-row`.

## 2 Primitives

Every surface uses these; none sets its own geometry. Each has one stable
`hs-*` root class with `data-variant` / `data-tone`, all looks in
`shell.css`, and no `style` prop for looks. They replace the listed
hand-built parts, which are deleted. Each primitive lands in the slice of
its first product caller (`07-order-of-work.md`): R1 builds `Card`,
`InfoRow`, `ToggleRow`, `FactRow`, `Button` and `Label` for the General and
Appearance pages; the others come with the surface that first uses them.

| Primitive                                                                                                                                                                                      | Root class               | Replaces                                                                                                                               |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| `Card` (`solid`, `glass`, `gate`; `gate` is opaque)                                                                                                                                            | `hs-card`                | `PermissionCard`'s shell, `FoldCard`, `FailureCard`, the frames of `DescribedImage` and `UnknownPart`, the Connectors install box      |
| `InfoRow`, `ToggleRow` (exist), `LinkRow` (new: mark, title, sub, value, chevron), `ListRow` (new: title, sub, trailing actions), `FactRow` (moved from `apps/desktop/.../settings/Facts.tsx`) | `hs-setrow` + role class | every hand-built `div.hs-setrow` in App, Memory, Connectors, Permissions, Providers, Facts, Keybindings                                |
| `Button` (`primary`, `secondary`, `ghost`, `danger`; `sm`, `md`)                                                                                                                               | `hs-button`              | `SettingsButton`, `span.hs-glassbtn` presses, the ask card's `Allow` span, onboarding and walkthrough presses                          |
| `Chip` (`tone`)                                                                                                                                                                                | `hs-chip`                | the ask card's chips, the grant right chip, `FileChip`, the subagent chip, `SuggestionChip`, `ModeChip`                                |
| `Kbd`                                                                                                                                                                                          | `hs-kbd`                 | `PermissionCard`'s `KeyChip`, keybinding caps, the panel shortcut chip                                                                 |
| `Label`                                                                                                                                                                                        | `hs-label`               | `MonoLabel`, `hs-menu-section`, the uppercase card headers, `hs-model-label`                                                           |
| `StatusWord` (`ok`, `bad`, `warn`, `info`, `dim`; `live`)                                                                                                                                      | `hs-status`              | `LiveStatus` inside rows (it sets `--fs-md` inline, so a live word is larger than its neighbours), tool, connector and app state words |
| `TextInput` (`text`, `number`)                                                                                                                                                                 | `hs-input`               | `SettingsInput`, the bare `hs-in` field of the context sheet, the connector and provider form fields                                   |
| `Meter` (`ring`, `bar`)                                                                                                                                                                        | `hs-meter`               | the context ring, the download and job progress                                                                                        |
| `AppIcon`                                                                                                                                                                                      | `hs-app-icon`            | the generic cube on every app (`03-shell.md` §13)                                                                                      |
| `GoldGlyph` (`fade`, `conic`)                                                                                                                                                                  | `hs-gold-glyph`          | the flat orange update marks (`03-shell.md` §1)                                                                                        |

`Button`'s literal sizes (`text-[13.5px]`, `py-[9px]`) and `IconButton sm`'s
Tailwind `rounded` (4px) move to tokens. `CodeBlock`, `Modal`, `Notice`,
`TextField` and `Typography` get the same treatment
**(report: design-system-audit §2.16)**.

The rows own the inset: `:where(.hs-setrow) { padding: var(--pad-row-y)
var(--pad-row-x) }`. The zero specificity keeps role classes such as
`.hs-model-card` in charge where they set their own. A raw row can then
never touch the card edge.

## 3 Fonts

- `--font-app` everywhere: labels, captions, chips, buttons, menu sections,
  the model picker, status words, counters.
- `--font-mono` only for machine text: code, commands, file paths shown as
  paths, hashes, keys in `Kbd`.
- No `text-transform: uppercase` and no letter-spacing on labels. Headers
  are sentence case.
- `.design-sync/conventions.md` §4 ("Captions are mono") changes to this
  rule, and `MonoLabel` is deleted for `Label` (decision D13).
- The 20 `font-family: var(--font-mono)` rules in `shell.css` are checked
  one by one against the rule; the pager, `hs-tool-summary`,
  `hs-model-label`, `hs-menu-section` and the harness layer names go to
  `--font-app`. `hs-subagent-agent` (uppercase, `shell.css:1957-1961`) goes
  with the helper strip.

## 4 The brand gold and the status colours

The gold (`--accent`, `--accent-grad`) is for: the mark, the primary action
of a view (Send, Allow once, the primary button of a dialog), which is
`Button variant="primary"`, the update marks, links, and a switch in its
on state (decision D15). Nothing else. Gold is the default theme's accent; a
colourway changes it for all of these at once. The one
`variant="gold"` today (`MarketView.tsx:387-389`) becomes `primary`.

| Where                                                                | Today      | After                                                            |
| -------------------------------------------------------------------- | ---------- | ---------------------------------------------------------------- |
| Terminal caret (`Terminal.tsx:82`)                                   | `--accent` | `--text` with `cursorAccent: --win` (S40)                        |
| Context meter fill (`shell.css:1996`)                                | `--accent` | `--mut`; `--bad` above 90 %                                      |
| Failed, refused status and reason (`shell.css:1013-1017, 1048-1051`) | `--warn`   | `--bad`; interrupted and stopped `--dim`                         |
| Onboarding "done" check (`Onboarding.tsx:106`)                       | `--accent` | `--ok`                                                           |
| Focus outlines, selected tiles (`shell.css:2876`, `3516`)            | `--accent` | `box-shadow: var(--focus)` (on `--focus-ink`, §1), `--selection` |
| Drag insertion pip (`theme.css:930-937`)                             | `--accent` | `--text`                                                         |
| Prompt edit border (`shell.css:910-918`)                             | `--accent` | `--cardb`                                                        |
| Marketplace filter "on" (`shell.css:4715`, `4759`)                   | `--accent` | `--selection`                                                    |
| Server dashboard progress (`shell.css:6242`, `6482`)                 | `--accent` | `--info`                                                         |
| Docs callout default (`shell.css:4203`)                              | `--accent` | `--info`                                                         |
| `--diff-pick`                                                        | gold mix   | `--info` mix                                                     |

The Stop button of the composer is not the brand action: it becomes `--bad`
(T3 does the same), Send stays gold.

## 5 No middle dots

The rule is already in `conventions.md` line 11. Nothing enforced it, and
more than 60 strings break it **(report: shell-regressions §9)**. Each is
replaced by separate spans with a CSS gap (a `Facts` line element in
`packages/ui`), by a comma, by a word ("in", "from", "by"), by parentheses,
or by a sentence. The sweep covers the desktop, `packages/ui`, the Server
dashboard (`apps/inference/shell/ui/src`), the installer UI, both CLIs'
output (`apps/hearthp/src/commands/*`, `apps/inference/hearthd/src/cli/*`),
the api's store pages, the design previews and the docs pages. The lint
rule of §7 keeps it closed.

## 6 Schemes, scrollbars and fonts in every document

Every document Hearthscale serves gets the same base on its root element,
not only on `.hs-shell` descendants:

- `color-scheme: dark` or `light` by the resolved scheme. Nothing sets it
  today, so native controls and scrollbars paint light in a dark window.
- The design-system scrollbar (`--scroll`, `--scrollhov`, `--scroll-size`,
  `--r-scroll`) on the viewport. The second, fallback scrollbar look
  (`theme.css:1185-1196`, 10px, `--cardb`, no hover) is deleted; every
  scroller gets the `hs-scroll` look.
- The documents: the shell, realm pages (`apps/hearthp/src/surfaces/realm.ts`:
  the class moves from `#root` to `<html>`), view documents
  (`surfaces/views.ts`: `<html class="hs-shell hs-view">`), the view host
  (`packages/ui/src/view/host.html`) and the sandbox proxy
  (`packages/ui/src/view/sandbox.html`).
- The resolved scheme comes from one place in the renderer: `ThemeRoot`
  provides it through `useScheme()`. `Shell.tsx:1163` maps "System" to
  light today, which is the cause of #51 and #57. Main keeps its own
  resolver for realms only until realms become `<webview>` guests
  (`03-shell.md` §6); then the renderer's resolver is the only one.

How views get the theme is in `03-shell.md` §5.

## 7 Rules that stop drift

No programmatic tests; lint rules are allowed. They run in `pnpm lint`.

**ESLint** (`no-restricted-syntax`, no new dependency), on
`packages/ui/src/**/*.{ts,tsx}`, `apps/desktop/src/renderer/**/*.{ts,tsx}`,
`apps/inference/shell/ui/src/**/*.{ts,tsx}`,
`apps/installer/ui/src/**/*.{ts,tsx}` (rules 1, 2, 4 and 6 match JSX only,
so they pass over `.ts` files):

1. No look in `style`: `color`, `background*`, `border*`, `borderRadius`,
   `boxShadow`, `padding*`, `margin*`, `gap`, `font*`, `letterSpacing`,
   `lineHeight`, `textTransform`, `opacity`, `outline`. Measured layout
   (`top`, `left`, `width`, `height`, `transform`) stays legal.
2. No `title` attribute on intrinsic elements other than `iframe` (the
   design system has `Tip`).
3. No `" · "` in string literals, template parts or JSX text, also in
   `apps/hearthp/src/commands/**/*.ts`, `apps/api/src/**/*.ts`,
   `apps/landing/**/*.{ts,tsx,mjs}` and `.design-sync/previews/**/*.tsx`.
   The `hearthd` CLI is Rust and has no such rule; its strings are swept by
   hand (R13).
4. No raw `<svg>` outside the icon and picture files (`shell-icons.tsx`,
   `chat-icons.tsx`, `brand-marks.tsx`, `Logo.tsx`, `HearthPulse.tsx`, the
   pictures, `Chart.tsx`, `Diagram.tsx`).
5. No Tailwind literal geometry in class strings (`rounded` without a
   token, `text-[..px]`, `p*-[..]`, `m*-[..]`, `gap-[..]`, `tracking-[..]`,
   `leading-[..]`).
6. No `.toUpperCase()` in JSX text under `shell/` and `chat/`.

Named exceptions by file: `SignInEmail.tsx` (email clients read no CSS
variables), the pictures, the Appearance preview tiles.

**Stylelint** (two new dev dependencies, `stylelint` and the plugin
`stylelint-value-no-unknown-custom-properties`, run by `pnpm lint`) on
`packages/ui/src/*.css`:

- `border-radius` only from `var(--r-*)`, `0` or `inherit`;
- `font-size` only from `var(--fs-*)`, `var(--chat-size)`, `inherit` or
  `em`;
- `font-family` only from `var(--font-app|mono|brand)` or `inherit`;
- `font-weight` only from `var(--fw-*)`, `400`, `normal`, `inherit`;
- no hex or `rgb()` colours outside the token declaration blocks, with one
  named exception: neutral black and white alphas, in either syntax
  (`rgba(255, 255, 255, 0.22)` as in `.hs-tog`, `theme.css:1007-1009`, or
  `rgba(0 0 0 / a)`), for the glass gloss and shade; they carry no hue, so
  no colourway changes them. Every colour with a hue is a token;
- `scrollbar-width` and `scrollbar-color` forbidden (they switch off the
  `::-webkit-scrollbar` rules);
- `no-duplicate-selectors` (it would have caught `.hs-composer-attach` and
  `.hs-subagent-status`, each declared twice);
- every `var(--x)` must be declared (the plugin, with `importFrom` naming
  `theme.css` and the colourway files; it would have caught `--font-sans`).
  A variable set at run time (`--chat-size` and the like) is declared in
  `theme.css` with its default.

The docs typography and the Marketplace hero are marketing surfaces shared
with the site; they get their own tokens in the slice that touches them, or
a named exception until then.

`shell.css` and `theme.css` hold the rules of every surface, so stylelint
cannot be switched on per folder. R1 switches it on for both files, with a
named `/* stylelint-disable */` … `/* stylelint-enable */` region around
each block not yet converted (`/* stylelint-disable -- settings, R9 */`).
Each slice removes the regions of the blocks it converts; R13 removes the
last. The ESLint rules are switched on per folder as each slice converts
it (`07-order-of-work.md`), and for the whole tree in R13.

## 8 Written conventions

- `.design-sync/conventions.md`: the tokens of §1; the primitives of §2; the
  font rule (§3); the gold rule and the status colours (§4); the frame rule
  (`03-shell.md` §11); "a component in `packages/ui` has no look in
  `style`". Its advice at lines 35-36 (inline styles that read tokens, for
  users of the compiled library) is rewritten for realm pages, the one place
  where no theme selects on the elements.
- `.design-sync/config.json`: `componentSrcMap` follows every component
  added or deleted.
- `packages/ui/CLASSES.md`: every class that is renamed, added or deleted.
  A rename is a break for themes, so renames are listed with their new
  name. `hs-tool-line` was re-used by the rewrite for a different element;
  the new transcript classes (`02-chat.md` §3) replace it, and the list
  says so.
- `.design-sync/previews/`: previews for the new primitives and chat parts;
  previews of deleted components go. Of the 19 mapped components that have
  no preview today (report: backlog-review, B49), `AskCard`, `ContextMeter`
  and `HarnessView` are deleted and the chat and composer are rebuilt with
  previews; the rest stay in the backlog line.
- `ArtifactCard` is exported (`packages/ui/src/index.ts:65`) and used
  nowhere; it is deleted in R1.
- Dead CSS from the rewrite that is the old look the owner wants back is
  re-used, not deleted blindly: `hs-composer-status` (the ring slot),
  `hs-panel-shortcut` (the panel key chip), `hs-panel-favicon`.

## 9 Sweep

Each slice that rebuilds a surface also converts it to the primitives and
tokens, and switches the lint rules on for its folder. The last slice
converts what is left (docs view, Marketplace, walkthrough, Server
dashboard, installer UI) and switches the rules on for the whole tree.
