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
| Chat type | `--fs-chat` 14.5px, `--lh-chat` 1.75 (assistant prose) |

Four helper classes ship too: `hs-gold-text` (gradient text), `chat-markdown`
(assistant prose), `hs-stream-tail` and `hs-caret` (the streaming caret).

## 3. House rules the components encode

- **One gold thing per view.** `<Button variant="gold">` is the single primary
  action on a screen. Everything else is `variant="outline"` or `"ghost"`.
  Gold also marks selection (`SegmentedControl`), presence (`StatusDot`) and
  liveness (`StreamingIndicator`) — never decoration.
- **Captions are mono.** Any label under ~11px uses `<MonoLabel>`: uppercase,
  wide-tracked, `--fg3`. Never set a small caption in the UI font.
- **Say what is wrong and offer one remedy.** Blocked states are a `<Notice>`
  holding a `<StatusDot on={false} />`, a sentence, and one `<GoldLink>` or
  `<GoldActionButton>`. No toasts, no banners, no modal errors.
- **Designed-but-unbuilt is shown, not hidden.** `<SettingRow comingSoon>` dims
  the row to 45% and disables it. Ship the surface, admit it is inert.
- **Desktop dialog, phone sheet.** `<Modal>` on desktop; `<Sheet>` below `md`.
  The sheet has no close button on purpose — drag it down or tap the backdrop.
- **Icons come from here only.** 33 glyphs, one 20×20 stroked style. Never mix
  in another icon set; if one is missing, say so rather than substituting.
- **Brand geometry is fixed.** Use `<Lockup>` for mark + wordmark. Never place
  a bare `<Mark>` beside hand-set text.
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
