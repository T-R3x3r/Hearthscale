# Popup / floating-surface style — Hearthscale shell

Default recipe for ALL floating surfaces (tooltips, popovers, right-click/context menus, dropdowns):

- Background: `--tipbg` — dark: `rgba(26,26,30,.28)`, light: `rgba(252,252,253,.28)` (28% opacity, real transparency — content/lines behind must stay readable)
- Backdrop blur: `blur(1px)` only. Never more — heavier blur smears hairlines behind the popup and reads as opaque.
- Border: 1px solid `--tipline` — dark: `rgba(255,255,255,.14)`, light: `rgba(20,20,30,.12)` — the crisp edge line that separates it from the background.
- Inner edge + shadow: `box-shadow: inset 0 1px 0 var(--glossline), 0 5px 16px rgba(0,0,0,.07)` — subtle top highlight plus a soft drop shadow (the composer's `0 8px 28px @ .10`, dialed down).
- Radius: 11px. Padding: 9px 12px (info popups) / 6px with a 2px gap between items (menus) — the gap keeps a selected box and a hovered neighbor from fusing into one blob.
- Text: 11.5px/600 title, 10.5px muted subline. Never dot-separated (`·`) metadata runs.
- Show on hover via opacity transition (.12s); rule needs `!important` to beat inline `opacity:0`.

Reference implementation: the model "Runs locally" popup in `Shell.dc.html` (class `hs-tip`).
