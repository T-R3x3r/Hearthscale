# The prompt for Claude Design

Paste the block below into a new design chat that has the **Hearthscale
Design System** project attached. The Direction section carries the
creative intent; edit it freely before sending.

---

I am redesigning Hearthscale's UI and design system. The attached design
system is the current, shipping library — 83 components, synced from the
codebase today. The redesign evolves it: carry over what works, change what
I direct, and design the surfaces listed below that the current system
predates. Read `guidelines/redesign-handoff.md` in the project first; it is
the full context for everything here.

**Process: explore first, consolidate later.** I want to experiment —
show me divergent options, mood boards, and interactive mockups before
committing to anything. The delivery-shape rules at the end apply only to
the final consolidated system, not to exploration rounds.

**Direction — what I want to explore:**

- **A new icon set.** Replace the current 33 glyphs with a new style, same
  names but more coverage, i want to support a huge icon set for all purposses. Show me two or three stylistic directions on a
  sample of icons before drawing the full set.
- **New default colorways and shape language.** Rework the corner-radius
  scale and the surface palette. The default accent stays Molten Gold (but maybe i want to explore just a white, and then have all the various Color fades from the avatar available) —
  but the other avatar colorways stop being avatar-only: explore how apps,
  harness surfaces, and even moments inside the default chat use them as
  identity colors in deliberate, unique ways. and for the corner radius, i love how the buttons look with its corners, i want these corners everywhere, so not scaled but these little corners on all shapes.
- **A rethought general app layout.** The workspace (rail, title strip,
  chat, settings) is minimal today — treat the overall arrangement as
  open. Explore layouts where the top strip and rail carry real content. we are making a desktop app, which means the top grab bar, next to the windows minimise, maximise and close icon is real estate to be used for buttons, tool tips, setting and so on and the entire app should send up that way, or at least smoothly fade out ontop and not a hard cutoff!
- **The avatar does much more.** Animated speech bubbles attached to the
  avatar, richer reactive behaviors, expression during tool runs and
  errors. Author these against the Face Lab rig in this project — the app
  re-vendors the rig, so new behaviors and presets designed here can ship.
  Composition around the avatar (bubble components, halo states) is
  equally welcome.
- **Tool calls, redesigned.** New visual treatment for tool activity in
  the transcript, with designed states for: full detail, collapsed,
  and hidden entirely (hiding will be configurable, e.g. per harness).
  Plugins can already re-label tool chips, so design the treatment as a
  system others can extend, not a one-off.
- **From sessions to "hearth avatars".** Explore rebranding plain chat
  sessions into persona-like entities you talk to — each with its own
  avatar spec, colorway, and voice, in the spirit of character-style
  assistants. Design the picker, the identity treatment in the transcript,
  and how a persona's colorway flavors its surface without breaking the
  one-gold-accent rule.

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
3. The **avatar rig evolves here, not in the app**: new behaviors,
   presets and colorways are authored against the Face Lab rig in this
   project and ship to the app by re-vendoring the rig file. The app never
   hand-edits it, and `HearthAvatar`'s spec/preset/colorway surface stays
   the only way app code drives it.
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
