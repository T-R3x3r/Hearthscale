# Handoff: Avatar (`HearthAvatar`)

## Overview

The five-bar mark as a **character**. Bars 1 and 5 are arms, bars 2–4 the face, two eyes are
punched through bars 2 and 4 as real holes in the gradient plate, and the **bottom edge of all
five bars is the mouth** — per-bar `bot` lifts a foot off the mouth line, so `[5,2,0,2,5]`
smiles and `[0,1.5,5,1.5,0]` frowns. Nothing is ever added to the mark: no eyebrows, no wisps,
no accessories. The one exception is `casting`, where the right arm becomes a wand and throws
four-point sparks that are drawn from the same gradient.

It is the same geometry as `<Mark>` and the same bar maths as `HearthPulse`, one level up:
`HearthPulse` is five bars moving, `HearthAvatar` is five bars *behaving*.

## The single source of truth — read this first

`hearth-face.js` **is** the component. `HearthAvatar.tsx` is a ~140-line React wrapper around
the `<hearth-face>` custom element it defines; the wrapper owns props, the state→preset map,
colour, reduced motion and pointer tracking, and nothing else.

That is deliberate. Animations for this avatar are authored in the design project's **Face Lab**
(`Avatar Face Lab.dc.html`), which drives the very same file. So:

> **Vendor `hearth-face.js` byte-for-byte. Never fork it, never re-derive the maths, never
> hand-edit it in the package.** When a new behaviour or preset is designed, the design project
> ships a new `hearth-face.js` and the React component picks it up with zero code changes —
> new presets appear in `window.HearthFacePresets`, new behaviours in `window.HearthFaceBehaviours`.

The only package-side change a new animation ever needs is one line in `STATE_PRESET` **if**
it should get a semantic product state. Everything else already works via `preset="…"`.

If the build cannot take a side-effect JS import, load it as a plain script instead — the file
is a classic script by design (no module syntax) so `<script src="hearth-face.js">` in the app
shell is a valid alternative. The wrapper waits for nothing: it reads the globals inside effects.

## Fidelity

**High-fidelity.** Geometry, timings, easings, presets and the colour maths are final. The
*state names* and the state→preset map are a proposal — rename freely, but keep one name per
product moment rather than exposing raw preset names to product code.

## Props

```tsx
<HearthAvatar
  state="thinking"      // idle attentive thinking pondering casting happy greeting alert sad asleep
  colorway="ember"      // ember coral rose berry violet sapphire sky teal moss slate
  size={36}             // mark height in px, same units as <Mark height>
  morph={0.75}          // cross-fade seconds between states
  track                 // follow the pointer (only visible on `attentive`)
  label="Hearth"        // omit → aria-hidden decoration
/>
```

Escape hatches, in precedence order: `spec` (a full rig spec, e.g. pasted out of the Face Lab's
Copy JSON) › `preset` (a raw preset name) › `state`. And `stops` (three hex) › `from`/`to`
(two hex, middle derived) › `colorway`.

## States

| State | Preset | Reads as | Use it when |
|---|---|---|---|
| `idle` | `neutral` | resting, breathing | the default in every surface |
| `attentive` | `looking` | eyes travel, head follows a beat later, a smile that comes and goes | the composer has focus; with `track` it watches the cursor |
| `thinking` | `thinkingL` | one hand up, scratching; eyes saccade upward | prompt received, no tokens yet — **this replaces `TypingDots` at avatar sizes** |
| `pondering` | `pondering` | ember travels the bars, eyes withdraw and swim back | a long reasoning or search pass |
| `casting` | `magic` | the right arm is a wand; sparks trail its tip | a tool is running / something is being generated |
| `happy` | `smiling` | laughs in bursts — the mouth line pumps | a run finished cleanly; celebration moments |
| `greeting` | `waving` | raises, swings, drops | first run, empty states, onboarding |
| `alert` | `surprised` | one hard hit, fast ring-out, then a held-breath idle | something unexpected; pair with a `<Notice>` |
| `sad` | `unhappy` | wide thin eyes that slump, long sighs, weight shift | a run failed, the relay dropped |
| `asleep` | `sleeping` | lids shut, head leaned, slow swells, the odd peek | relay offline, device asleep |

Two extra presets ship without a semantic name: `thinkingR` (mirror of `thinkingL` — alternate
sides across turns so consecutive thinks don't look identical) and `wavingLoop` (the arm never
comes down; for a hero that must keep waving).

Every state is **scripted and partly random** — burst timings, which arm, gaze targets, sigh
and peek intervals are re-rolled as they run. Two avatars on screen never sync up, and a long
wait never visibly loops. State changes cross-fade over `morph` seconds from whatever is on
screen, including mid-morph and mid-burst: interrupting is a supported, tested path.

## Colour

Every colorway is the gold fade's own curve applied to a new pair: lightness rides linearly to
the 42% middle stop, chroma bows up ×1.22, hue takes the short arc in OKLCh. Never author a
middle stop by hand — pass `from`/`to` and let `HearthFade.fadeFromTwo` derive it.

`ember` is the brand gold (`#fff0c9 → #ffd074 → #ff9d2e`) and is the default. **The other nine
colorways are for per-identity avatars only** — a user avatar, a persona, a device. The
product's own assistant is always `ember`, and the one-gold-thing-per-view rule still applies.

## Eyes on light surfaces

The eyes are true holes in the gradient plate, so on a dark surface they show the page
through — correct, and the reason the mark reads as one object. On a **light** surface that
would turn the eyes light, which reads as blank rather than as eyes. The rig detects the
effective backdrop (first ancestor with a non-transparent background, across shadow
boundaries) and, when it is light, paints warm near-black `#2a1a0d` plates behind the holes.
It re-checks on `prefers-color-scheme` changes and on theme class changes, so toggling
`<ThemeRoot theme>` is handled with no prop.

Override with the `eye-ink` attribute on the element: any CSS colour forces that ink,
`eye-ink="none"` forces true holes. Only needed for an avatar on an unusual backdrop —
gold, a photo, a coloured card.

## Sizes

| Size | Where |
|---|---|
| 15–20 | inline in a list row, sidebar, composer rail (matches `HearthPulse size={15}`) |
| 28–44 | beside an assistant turn, account chip, settings row |
| 120+ | empty states, onboarding, hero |

Below ~15px the eyes close up — use `<Mark>` or `HearthPulse` instead. The element renders at
`width = size * 62/36`, `height = size * 48/36` with `overflow: visible` (the motion needs the
headroom), so reserve a fixed box in tight rails, the way the composer rail reserves 26px.

## Integration

```tsx
// assistant turn
<div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
  <HearthAvatar size={28} state={isGenerating ? 'thinking' : 'idle'} />
  <div className="chat-markdown">{reply}</div>
</div>

// empty state
<HearthAvatar size={140} state="greeting" label="Hearth" />

// relay down — inside the Notice, not instead of it
<Notice>
  <HearthAvatar size={20} state="asleep" />
  <span>Your Mac mini is offline. Nothing can answer until it wakes.</span>
  <GoldLink href="/devices">Devices</GoldLink>
</Notice>
```

Rules this encodes:

- **One avatar per view.** It is the assistant's presence, not a decoration. A transcript shows
  it once beside the live turn, not on every message.
- The avatar **never carries an error on its own** — `sad` and `alert` accompany a `<Notice>`
  that says what is wrong and offers one remedy. A frowning mark is not an error message.
- `HearthPulse` is unchanged and still owns the composer rail at 15px where there is no room
  for a face. `StreamingIndicator` is unchanged. Use the avatar where a *presence* is wanted,
  the pulse where only *liveness* is.
- `prefers-reduced-motion: reduce` holds the pose and drops the behaviour and the cross-fade —
  states still read, nothing moves.

## Performance

One rAF loop per mounted avatar, writing SVG attributes directly — no React re-renders while
animating. Unlike `HearthPulse` the loop does **not** self-cancel, because `idle` is itself a
breathing animation; the loop stops on disconnect. Keep to one or two mounted avatars.

## Files in this bundle

- `HearthAvatar.tsx` — the production React wrapper. Ship this.
- `hearth-face.js` — the rig: presets, behaviours, colour maths, the `<hearth-face>` element.
  **Vendor verbatim.** Copied from the design project on export; re-copy it, don't patch it.
- `hearth-avatar.js` — the earlier abstract-shape avatar (`mark/flame/ember/spark/fan/wave` +
  nine static face expressions, no arms, no mouth). Superseded by the rig; included only
  because the ten colorway pairs originate here. Do not ship both.

No image or icon assets are used.

## Open question for the package

`HearthFacePresets` / `HearthFaceBehaviours` are currently published as globals so the design
lab can enumerate them. If the package prefers named exports, add an ESM shim next to the file
(`export const PRESETS = window.HearthFacePresets`) rather than editing `hearth-face.js` — the
verbatim-copy rule is what keeps design and code in sync.
