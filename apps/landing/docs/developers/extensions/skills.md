---
title: Build a skill
description: Package instructions and supporting files for a task the agent repeats.
---

A skill is a folder with a `SKILL.md`. Its name and description help the agent decide when to read it; its body explains how to do the task. Until the agent reads the body, each listed skill takes up one line of the prompt. If the skill index exceeds its prompt budget, the remaining skills are shown as a count.

The [Agent Skills specification](https://agentskills.io/specification) describes the portable format. Name any Hearthscale tools your instructions rely on.

## Create the skill folder {#create-the-folder}

```text
meeting-summary/
  SKILL.md
  references/
    example.md
```

Supporting files are optional. Add them for useful detail that would make the main instructions hard to scan. Hearthscale makes the skill folder available as a read-only root. This lets the agent resolve paths to `references/` and `scripts/` beside `SKILL.md`.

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

The front matter has one `key: value` per line:

- `name`: the skill's name. Defaults to the folder name.
- `description`: when and how to use the skill. Only the first sentence appears in the agent's prompt, so start with when the skill is useful. Use the rest for inputs, the expected result and important limits. Settings shows the full description.

Hearthscale ignores other keys. A skill cannot give the agent tools or permissions that the app does not have.

## Bundle a skill with an app {#bundle-it-with-an-app}

Put skill folders under `skills/` in the app's folder, and name that folder in the agent's `skills`:

```json title="app.json"
"agent": {
  "name": "Notes",
  "model": { "kind": "chat" },
  "skills": ["skills"]
}
```

Keep your skills under `skills/`, and declare `skills` or a folder inside it. Both `hearthscale dev` and `hearthscale pack` include this folder in the [build](/docs/developers/start/workflow#what-the-link-does). A manifest that names a folder the build left out fails with an error such as `"agent.skills" names notes, which holds no SKILL.md`.

Each agent receives the skills from the folders in its `skills` field. Hearthscale reads those folders at every turn. After adding a skill to a linked app or changing its description, send a message to use the change, even in an existing conversation.

## Share skills with other apps

To let other apps' agents read the same skills, also name the folder under `capabilities.skills`. Agents in other enabled apps receive these skills as read-only files, after their own skills and the user's. If a name appears more than once, the first skill with that name takes precedence. A headless app's skills reach only the apps it is attached to.

## Install a skill for yourself {#install-it-for-yourself}

To give a skill to every app's agent, put its folder in `skills` in the [platform data folder](/docs/developers/start/workflow#data), such as `%LOCALAPPDATA%\Hearthscale\platform\skills` on Windows. Hearthscale reads this folder at every turn, so a skill you add is available with the next message.

## Manage skills in Settings {#see-and-switch-off-skills-in-settings}

**Settings → Skills** lists skills from your skills folder and every enabled app, along with their sources. Names are formatted for display: `meeting-summary` shows as "Meeting summary".

When two sources contain a skill with the same name, Settings shows one copy and lists the others under **Names claimed twice**. Each agent uses its app's copy first, then the copy in your skills folder if its app has none.

Switch off a skill on its settings page to remove it from agents and composer menus. It remains listed in Settings.

:::figure{caption="Settings → Skills, with a skill that an app ships."}
![The Skills page listing Meeting summary, Summarize meeting notes into decisions, owners and open questions, from the app Caller.](/docs/images/dev-skills.jpg)
:::

## Use a skill in a conversation {#use-it}

The agent can choose a skill when a request matches its description. The user can also type `/` in the composer. The menu lists composer commands followed by the app's skills. Selecting a skill adds an instruction to the message telling the agent to read its `SKILL.md` first. Naming the skill in words works too: "Use the meeting-summary skill on these notes."

Test the skill in a real conversation. Give it incomplete input as well as a normal task. Check that it asks for what is missing, uses the tools it has, and produces the format you intended.
