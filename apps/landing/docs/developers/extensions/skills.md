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
- `description`: start with when to use the skill. The prompt gets its first sentence; Settings shows the full description.

Other keys are ignored. Skills grant no tools or permissions.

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
