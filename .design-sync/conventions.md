# Building with Hearthscale

Hearthscale is a local-AI product: people run a model on their own machine and
talk to it from the browser. The interface is quiet and dense — one accent
colour, no decoration, and it never pretends work is happening somewhere it
isn't. Every state the product can be in has a designed, honest presentation.

## 1. Wrap everything in `<ThemeRoot>` — nothing is styled without it

Every colour, radius and font in this system is a CSS custom property defined
on the `.hs-app` class, which **only `<ThemeRoot>` renders**. A component
mounted outside it inherits nothing and paints as unstyled browser default.

```jsx
<ThemeRoot theme="system" style={{ minHeight: '100dvh' }}>
  {/* the whole app */}
</ThemeRoot>
```

`theme` is `"system"` (default, follows the OS), `"light"`, or `"dark"`. Use one
root for the whole app, never one per screen. Both palettes are complete — never
hand-write a dark-mode override.

## 2. Style with the tokens, not with new utility classes

`styles.css` is a **compiled** stylesheet: it contains the exact utilities this
library's own components use and nothing more. A utility class you invent will
not exist. So for your own layout and glue, use inline styles that read the
tokens:

```jsx
<div style={{ display: 'flex', gap: 12, padding: 20, background: 'var(--panel)',
              border: '1px solid var(--line)', borderRadius: 'var(--r-lg)' }}>
```

The full vocabulary — use these names exactly:

| Group | Tokens |
|---|---|
| Surfaces | `--bg` (page), `--side` (sidebar), `--panel` (raised), `--panel2` (recessed), `--bubble` (user message), `--hover` |
| Lines | `--line` (hairline), `--line2` (control border) |
| Text | `--fg` (primary), `--fg2` (secondary), `--fg3` (muted/captions) |
| Accent | `--gold` `#ff9d2e`, `--gold2` `#ffd074`, `--grad` (the gradient fill), `--goldink` (text **on** gold) |
| Danger | `--danger`, `--danger-soft` (its hover tint) |
| Shape | `--r-sm` 6px, `--r` 8px, `--r-lg` 12px, `--shadow` |
| Type | `--font-app` (native UI stack), `--font-mono` (JetBrains Mono) |
| Chat type | `--chat-size` (the conversation body size, set by the desktop) |
| Glass | `--gs` (the glass factor, -1..1), `--glassrgb`, `--glassa`, `--glass`, `--wino`, `--panergb`, `--pane`, `--gloss`, `--glossline`, `--grain`, `--glimmer` |
| Shell surfaces | `--win`, `--winb`, `--card`, `--cardb`, `--sline`, `--barbg`, `--wshadow` |
| Shell text | `--text`, `--mut`, `--dim`, `--capt` (the caption glyphs) |
| Shell states | `--hov`, `--act`, `--btnhov`, `--ok`, `--warn`, `--bad` |
| Shell accent | `--accent`, `--accent-ink`, `--accent-grad`, `--accent-grad-off`, `--accent-shadow` |
| Bubbles | `--bubu`, `--bubut` (the user bubble and its text), `--buba`, `--bubat` (the assistant's) |
| Tips | `--tiprgb`, `--tipa`, `--tipbg`, `--tipline` |
| Scroll | `--scroll`, `--scrollhov` |
| Brand | `--font-brand` (the wordmark's face; it never follows the interface font) |

One helper class ships too: `hs-gold-text` (gradient text). The tokens from
`--gs` down are the desktop shell's, defined on `.hs-shell`; the rest are
`.hs-app`'s.

### Icons

Every icon in the product is a **Remix Icon** — https://remixicon.com/
(Apache-2.0). The shell's vocabulary is `packages/ui/src/shell-icons.tsx`,
where each glyph names its icon by the name shown on remixicon.com; the
paths come from the `remixicon` package through `scripts/remix-icons.mjs`.
Fill variants by default, line variants where a lighter mark reads better;
the names in `shell-icons.tsx` are the record of which. A new mark is picked
on remixicon.com and named there; nothing is
drawn by hand. The four sidebar and panel marks are the shell's own
rectangles, and the window's caption glyphs, the session status mark and
the brand are not icons.

### The shell scope

The desktop shell is a second, complete palette on the `.hs-shell` class —
glass over a colour-blob field, with a solid inner window floating on it. It
is what the shell primitives (`MenuSurface`, `Tip`, the Remix Icon glyphs)
read, so a preview that uses them wraps its stage in a `.hs-shell` div. A
community theme restyles the product by overriding these, and nothing else:

| Group | Tokens |
|---|---|
| Sheet | `--bg`, `--fadeL` (the colour blobs), `--glass`, `--gloss`, `--glossline`, `--grain`, `--barbg` |
| Inner window | `--win`, `--winb`, `--wshadow`, `--line`, `--card`, `--cardb`, `--sline` |
| Ink | `--text`, `--mut`, `--dim`, `--capt` (caption symbols) |
| States | `--hov`, `--act`, `--btnhov`, `--scroll`, `--scrollhov` |
| Accent | `--accent`, `--bad`, `--glimmer` |
| Diff | `--diff-add`, `--diff-add-gutter`, `--diff-del`, `--diff-del-gutter` — mixed from `--ok` and `--bad`, so recolouring those recolours a patch |
| Bubbles | `--bubu` / `--bubut` (user), `--buba` / `--bubat` (assistant) |
| Popups | `--tipbg`, `--tipline` |

Shell helper classes: `hs-md` (markdown prose), `hs-doc` (a documentation article's prose), `hs-scroll` and `hs-tabscroll`
(scrollbars), `hs-tipwrap` (hover host for a `<Tip>`), `hs-utilbtn`,
`hs-glassbtn`, `hs-hovbox` / `hs-hovbox-ink` / `hs-hovink` / `hs-hovmut`
(hover fills), `hs-boxsel` / `hs-boxact` (held states), `hs-stitle` (the
session-title fade), `hs-jump` (the scroll-to-latest button).

## 3. House rules the components encode

- **One gold thing per view.** `<Button variant="gold">` is the single primary
  action on a screen. Everything else is `variant="outline"` or `"ghost"`.
  Gold also marks selection (`SegmentedControl`), presence (`StatusDot`) and
  liveness (`HearthPulse`) — never decoration.
- **Captions are mono.** Any label under ~11px uses `<MonoLabel>`: uppercase,
  wide-tracked, `--fg3`. Never set a small caption in the UI font.
- **Say what is wrong and offer one remedy.** Blocked states are a `<Notice>`
  holding a `<StatusDot on={false} />`, a sentence, and one `<GoldLink>` or
  `<GoldActionButton>`. No toasts, no banners, no modal errors.
- **Designed-but-unbuilt is shown, not hidden.** `<SettingRow comingSoon>` dims
  the row to 45% and disables it. Ship the surface, admit it is inert.
- **Desktop dialog, phone sheet.** `<Modal>` on desktop; `<Sheet>` below `md`.
  The sheet has no close button on purpose — drag it down or tap the backdrop.
- **Icons come from Remix Icon only.** The shell's vocabulary is
  `shell-icons.tsx`: Remix roles on a 24-unit box, fill variants by default,
  plus the four sidebar and panel rectangles on a 20-unit box. The
  transcript's tool marks are a second vocabulary in `chat-icons.tsx`, Remix
  line variants under their own roles, replaced on their own by a drop-in
  set's `chat/` folder; `icons.tsx` is the landing's 20×20 stroked set. Never
  mix in another icon set; a missing mark is picked and named on
  remixicon.com, never substituted.
- **Brand geometry is fixed.** Use `<Lockup>` for mark + wordmark. Never place
  a bare `<Mark>` beside hand-set text.
- **One kind of tooltip.** Every hoverable control that needs a label hosts a
  `<Tip>` inside an `hs-tipwrap` element. Never set a `title` attribute: the
  browser draws that one itself, in no theme and on its own timing, and the
  two kinds side by side read as a bug. The system's window buttons are the
  one exception, and only because their tooltip cannot be turned off.
- **Corners are small and constant.** 6px for controls, 8px for rows, 10px for
  marks and openers, 12px for cards, windows and popups. Never a pill, never a
  radius scaled to the element.
- **Scrollbars are furniture.** `hs-scroll` gives a neutral thumb on
  `--scroll`, brightening to `--scrollhov`, inset from its track and carrying
  no stepper arrows. Setting the standard `scrollbar-width` or `scrollbar-color`
  anywhere makes Chromium drop every `::-webkit-scrollbar` rule, so the shell
  styles the pseudo-elements only.
- **Caption symbols are the system's, drawn by us.** On Windows the window
  controls are the OS's — that is what Snap Layouts reads — but the overlay
  paints no symbols, so `WinMinGlyph`, `WinMaxGlyph`, `WinRestoreGlyph` and
  `WinCloseGlyph` are the only ones there and light one at a time on `--capt` →
  `--text`. They stroke a whole device pixel, as the system does, and the close
  cross copies the mark the system paints over its own hovered button.
- **Class names are public API.** Every component's root carries a stable
  `hs-*` class, with `data-variant` / `data-size` / `data-tone` / `data-state`
  hooks where an enum prop selects styling. Community themes target these
  selectors, so they never change casually — a rename is a breaking change.

## 4. A representative screen

```jsx
<ThemeRoot theme="system" style={{ minHeight: '100dvh' }}>
  <PageHeader title="Devices" relayStatus="connected" />
  <div style={{ maxWidth: 840, margin: '0 auto', padding: '40px 28px' }}>
    <PageTitle lead="Machines running the Hearthscale client. Models on these answer your chats.">
      Your devices
    </PageTitle>
    <Card flush>
      <ListRow>
        <StatusDot on ring />
        <div style={{ flex: 1, minWidth: 180 }}>
          <p style={{ margin: 0, fontSize: 14.5, fontWeight: 600 }}>Mac mini (living room)</p>
          <p style={{ margin: '3px 0 0', fontSize: 12.5, color: 'var(--fg2)' }}>
            Online now · Apple M2 Pro · 32 GB
          </p>
        </div>
        <Button size="sm" icon={<RenameIcon />}>Rename</Button>
      </ListRow>
    </Card>
  </div>
</ThemeRoot>
```

Read `styles.css` and its imports before styling anything unusual — the
compiled theme is the authority, and each component's `.prompt.md` carries its
real props.
