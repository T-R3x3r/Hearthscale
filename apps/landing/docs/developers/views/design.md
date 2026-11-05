---
title: Design your views
description: Use Hearthscale's spacing, type, colour, corners, depth, motion, parts, icons and words in every view, and lay out each view to suit your app.
---

A view has two layers. Its **styling** is Hearthscale's in every app: the
tokens, the kit's parts and `hs-*` classes, Remix Icon and the product's
words. Its **layout** follows the kind of app: a list of notes, a canvas
with tool panels, or a timeline of tracks. This page gives the rules of
the first and the common patterns of the second.

Every rule here comes from the design system that draws Hearthscale's own
window. Follow it and your view takes the user's theme, colourway, colour
scheme and density with no work of its own. The tokens are listed on the
[tokens](/docs/developers/themes/tokens) page and the classes on the
[classes](/docs/developers/themes/classes) page.

## The styling every app keeps {#styling}

### Space {#space}

`--space` is the unit of every length, 4 px in the built-in look. Write each
inset, gap and size as a count of it, or as a token made from it:

```css
.notes-bar {
  display: flex;
  align-items: center;
  gap: calc(var(--space) * 2);
  padding: 0 calc(var(--space) * 3.5);
}
```

A theme that changes `--space` changes the density of the whole window, your
view included, only if your lengths are counts of it. Use `var(--bw)` for a
hairline. Never write a length in pixels.

| Token                                             | Built-in      | Between or inside                             |
| ------------------------------------------------- | ------------- | --------------------------------------------- |
| `--gap-page`                                      | 24 px         | The blocks of a page.                         |
| `--gap-row`                                       | 14 px         | A row's text and its value.                   |
| `--gap-stack`                                     | 8 px          | The stacked parts of one block, such as rows. |
| `--gap-inline`                                    | 6 px          | A mark and its label, and two chips.          |
| `--gap-label`                                     | 2 px          | A title and the line under it.                |
| `--pad-card`                                      | 13 15 px      | A card's inset.                               |
| `--pad-row-y`, `--pad-row-x`                      | 13, 18 px     | A row's inset.                                |
| `--h-ctl`, `--h-ctl-md`, `--h-ctl-lg`             | 30, 36, 44 px | A control's height.                           |
| `--icon-ctl-sm`, `--icon-ctl-md`, `--icon-ctl-lg` | 22, 30, 38 px | An icon button's side.                        |

### Edges {#edges}

A view starts at the edge of its frame, with no margin of its own. Keep
this inset to the edges, by where the view shows:

| Where                            | Inset                                                                                                                                                                                                                                                         |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A tab                            | `calc(var(--space) * 4.5) calc(var(--space) * 7.25) calc(var(--space) * 9)`, as Hearthscale's pages have it. Under 640 px wide, `var(--gap-row)` at the sides.                                                                                                |
| Under a tool result              | `var(--pad-card)`. Hearthscale draws the card's border and corner around the view.                                                                                                                                                                            |
| A modal                          | Your view draws its own box: `hs-modal`, with `hs-modal-head` and `hs-modal-title` for its head and `calc(var(--space) * 4.5) calc(var(--space) * 5)` inside.                                                                                                 |
| Over other programs, at the tray | Your view draws its own box, as Hearthscale's notes do: `calc(var(--space) * 2.75) calc(var(--space) * 3.5)` inside, `--win`, a `--line` border, `--r-card` and `--shadow-pop`, with `calc(var(--space) * 3)` of clear window around it, so its shadow shows. |

For a page in a tab, use the classes Hearthscale's pages use. `hs-settings-scroll`
is the scroller with the tab's inset, and `hs-settings-content` the column,
at most `--content-width` (778 px) wide and centred:

```html
<div class="hs-scroll hs-settings-scroll notes-fill">
  <main class="hs-settings-content">…</main>
</div>
```

```css
.notes-fill {
  position: absolute;
  inset: 0;
}
```

A tool that fills its tab, such as a canvas or a timeline, runs to the edges.
Then the inset goes to its toolbars and panels: `calc(var(--space) * 3.5)`
at the sides of a bar.

### Type {#type}

Text is the interface face, `--font-app`, in a size token that names its
role: `--fs-title` for a page title, `--fs-row` for list rows, `--fs-body`
for sentences, `--fs-sm` for small interface text and `--fs-cap` for
captions. Weights are `--fw-med`, `--fw-semi` and `--fw-strong`, and
sentences run at `--lh-body`. `--font-mono` is for machine text only: code,
commands, paths and keys; inline, that is `Mono`.

Write headings and labels in sentence case. No `text-transform: uppercase`
and no `letter-spacing` on labels.

### Colour {#colour}

Every colour is a token, so light, dark and the user's colourway follow by
themselves. Never write a colour, and never write a dark-scheme rule.

- **Surfaces:** `--win` is the window and a plain card, `--plate` a
  settings card, `--card` a field's plate, `--line` a hairline and a card's
  border, `--cardb` a field's border.
- **Ink:** `--text` for primary text, `--mut` for secondary text, `--dim`
  for captions and marks only, never for sentences.
- **States:** `--hov` under the pointer, `--pressed` while it presses,
  `--selection` and `--selection-ink` for a selected row or tile. Inside
  `hs-settings-content`, `--hov` is `--hov-page`, which shows on the window,
  and on a `SettingsCard` it is `--hov-plate`, which shows on the card: the
  kit's buttons and rows read `--hov`, so their hover shows on either.
- **Status:** `--ok` for done, `--bad` for failed and refused, `--warn` for
  what needs attention, `--info` for progress, `--dim` for stopped.
- **Accent:** the gold is reserved for one primary action per view area and
  for links. Never for a heading, a selection, a failure or decoration.

Things the user sorts by colour, such as calendars or tracks, take the
[category palette](/docs/developers/views/kit#category-colours): a soft
tint with `hs-tinted`, or a dot with `hs-swatch-dot`, never a coloured
stripe on one edge of a card. A picture drawn for one scheme takes
`hs-light-only` or `hs-dark-only`.

### Corners, depth and motion {#shape}

A corner is chosen by what a box is, never by its size: `--r-ctl` for
buttons, fields and rows, `--r-card` for cards, menus and pictures,
`--r-tile` for panels and dialogs, `--r-sm` for a box under 26 px tall,
`--r-pill` for tags and badges, and `--r-round` for dots. Never write a
radius.

Depth and glass are tokens too: `--shadow-pop` for menus and popovers,
`--shadow-modal` for a dialog, `--ring` for an inset ring, and
`--blur-surface` for a glass plate. A move runs on `--ease-out` for `--dur`,
or `--dur-slow` for a panel that opens. When the user asks for reduced
motion, the duration tokens are 0, so a move that reads them becomes a cut.

```css
.notes-panel {
  border-left: var(--bw) solid var(--line);
  transition: width var(--dur-slow) var(--ease-out);
}
```

A keyboard focus shows `box-shadow: var(--focus)` on buttons and rows, and
a press shows `--pressed` on a button and an icon button; the kit's parts
draw both. A text field shows no ring: its caret is the focus. Do not set
`scrollbar-width` or `scrollbar-color`: either one drops the scrollbar the
kit draws.

### Parts and icons {#parts}

Start every control from a kit part or its `hs-*` class: `Button`,
`IconButton`, `TextField`, `Toggle`, `SegmentedControl`, `Slider`, menus,
pickers and rows. See [Build with the UI kit](/docs/developers/views/kit).
Write your own element only where the kit has none, and then from the
tokens.

- **Buttons:** `primary` once per view area, for its main action;
  `secondary` for everyday actions; `ghost` in toolbars; `danger`, with a
  mark, for an action that deletes. `sm` sits in a row, `md` closes a
  section or a dialog, `lg` is a page's call to action.
- **Icons:** Remix Icon only, by its name on remixicon.com, with
  `hs-icon ri-<name>` or `Icon`. Keep to one variant, line or fill, in one
  row. Draw no icon yourself.
- **Tips:** a tooltip comes from `useFloatingTips`. Never set a `title`
  attribute: the browser draws that tip in no theme.
- **Something wrong:** a `Notice` holds one sentence and one `hs-link`
  button for its remedy. A `Toast` only confirms a done action, with
  **Undo**. An action that deletes asks first, in `ShellConfirm`.

### Words {#words}

Hearthscale's text is calm, plain, short, specific and sure of itself. It
says what a thing does for the person, never how it works inside, and it
never sells. Write every line of your app in that voice:

- **Sentence case** everywhere: **Export song**, not **Export Song**.
- **An action starts with a verb:** **New note**, **Export song**,
  **Try again**.
- **A field's label is a noun** that names what it holds: **Title**,
  **Address**, **Lyrics**.
- **A state is one or two words** in a `StatusWord`: **Ready**,
  **Downloading**, **Waiting for you**, **Failed**, **Stopped**. Work under
  way ends in an ellipsis: **Saving…**.
- **A failure says what happened, then the one thing to do:** "The song
  could not be saved. Try again."
- **A reason goes in a tooltip,** such as why **Export** is off, never in a
  line under the action.
- **One label, nothing under it:** no subtexts under rows, menu items or
  headings, and no small eyebrow text above a title.
- **No `·`** between pieces of text: use a comma, a label and its value,
  or another row.
- **Plain words** for people who know nothing about AI. Ids, schemas and
  technical detail stay out of sight.

A button that is off gives its reason in a tooltip:

```tsx
const [song, setSong] = useState(null);
const tips = useFloatingTips();
const why = tips('export', song ? undefined : 'Make a song first');

<span {...why.hover}>
  <Button variant="primary" disabled={!song}>
    Export song
  </Button>
  {why.tip}
</span>;
```

Pass a third argument, `{ sub, chip }`, to add a line under the tip's text
and a chip with the action's keys.

A question belongs only in the title of a confirmation, such as **Delete
this note?**. Never write an exclamation mark or an emoji. These lines
never appear; write the one beside them:

| Instead of                                                                       | Write                                                          |
| -------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| **What goes in it?**, a field's label                                            | **Section notes**, with the placeholder "Decisions and owners" |
| **Let's make your first song!**                                                  | **New song**                                                   |
| **Ready to take notes?**                                                         | **No notes yet**, then **New note**                            |
| **Get started by adding a calendar**                                             | **Add a calendar**                                             |
| **Oops! Something went wrong.**                                                  | "The recording could not be saved. Try again."                 |
| **Powerful AI-powered transcription**                                            | **Writes down every meeting**                                  |
| **Seamless**, **effortless**, **magic**, **smart**, **supercharge**, **unleash** | Say what it does: **Splits a song into its parts**             |
| **Simply drag a file here to quickly upload it**                                 | **Drop a recording here**                                      |
| **Click the button below to start recording**                                    | **Record**                                                     |
| **Your music, your way**                                                         | **Make songs from words**                                      |
| **Ask the AI to write lyrics**                                                   | **Write lyrics**                                               |

The last line holds for every task: name the task, not the model or the AI
that does it.

#### Fields and empty places {#fields}

A field's label names its content. Its placeholder is an example of real
content, not an instruction: **Title** with "Weekly planning", not "Enter a
title here". A search field's placeholder names what it searches:
"Search notes". Leave the placeholder out where no example helps.

An empty place has one line that says what it holds, and the one action
that fills it, in an `EmptyState`:

| Instead of                                                               | Write                             |
| ------------------------------------------------------------------------ | --------------------------------- |
| "It looks like you don't have any recordings yet. Start your first one!" | **No recordings yet**, **Record** |

#### Names for your app's own things {#names}

Name a thing by what the person gets from it: **Weekly review**, not
**Template 3** or **Recipe**. If your app keeps two kinds of one thing, the
difference shows in their names, such as **Meeting types** and
**My meeting types** for the ones that come with the app and the ones the
person writes. A word you make up is explained where the person first sees
it, in a row of the introduction or in a tooltip.

#### The introduction {#introduction}

The cards of the manifest's [`onboarding`](/docs/developers/apps/manifest#onboarding)
introduce your app once it is enabled. Write three kinds of card, each with
at most two short sentences: a title that is a short sentence, and a line of
text. A row's title is a few words, with no full stop.

1. What the app does, in one card.
2. The app's main parts, as rows.
3. What it is good for, with real examples, as rows.

A card's `image` fills the band across the top of the card, edge to edge, so
draw it at 1038 by 448 pixels or the same shape, with no frame and no margin of
its own. The card's close button may lie over it.

```json title="app.json"
"onboarding": {
  "version": 1,
  "cards": [
    { "title": "Notes of every meeting.", "text": "Meeting notes writes down what was said and keeps what was decided." },
    { "title": "Every word, and who said it.", "rows": [
      { "icon": "transcript", "title": "Live transcript", "text": "The words appear as people speak." },
      { "icon": "speech", "title": "Who said what", "text": "Each line names its speaker." },
      { "icon": "pen", "title": "Meeting types", "text": "Pick one, and the notes follow its sections." }
    ] },
    { "title": "Good for any call.", "rows": [
      { "icon": "clock", "title": "Stand-ups", "text": "Who does what by Friday." },
      { "icon": "search", "title": "Interviews", "text": "Every answer, with its question." }
    ] }
  ]
}
```

## Lay out a view {#layout}

The layout is your app's. These patterns are a start, not a rule. Take the
layout your kind of app needs and build it from the same tokens and parts.

- **A toolbar row:** a bar at the top of the view, `calc(var(--space) * 9.5)`
  high, with the actions in `ghost` buttons and `IconButton`s and a hairline
  under it in `--line`. Push actions to its end with `hs-flex-spacer`.
- **A sidebar and content:** the sidebar in `hs-sidebar-column`, which is
  `--w-sidebar` wide with its own inset, and a hairline between the two.
  Its press shows `side-narrow` while the sidebar is open and `side-wide`
  while it is folded.
- **A list and its detail:** rows in `ListRow` or `hs-hovbox` rows, the
  selected one in `--selection`, and the detail in a column or a panel.
- **A page:** a `PageTitle`, then the blocks of the page `--gap-page` apart,
  each a `SettingsCard` under a `SettingsSection`.
- **An empty place:** `EmptyState`, with a mark, a title and the one action
  that fills it.
- **A chat:** reserve a [chat slot](/docs/developers/views/slots), at least
  280 by 200 px. Hearthscale draws the chat, the composer and the cards.

A tile can be narrow or wide. Under 640 px wide, fold the sidebar or hide
it behind its press, put the toolbar's rarer actions in a menu, and give
the sides the narrow inset. On a wide tile, keep reading text in the
`--content-width` column, and let a tool, such as a canvas, take the width.
Cut off a long name with `hs-cut` instead of wrapping the row. Its end
fades out.

### Adapt a known kind of app {#adapt}

Many apps follow one that people know, such as a music studio like Suno
Studio, a picture editor or a notes app like Granola. Keep from it what
makes the app work: where each region sits, the flow from one step to the
next, the controls a step needs and its keys. Take from the kit, always,
what makes it look like Hearthscale:

| From the app you follow                                                      | From Hearthscale, always                                                 |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| A timeline with tracks, a canvas with tool panels, a page with a side panel. | Every length, colour, type size, corner, shadow and duration as a token. |
| Where the transport, the tools or the panels sit.                            | Buttons, fields, sliders, menus and tips from the kit.                   |
| The steps of the work, and their shortcuts.                                  | Remix icons, and the words and UX rules above.                           |
| Which part is the main action.                                               | The gold on that one action, and the status colours for states.          |

Never take over its colours, gradients, glows, fonts, icon set, upper-case
labels or a look of one scheme only. A track's colour is a category colour;
a waveform is drawn in `--mut` with the played part in `--text`.

A `<canvas>` cannot read `var()`. Read the token when you draw, and draw
again when the host context changes, as the theme or the scheme may have.
Here `paintWaveform` is your own drawing function:

```javascript
const ink = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const draw = () => paintWaveform(canvas, { wave: ink('--mut'), played: ink('--text') });
app.onhostcontextchanged = draw;
```

## Check each view {#checklist}

Take a screenshot of each view in a light and a dark scheme, in a narrow and
a wide tile, and check:

1. The view keeps its inset to every edge, and no text or control touches a
   frame.
2. Every length in your CSS is a count of `--space` or a token, and a
   hairline is `var(--bw)`.
3. Your CSS writes no colour, radius, shadow, blur, font size or duration;
   each is a token.
4. Both schemes read well, with no dark-only or light-only colour.
5. Each view area has at most one gold, primary action.
6. Every control is a kit part or an `hs-*` class, and every icon a Remix
   Icon of one variant per row.
7. Every label names its action, with no subtext, no eyebrow text and no
   `·`.
8. A reason shows in a tooltip from `useFloatingTips`, and no element has a
   `title` attribute.
9. States are `StatusWord`s in their status colours; something wrong is a
   `Notice` with one remedy.
10. No card has a coloured edge stripe, and coloured items use the category
    palette.
11. Under 640 px the view folds what does not fit, and on a wide tile text
    stays in a readable column.
12. Moves read `--dur` and `--ease-out`, and the keyboard focus shows on
    every button.
13. A choice of the app's model is a
    [model slot](/docs/developers/views/slots#model), not a picker of your
    own.
14. Every text is in sentence case: each action starts with a verb, each
    field's label is a noun, and no label or placeholder is a question.
15. No text holds an exclamation mark, an emoji, a hype word such as
    "powerful" or "seamless", or a filler word such as "simply" or "just".
16. Each placeholder is an example of real content, and each empty place
    has one line and one action.
17. Each word your app made up is explained where the person first sees
    it.
18. The introduction says what the app does, then its main parts, then
    what it is good for, with at most two short sentences on each card.
