# The prompt for Claude Design

Paste the block below into a new design chat that has the **Hearthscale
Design System** project attached. Fill the one bracketed slot with your
creative direction before sending; everything else is preloaded fact.

---

I am redesigning Hearthscale's UI and design system. The attached design
system is the current, shipping library — 83 components, synced from the
codebase today. The redesign evolves it: carry over what works, change what
I direct, and design the surfaces listed below that the current system
predates. Read `guidelines/redesign-handoff.md` in the project first; it is
the full context for everything here.

**Direction:** [describe the look and feel you want — what stays, what
changes, references, mood]

**Hard constraints — these are engineering contracts, not preferences:**

1. Express everything you can as **token values** on `.hs-app` — community
   themes restyle the product by overriding tokens, so the token sheet is
   the theme API. Deliver token changes as a diff against the current set,
   with values for **both** palettes. Light and dark are equal citizens;
   never design one and derive the other.
2. **Component names are frozen API.** Restyle any component freely, but it
   keeps its `hs-*` class and `data-variant`/`data-size`/`data-tone`/
   `data-state` hooks. If you believe a rename or removal is right, flag it
   as a breaking-change proposal — do not just do it.
3. The **avatar rig is untouchable**: work with `HearthAvatar`'s states,
   colorways and `--hs-eye` only. New animations are a Face Lab task, not
   part of this redesign.
4. **No new fonts, no bundled assets** — the native system stack plus
   runtime JetBrains Mono for mono captions.
5. Third-party **plugins build their UIs from this system** and must look
   native by construction. Favor strong, composable primitives over
   page-specific one-offs, and keep every component presentable inside an
   unknown layout.

**New surfaces to design** (they exist in code as undesigned composition —
screenshots are in `guidelines/redesign-handoff/`):

- **WorkspaceRail** — the view switcher on the desktop app's left edge:
  built-in views plus any number of plugin views; active state; hidden when
  only one view exists.
- **TitleStrip** — the 32px top strip of a frameless window. Draggable
  surface, themeable, native OS caption buttons overlay its right corner
  (their plate takes `--bg`, glyphs `--fg2`). Design it to later hold
  tabs, status items, and the avatar without redesign.
- **SettingsSurface** — one central settings view: an Appearance section
  (scheme and theme pickers), the plugin catalog, and one section per
  plugin.
- **PluginRow** — a plugin in the catalog: name, version, one-line
  description, enable toggle, and room for a future update state.
- **PluginConsentCard** — the trust moment. Shown before a plugin enables,
  listing its declared network endpoints, file access, model downloads
  with sizes, and cloud providers. Must read as a serious, honest
  disclosure, and scale from one line to many.
- **DownloadRow** — a model download in progress: name, size, progress,
  and the failed/retry state.
- **CloudBadge** — the one treatment marking a cloud-served model,
  everywhere it appears. The product promise: a cloud path is never
  visually silent.
- **PluginPanel** — the frame a plugin's section gets on the inference
  client's dashboard (title + content slot).

**Deliverable shape** (this is what makes implementation mechanical):

- The token diff (both palettes).
- Per-component specs keyed by existing `hs-*` names: tokens consumed,
  variants as `data-*` values, light and dark.
- The new surfaces as named components with the names above, specified the
  same way.
- A one-page changelog: every visual decision that changes existing
  components, so the code diff can follow it top to bottom.
