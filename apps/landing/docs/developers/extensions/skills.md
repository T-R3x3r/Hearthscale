---
title: Build a skill
description: Package instructions and supporting files for a task the agent repeats.
---

A skill is a folder with `SKILL.md`: a name and description for discovery, followed by instructions the agent reads when needed. Each listed skill takes one prompt line; entries beyond the prompt budget become a count.

Use the portable [Agent Skills format](https://agentskills.io/specification) and name any Hearthscale tools your instructions require.

## Create the skill folder {#create-the-folder}

```text
meeting-summary/
  SKILL.md
  references/
    example.md
```

The folder is a read-only root. Add optional `references/` or `scripts/` files and refer to them relative to `SKILL.md`.

## Write `SKILL.md` {#write-the-instructions}

```markdown title="SKILL.md"
---
name: meeting-summary
description: Summarize meeting notes into decisions, owners and open questions.
---

Read the notes supplied with the request.

Write three sections:

1. Decisions that were explicitly agreed.
2. Action items, with owners and dates where stated.
3. Questions that need an answer.

Do not turn a suggestion into a confirmed decision.
Use "not specified" when an owner or date is missing.
Read references/example.md for an example of the output format.
```

Front matter accepts one `key: value` per line:

- `name`: defaults to the folder name.
- `title`: the name in words that the `/` menu and Settings show. Without it, they show the name in words, such as **Meeting summary**.
- `description`: say what the skill does and when to use it. The prompt gets the first 250 characters, or the first 160 on a model under 15 billion parameters; Settings shows the full description. A call that names a skill as a tool is answered with the `read` call for its `SKILL.md`.

Other keys are ignored. Skills grant no tools or permissions.

## Run a script {#scripts}

A script under `scripts/` that the agent runs is a program of
[`exec`](/docs/developers/apps/agent#programs): JavaScript that calls the
agent's tools, reads its input as `args` and answers with `text()`.

```javascript title="scripts/count.js"
const listing = await tools.read({ root: 'workspace', path: args.dir });
text(`${args.dir} holds ${listing.text.split('\n').length} entries.`);
```

In `SKILL.md`, give the whole `exec` call, so the agent changes only the
values. The skill's root is the root the agent read `SKILL.md` from:

````markdown title="SKILL.md"
Call exec with these arguments:

```json
{
  "file": { "root": "<this skill's root>", "path": "scripts/count.js" },
  "args": { "dir": "<the folder>" }
}
```
````

The agent needs `exec` in its `tools`. The script's calls run under the
agent's permissions, as the agent's own calls do.

## Bundle a skill with an app {#bundle-it-with-an-app}

Put folders under `skills/` and name that directory, or a directory inside it, in the agent's `skills`:

```json title="app.json"
"agent": {
  "name": "Notes",
  "model": { "kind": "chat" },
  "skills": ["skills"]
}
```

`dev` and `pack` include `skills/`. Naming a folder omitted from the build fails validation. Skills are read every turn, so changes apply to the next message, including in existing conversations.

## Add skills while the app runs {#at-run-time}

An app with an agent can add skills while it runs, such as the
user's own recipes. Hearthscale keeps them; your agents carry them and the
`/` menu lists them, as the skills of your package:

```javascript
await ctx.skills.add({
  name: 'weekly-review',
  title: 'Weekly review',
  description: 'Use when the user asks for the weekly review of their notes.',
  body: 'Read the notes of the last seven days, then list what is done and what is open.',
});
const skills = await ctx.skills.list();
await ctx.skills.remove('weekly-review');
```

`ctx.skills` exists when the manifest declares an `agent`, and needs no
`uses` entry: a skill changes only what your own agents read, as the files
of your package do, and no other app's agent gets it. `add` replaces a
skill of the same name. `name` is lowercase kebab-case of at most 64
characters, and not a name Windows keeps for a device (`con`, `prn`,
`aux`, `nul`, `com1` to `com9`, `lpt1` to `lpt9`), on every system; `title` (at most 80 characters) and `description` (at most 1024) are one line each; `body` is the instructions of its `SKILL.md`, at
most 64 KiB. An app keeps at most 100 skills. `remove` returns whether
there was a skill by that name, and `list` returns them by name.

A skill of your package wins a name over an added one. **Settings →
Skills** lists added skills under your app, where the user can switch
each off. They go when the user removes your app.

## Share skills with other apps

Add the folder to `capabilities.skills`. Agents resolve duplicate names in this order: their own app, the user's skills, then shared skills. The first match wins. Headless apps share only with attached apps.

## Install a skill for yourself {#install-it-for-yourself}

Place its folder under `skills/` in the [platform data folder](/docs/developers/start/workflow#data). It becomes available to all agents on the next message.

## Manage skills in Settings {#see-and-switch-off-skills-in-settings}

**Settings → Skills** lists skills and sources. Duplicate names appear under **Names claimed twice**. Switching a skill off removes it from agents and composer menus while keeping it listed in Settings.

:::figure{caption="Settings → Skills, with a skill that an app ships."}
![The Skills page listing Meeting summary, Summarize meeting notes into decisions, owners and open questions, from the app Caller.](/docs/images/dev-skills.jpg)
:::

## Use a skill in a conversation {#use-it}

An agent can select a matching skill itself. Users can choose it from the composer's `/` menu or ask for it by name. The menu adds an instruction to read `SKILL.md` first.

Try both complete and incomplete inputs in a real conversation. Check tool use, handling of missing information and the output format.
