---
title: Build a skill
description: Package clear instructions and supporting files for a repeatable workflow.
---

A skill is a folder containing `SKILL.md`. Its name and description help the agent decide when to read it; its body explains how to do the task. The agent reads the body only when it needs it, so a skill costs one line of the prompt until then.

The [Agent Skills specification](https://agentskills.io/specification) describes the portable format. State any Hearthscale tools your instructions rely on.

## Create the folder

```text
meeting-summary/
  SKILL.md
  references/
    example.md
```

Supporting files are optional. Include them when they add useful detail without making the main instructions hard to scan. The agent reaches the folder as a read-only root of its own, so `references/` and `scripts/` beside `SKILL.md` resolve.

## Write the instructions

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

The front matter is one `key: value` per line: `name`, which defaults to the folder name, and `description`. Describe when the skill is useful, its inputs, the expected result and any important limits. A skill cannot give the agent tools or permissions the app does not have.

## Bundle it with an app

Put skill folders under a folder of the app, such as `skills/`, and name that folder in the agent's `skills`:

```json
"agent": { "skills": ["skills"] }
```

Hearthscale reads them when the backend's package is read, and they belong to that app's agent. After you add one to a linked app, send a message: the next turn carries the new skill.

To let other apps' agents read the same skills, name the folder under `capabilities.skills` as well; they reach it over the [capability bus](/docs/developers/apps/capabilities) as text.

## Install it for yourself

To give a skill to every app's agent, put its folder in `skills` inside the [platform data folder](/docs/developers/start/workflow#data), such as `%LOCALAPPDATA%\Hearthscale\platform\skills` on Windows. The folder is read at every turn, so the next message carries a skill you add.

**Settings → Skills** lists every skill with the app or folder it comes from, under its name in words: `meeting-summary` shows as "Meeting summary". When two sources hold the same name, the app's own copy wins, and the page says which copy is in use. A skill's page has a switch: a skill the person switches off is carried by no agent and offered by no composer, and Settings still lists it.

:::figure{caption="Settings → Skills, with a skill that the Hello app ships."}
![The Skills page listing meeting-summary, Summarize meeting notes into decisions, owners and open questions, from hello-hearthscale.](/docs/images/dev-skills.jpg)
:::

## Use it

The agent picks a skill up on its own when a request matches its description. A person can also type `/` in the composer: the menu lists the composer's commands, then the skills this app's agent carries, and a picked skill reaches the agent with the message as an instruction to read its `SKILL.md` first. Naming it in words works too: "Use the meeting-summary skill on these notes."

Try the skill through the real conversation. Give it incomplete input as well as a normal task, and check that it asks for what is missing, uses the tools it has, and produces the format you intended.
