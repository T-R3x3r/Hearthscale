# Handoff: Cowork — agentic task interface

## Overview
Cowork is the agent surface of the Hearthscale client: a person gives a task in natural
language, and the interface shows — honestly and in order — what the agent is doing, what it
needs permission for, what it is unsure about, what it produced, and what it can reach.

It is one screen with two states (**New task** and **Task in progress**) plus a right-hand
**task panel**. The design's whole argument is *legibility of agent work*: never a spinner
without a subject, never an action without a visible grant, never a silent failure.

## About the design files
The files in this bundle are **design references authored in HTML** — a running prototype of the
intended look and behaviour, not production code to lift wholesale. The task is to **recreate
this design in the Hearthscale client codebase** using its existing React + `@hearthscale/ui`
setup and its own routing/state conventions.

The prototype already composes real `@hearthscale/ui` components (`ThemeRoot`, `Button`,
`Menu`, `Notice`, `Card`, `ListRow`, `MonoLabel`, `SegmentedControl`, icons…). Where it does,
**use the same component with the same props** — those parts are spec, not approximation.
Where the prototype hand-rolls markup (the timeline rail, the permission card, the plan rows),
that is a request for **new components**, listed under "New components needed" below.

## Fidelity
**High fidelity.** Colours, type sizes, spacing, radii, motion timings and copy are all final
and should be reproduced exactly. Every colour is a design-system token — no raw hex appears in
the design except two: `rgba(0,0,0,.16)` (the Enter-key chip on gold) and the drop-shadow tints
on floating menus.

---

## Screens / Views

### A. New task (`screen: 'new'`)
**Purpose:** the empty state — start a task, or pick a suggested one.

**Layout:** vertical column, `100dvh`. Flexible spacer above (`flex: 1 1 0`) and below
(`flex: 1.6 1 0`) so the composer sits slightly above optical centre. Content column is
`max-width: 720px; margin: 0 auto`, page padding `6px 24px 16px`. No right panel in this state
(`panelOpen = panel && !isNew`).

**Components, top to bottom:**

1. **Greeting** — `Mark` at `size={30}` + `<h1>` "Welcome back, Simon".
   `font-size: 34px; font-weight: 500; letter-spacing: -0.01em; color: var(--fg)`.
   Row is `display:flex; align-items:center; gap:14px; padding-bottom:30px`, centred.
2. **Composer** (see §C) with the *new-task footer bar* attached beneath it.
3. **Ideas list** — `MonoLabel` "Ideas for you" (size 10), then rows at `gap: 2px`.
   Each row: `padding: 11px 10px; border-radius: var(--r); gap: 14px`, hover
   `background: var(--hover)`.
   - icon well: `32×32`, `border: 1px solid var(--line)`, `border-radius: var(--r-sm)`,
     `background: var(--panel)`, `color: var(--fg2)`, holds an 18px DS icon.
   - label: `14.5px / 600 / var(--fg)`, flex 1.
   - trailing tools string: `var(--font-mono)`, `10.5px`, `var(--fg3)`.
   Clicking an idea **fills the composer draft** with that task's prompt (it does not send).

### B. Task in progress (`screen: 'chat'`)
**Purpose:** watch and steer a running task.

**Layout:** three bands.
- **Top bar** — fixed `52px` (`flex: 0 0 52px`), `border-bottom: 1px solid var(--line)`,
  `background: var(--side)`, `padding: 0 16px`, `gap: 14px`.
- **Body** — `flex: 1; display: flex; min-height: 0; position: relative`. Transcript column
  (`flex: 1`) + optional right panel (`flex: 0 0 336px`).
- **Composer dock** — `flex: 0 0 auto`, padding `6px 24px 16px`, inner column `max-width: 720px`.

#### B1. Top bar (left → right)
| Element | Spec |
|---|---|
| `Lockup` | DS component, default size |
| divider | `1px × 18px`, `var(--line)` |
| Task title + `ChevronDownIcon` | `13.5px / 600`, truncates; click opens the **Recent tasks** menu; hover `var(--hover)`, `padding 4px 6px`, `radius var(--r-sm)` |
| Status chip | pill `border-radius: 999px`, `padding: 3px 9px 3px 7px`, `border: 1px solid var(--line2)` (→ `var(--danger)` when the task has failed). Contains `StatusDot on ring` + `MonoLabel` size 10 |
| spacer | `flex: 1` |
| Runtime readout | `MonoLabel` size 10, e.g. "Mac mini (studio) · hearth-70b" |
| `IconButton` ×3 | ghost, sm: `NewChatIcon` (new chat), `RegenerateIcon` (replay session), `SidebarIcon` (toggle panel) |

**Chip copy is state-derived:** normal `sc.chip`; failed → "Cowork · needs you";
standing task complete → "Cowork · watching".

#### B2. Recent tasks menu
`Menu width={320}`, absolutely positioned `left: 150px; top: 8px`, `z-index: 60`,
`filter: drop-shadow(0 12px 30px rgba(0,0,0,.4))`, radius `var(--r-lg)`, `overflow: hidden`.
Header `MonoLabel` "Recent tasks" at `padding: 6px 10px 8px`.
Rows: title `13.5px / 600`, sub `11.5px / 1.45 / var(--fg3)`, `padding: 8px 10px`,
active row `background: var(--hover)`.

#### B3. Transcript (the core of the design)
Scroll container `#cw-scroll`, `padding: 34px 24px 8px`, inner column `max-width: 720px`.
**Auto-scroll rule:** stick to the bottom on every render *unless* the user has scrolled up more
than 40px from the bottom (a `wheel` listener sets a `held` flag). Do not use `scrollIntoView`.

**The user turn** — `ChatBubble` (DS), right-aligned, `margin-bottom: 30px`.

**The agent timeline** — a vertical rail of entries. Each entry:
```
position: relative; padding-left: 34px; margin-bottom: 24px;
rail:  position:absolute; left:12px; top:18px; bottom:-26px; width:1px; background:var(--line)
node:  position:absolute; left:8.5px; top:13px; 9×9; border-radius:50%;
       background:<dotBg>; border:1px solid <dotLine>
```
Node colouring: active/current → `var(--gold)` fill + gold border; neutral → `var(--panel)` fill
+ `var(--line2)` border; error → `var(--danger)` both.

Entry types (all render inside that rail):

**1. Say** — plain agent narration.
`<p>` at `15.5px / 1.55 / var(--fg)`. It may embed one inline mono token
(`.cw-code`: `var(--font-mono)`, `12px`, `background: var(--panel2)`,
`border: 1px solid var(--line)`, `radius var(--r-sm)`, `padding: 1px 5px`).
Below it, a meta row at `margin-top: 7px; gap: 8px; flex-wrap: wrap`:
a `MonoLabel` size 10, then zero or more **tool chips** —
`padding: 1px 7px; border: 1px solid var(--line); border-radius: 999px;
background: var(--panel2); font: var(--font-mono) 10px; color: var(--fg3)`,
with the verb tinted: `write`/`watch` → `var(--gold)`, everything else → `var(--fg3)`.

**2. Permission gate** — the design's most important object.
`border: 1px dashed var(--line2)` (dashed = *not yet real*), `radius var(--r-lg)`,
`background: var(--panel)`, `padding: 15px 16px 14px`.
Header row: DS icon + `MonoLabel` (e.g. "Permission · read + write"), `gap: 9px`.
Body `<p>`: `14.5px / 1.55`, `margin-top: 11px`, with the scope in mono at `13.5px`.
Action row: `margin-top: 15px; padding-top: 13px; border-top: 1px dashed var(--line)`,
right-aligned, `gap: 8px`.
- decline: `Button variant="ghost" size="sm"` + an `Esc` key chip
  (`font: var(--font-mono) 10px; padding: 1px 5px; border: 1px solid var(--line2);
  radius 4px; color: var(--fg3); margin-left: 9px`).
- accept: `Button variant="gold" size="sm"` + an `Enter` chip
  (same metrics, `background: rgba(0,0,0,.16)`, `color: var(--goldink)`, no border).
**Keyboard:** `Enter` grants, `Escape` declines, globally, while the gate is open.

**3. Denied** — `Notice` containing `StatusDot on={false}`, a `13.5px` sentence stating what is
blocked, and one `GoldActionButton` remedy. One remedy only; no toast, no modal.

**4. Decisions on record** — `border: 1px dashed var(--line2)`, `background: var(--panel2)`,
`radius var(--r-lg)`, `padding: 14px 16px`. `MonoLabel` "Decisions on record", then rows at
`gap: 9px`: question `13.5px var(--fg2)` (flex 1) / answer `13.5px / 600`, right-aligned.

**5. Error** — `border: 1px solid var(--danger)`, `background: var(--danger-soft)`,
`radius var(--r-lg)`, `padding: 15px 16px 14px`. Header: a `9×9` `var(--danger)` dot +
`MonoLabel` ("Step 4 failed · notion"). Prose `14.5px / 1.55`; then the raw failure in
`var(--font-mono)` `13px / var(--fg2)`. Footer rule `1px solid var(--line)`; two buttons —
ghost alternative ("Keep it local instead") and gold remedy ("Reconnect Notion").

**6. Final answer** (task complete) — no card. `.chat-markdown`, `15.5px / 1.6`.
A lead sentence, then a definition list at `gap: 7px`: key `14.5px / 600` in a fixed
`118px` column, value `14.5px var(--fg2)`. Then a closing paragraph that states limits
("Nothing was deleted — I can't delete from here").
Below: `IconButton` ghost sm ×2 — `CopyIcon`, `RegenerateIcon`, `gap: 2px; margin-left: -6px`.

**7. Standing** (open-ended task) — `Notice` with `StatusDot on ring`, the standing sentence, and
a `GoldActionButton` "Stop watching".

**8. Working indicator** — `<hearth-pulse>` (see §E) at `size={44}` next to a two-line status:
label `14.5px var(--fg2)`, meta `MonoLabel` size 10. Row `gap: 14px; margin-left: -6px`.
The label is always a *subject*, never "Thinking": "Reading ~/Downloads on your Mac mini",
"Waiting on your answer", "Quarantine installers…". Meta carries phase + elapsed:
"Step 3 of 5 · 1m 12s", "Blocked · needs one approval", "Paused · 24s".

**Collapse of completed work:** once the task is done, the whole timeline collapses to a single
26px stub (rail + node only) via `grid-template-rows: 1fr → 0fr`,
`transition: grid-template-rows .34s cubic-bezier(.4,0,.2,1), opacity .22s ease`.
Clicking the stub — or the 26px hit strip down the left of the expanded timeline — toggles it.

#### C. Composer
Shell: `background: var(--panel); border: 1px solid var(--line2); border-radius: 18px;
box-shadow: var(--shadow)`.
Text area row: `padding: 15px 18px 0`, `gap: 10px`; `<textarea rows={2}>` transparent, no border,
no outline, `min-height: 44px`, `resize: none`, `15.5px / 1.5`, `var(--font-app)`.
Control row: `padding: 4px 10px 10px`, `gap: 6px`.
- **`+`** — `32×32` grid-centred, `radius var(--r)`, `color: var(--fg2)`, hover
  `background: var(--hover); color: var(--fg)`. Opens the add-context menu.
- **tool count** (chat only) — `PairIcon` + mono `11px` "N tools".
- **permission mode** (chat only) — a custom 20px "hand/guard" glyph (inline SVG, in the files) +
  `13.5px / 600` label + `ChevronDownIcon`. Opens the permissions menu.
- **mode toggle** (new only) — `SegmentedControl` with `Chat` / `Cowork`.
- **send** — `32×32`, `radius var(--r)`. Enabled: `background: var(--grad);
  color: var(--goldink)` + `SendIcon`. Disabled: no background, `color: var(--fg3); opacity: .5`.
`Enter` sends, `Shift+Enter` newlines.

**New-task footer bar** (new state only): attached under the composer,
`border-top: 1px solid var(--line)`, `background: var(--panel2)`,
`border-radius: 0 0 17px 17px`, `padding: 9px 14px`, `gap: 16px`. Holds "Tools & connectors",
the permission mode, and a right-aligned `MonoLabel` "Runs on your device · no cloud relay".

**Composer footer line** (chat state only): `margin-top: 8px`, two `MonoLabel`s size 10 —
a contextual hint on the left, the runtime note on the right. Hint copy by phase:
gate → "Enter to allow · Esc to decline"; question → "Enter sends your own answer instead";
failed → "Cowork is holding — pick a way forward above"; standing → "Standing task · running
until you stop it"; done → "Task finished · 5 of 5 steps"; else → "Cowork keeps working while
you type".

#### D. Question card (the agent asks)
When the agent needs a decision, a card **docks onto the top of the composer** — the two read as
one object. Card: `border: 1px solid var(--line2)`, **`border-bottom: none`**,
`border-radius: var(--r-lg) var(--r-lg) 0 0`, `background: var(--panel)`.
The composer beneath it then gets square top corners, no shadow, and
`border-top-color: var(--line)` (in the prototype this is the `.cw-joined` class; in React,
drive it from the same state flag).

Card header: `padding: 12px 10px 12px 16px`, `border-bottom: 1px solid var(--line)`, `gap: 12px`
— `MonoLabel` "Cowork needs a decision", spacer, `Button ghost sm` "Skip · Cowork decides",
mono pager "1 of 2" (`10.5px var(--fg3)`), then prev/next `IconButton`s (chevrons rotated −90°).
Question: `padding: 14px 16px 4px`, `15px / 600`.
Options: `padding: 8px 8px 10px`; each row `padding: 10px; gap: 12px; radius var(--r)`,
hover `var(--hover)`, selected `background: var(--hover)`.
Row parts: a `20×20` mono number chip (`border: 1px solid var(--line2)`, `radius var(--r-sm)`,
`11px var(--fg3)`), label `14px` (flex 1), note `12.5px var(--fg3)` right-aligned.
The composer shows the *next* number in the same chip style, so typing a free-text answer is
visibly "option N+1".
**Keyboard:** `1`/`2`/`3` pick options while a question is open.

#### E. Right task panel (336px)
`flex: 0 0 336px`, `border-left: 1px solid var(--line)`, `background: var(--side)`,
`overflow: auto`, `padding: 16px 16px 24px`. Three collapsible sections, each with a
`MonoLabel` (tracking `0.16`) header row, a mono count on the right, and a chevron.
Sections are divided by a `1px var(--line)` rule inset `0 4px`.

**Progress** — the plan. Each row: `padding: 7px 8px; gap: 10px; radius var(--r-sm)`,
running/failed row gets `background: var(--hover)`.
Status marker `18×18` circle, mono `10px`:
| state | glyph | fill | border | text |
|---|---|---|---|---|
| done | `✓` | `var(--grad)` | none | `var(--goldink)` |
| recovered | `↻` | `var(--grad)` | none | `var(--goldink)` |
| failed | `!` | `var(--danger)` | `var(--danger)` | `#fff` |
| running | index | transparent | `var(--gold)` | `var(--gold)` |
| skipped | `–` | transparent | `var(--line2)` | `var(--fg3)` |
| pending | index | transparent | `var(--line2)` | `var(--fg3)` |

Label `13px`; done and skipped rows get `text-decoration: line-through` and `var(--fg3)`.
Under each label, two mono micro-tags at `9.5px`, `letter-spacing: .08em`, uppercase: the tool
(pill: `border: 1px solid var(--line)`, `background: var(--panel2)`, tinted gold for
`write`/`watch`) and the kind.
Empty state: "No plan yet. Cowork writes one once a task needs more than a couple of steps."

**Results** — a `Card flush` of `ListRow`s: DS icon, name (mono when it's a filename, `12.5px`,
truncating), meta `11.5px var(--fg3)`, trailing `MonoLabel` kind. Rows appear **as steps
complete**, not all at once. Empty copy is per-task, e.g. "This task ends in a Notion page. It
appears here once published."

**Tools in this task** — `Card flush` of `ListRow`s: icon, title `13px / 600` (mono for paths),
sub `11.5px var(--fg3)`, then either a `StatusDot` or a `MonoLabel` tag ("in session").
A row only appears **after** its permission gate is granted. Footer note `12.5px var(--fg3)`:
"Cowork only reaches what is listed here, and asks before adding anything."

---

## Interactions & behaviour

**Phase machine** (one task run). `phase` values used in the prototype:

| phase | meaning | exits |
|---|---|---|
| `0` | awaiting permission gate | Enter/grant → `1`; Esc/deny → `-1` |
| `-1` | denied, blocked | remedy → `1` |
| `1` | scanning / discovery | after ~3s → `2` if questions exist, else `4` |
| `2` | question(s) open | last answer → `4` |
| `4` | executing the plan | a step advances every 2s; reaching `fail.at` → `3`; end → `5` |
| `3` | failed, holding | retry → `4`; skip → `4` with `step+1` |
| `5` | complete | terminal (collapses the timeline) |

A 1s interval drives `elapsed`, the scan countdown and step advance. **In production, replace the
timer with real agent events** — the phases and their visual treatments are the contract; the
timings are stand-ins.

**Answering questions:** picking an option records `{question, answer}` and jumps to the next
*unanswered* question; when none remain, execution starts. "Skip · Cowork decides" records
"Cowork decided". Answers surface later as the **Decisions on record** entry.

**Failure recovery:** "Reconnect Notion" → `failState: 'recovered'`, resume; "Keep it local
instead" → `failState: 'skipped'`, skip that step. Either way the agent posts a follow-up Say
entry describing what it actually did. The plan row keeps `↻` or `–` permanently.

**Transitions:** timeline collapse `.34s cubic-bezier(.4,0,.2,1)` on `grid-template-rows`,
opacity `.22s ease`. Everything else is instant except hover backgrounds (DS default).

**Responsive:** the prototype is desktop-only. For narrow widths, the right panel becomes a
`Sheet` (per DS house rule "desktop dialog, phone sheet") and the top bar gains a `MenuIcon`.

## State
```
sIdx        current task index
screen      'new' | 'chat'
phase       see table above
elapsed     seconds since task start (status meta)
scan, step  discovery counter, current plan step
qIdx        which question is showing
answers[]   [{ q: shortLabel, a: chosenLabel }]
failState   null | 'recovered' | 'skipped'
draft       composer text
panel       right panel open
stepsOpen   timeline expanded after completion
open{}      { progress, outputs, context } section collapse
mode        'chat' | 'cowork'
perm        'manual' | 'guarded' | 'auto'
menu        null | 'plus' | 'perm'
tasks       recent-tasks menu open
```

**Data fetching:** none in the prototype — three scenarios are hardcoded in the `SCEN` array
(`Downloads cleanup`, `Q2 churn write-up`, `Watch for the vendor reply`). That array doubles as
the **content spec**: it holds the exact copy for every gate, question, plan step, output row and
final answer. Read it as the source of truth for wording. In production each of these maps to
live agent state: gate → a permission request event, plan → the agent's task plan, outputs →
artefacts, context → the granted tool set.

## Design tokens
All from `@hearthscale/ui`; **no new tokens.**

Surfaces `--bg` `--side` `--panel` `--panel2` `--bubble` `--hover` ·
Lines `--line` `--line2` ·
Text `--fg` `--fg2` `--fg3` ·
Accent `--gold` `--gold2` `--grad` `--goldink` ·
Danger `--danger` `--danger-soft` ·
Shape `--r-sm` 6 · `--r` 8 · `--r-lg` 12 · `--shadow` ·
Type `--font-app` `--font-mono`

Type scale actually used: 34 (greeting) / 15.5 (transcript + composer) / 15 (question) /
14.5 (cards, final rows) / 13.5 (menus, chip labels) / 13 (plan labels) / 12.5 (notes) /
11.5 (sub-labels) / 10.5–10 (mono captions) / 9.5 (plan micro-tags).
Non-token radii: `18px` composer shell (and `17px` on its inner footer), `999px` pills.

**One gold thing per view** is respected: gold appears on the send button, the single primary
action in a gate/error, the active status dot, completed plan markers, and the pulse. Nowhere
else.

## New components needed
These are not in `@hearthscale/ui` today and should be built (candidates for upstreaming):

1. `TimelineEntry` — the rail + node wrapper with a `tone` prop (`neutral | active | danger`).
2. `PermissionCard` — dashed gate with icon, scope prose, and two keyed actions.
3. `DecisionsCard` — the recorded-answers block.
4. `AgentErrorCard` — danger card with mono detail line and remedy/alternative pair.
5. `QuestionCard` — the composer-docked question, including the joined-border behaviour.
6. `PlanRow` — status marker + label + tool/kind micro-tags.
7. `ToolChip` — the mono pill with tinted verb.
8. `WorkingStatus` — pulse + label + meta.

## Assets
- `hearth-pulse.js` — included. A dependency-free custom element `<hearth-pulse>` that animates
  the five-bar Hearthscale mark as a thinking indicator. Attributes: `variant`
  (`medley | flame | ember | spark | fan | wave`), `state` (`idle | thinking`), `size` (mark
  height in px). It renders the brand geometry directly, so it must stay in sync with `Mark` —
  ship it as-is rather than re-implementing. Used at `size=44`, `variant="medley"`.
- Icons: all from `@hearthscale/ui` except two inline SVGs, both 20×20, stroke `currentColor`:
  the composer `+` (`stroke-width 1.6`) and the permission-mode "guard hand"
  (`stroke-width 1.5`) — both are in `Hearthscale Cowork.dc.html`, copy the paths verbatim.
- No images, no photography, no third-party icon set.

## Files
- `Hearthscale Cowork.dc.html` — the full prototype. Markup is the top half; the `SCEN` content
  array and phase logic are in the `<script>` at the bottom.
- `hearth-pulse.js` — the thinking indicator, ready to ship.
